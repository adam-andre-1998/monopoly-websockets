import { escapeHtml, sanitizeName, sendToLog, playerLog } from '../game';
import { createRoom, getRoom, deleteRoom, isRoomPaused, MAX_PLAYERS, normalizeRoomId, type Room } from '../rooms';
import { openRoom } from './recovery';
import { checkpoint, savesEnabled } from '../saves';
import type { AppServer, AppSocket } from './types';
import { publishResolution } from './auction';

export function registerPlayerHandlers(io: AppServer, socket: AppSocket): void {
  socket.on('new player', async (rawName, rawRoomId) => {
    const { playerId: joinedId, roomId: joinedRoom } = socket.data;
    if (joinedId) {
      const room = getRoom(joinedRoom);
      if (room) {
        socket.emit('seat joined', joinedId);
        socket.emit('update', room.state, 0);
      }
      return;
    }

    const name = sanitizeName(rawName);
    if (!name) {
      socket.emit('join rejected', 'Enter a player name.');
      return;
    }
    const roomId = normalizeRoomId(rawRoomId);
    let room: Room;
    try {
      room = await openRoom(roomId);
    } catch {
      console.error('Could not load room. Check Neon availability and DATABASE_URL.');
      socket.emit('join rejected', 'Could not load the saved game. Please try again shortly.');
      return;
    }
    if (!socket.connected || socket.data.playerId) return;
    const { state } = room;
    const sameName = ([, player]: [string, { name: string }]) => player.name.toLowerCase() === name.toLowerCase();
    const existing = Object.entries(state.players).find(sameName)
      ?? Object.entries(state.boardState.finishedPlayers).find(sameName);

    if (existing && room.connections.has(existing[0])) {
      socket.emit('join rejected', 'That name is already connected in this room.');
      return;
    }
    if (!existing && (state.boardState.gameStarted || state.boardState.openingRoll)) {
      socket.emit('join rejected', 'This game has started. Enter your original name to rejoin.');
      return;
    }

    const playerId = existing?.[0] ?? socket.id;
    if (!existing) {
      const color = state.boardState.players.length < MAX_PLAYERS ? room.colors.pop() : undefined;
      if (!color) {
        socket.emit('join rejected', `This room is full (${MAX_PLAYERS} players). Try another room code.`);
        return;
      }
      state.players[playerId] = {
        name,
        completedFirstLap: false,
        currentTile: 0,
        color,
        accountBalance: 1500,
        isJail: false,
        jailRounds: 0,
        getOutOfJailCards: 0,
        getOutOfJailCardDecks: [],
      };
      state.boardState.players.push(playerId);
      sendToLog(state, `${playerLog(state.players[playerId])} joined the game.`);
    } else if (state.players[playerId]) {
      delete state.players[playerId].disconnected;
      sendToLog(state, `${playerLog(existing[1])} rejoined the game.`);
    }

    room.connections.set(playerId, socket.id);
    socket.data.playerId = playerId;
    socket.data.roomId = roomId;
    void socket.join(roomId);
    socket.emit('seat joined', playerId);
    publishResolution(io, room, socket);
  });

  socket.on('new lobby', () => {
    const room = getRoom(socket.data.roomId);
    const id = socket.data.playerId;
    if (!room || !id || !room.state.boardState.winner
      || !(room.state.players[id] || room.state.boardState.finishedPlayers[id])
      || room.connections.get(id) !== socket.id) return;
    const { connections, state } = room;
    if (connections.size > MAX_PLAYERS) return;
    const fresh = createRoom(room.id);
    for (const playerId of connections.keys()) {
      const previous = state.players[playerId] ?? state.boardState.finishedPlayers[playerId];
      if (!previous) continue;
      const { name } = previous;
      const color = fresh.colors.includes(previous.color) ? previous.color : fresh.colors[0];
      fresh.colors = fresh.colors.filter(candidate => candidate !== color);
      fresh.state.players[playerId] = {
        name, color, completedFirstLap: false, currentTile: 0, accountBalance: 1500,
        isJail: false, jailRounds: 0, getOutOfJailCards: 0, getOutOfJailCardDecks: [],
      };
      fresh.state.boardState.players.push(playerId);
      sendToLog(fresh.state, `${playerLog(previous)} joined the game.`);
    }
    clearTimeout(room.cardTimer);
    delete room.cardTimer;
    delete room.lastDraw;
    Object.assign(room, fresh, { connections });
    publishResolution(io, room);
  });

  socket.on('disconnect', (reason) => {
    const room = getRoom(socket.data.roomId);
    const { playerId } = socket.data;
    if (!room || !playerId || room.connections.get(playerId) !== socket.id) return;
    room.connections.delete(playerId);

    const { state } = room;
    const player = state.players[playerId];
    if (player) {
      player.disconnected = true;
      sendToLog(state, `${playerLog(player)} disconnected.`);
    }

    for (const [offerId, offer] of room.pendingTrades) {
      if (offer.fromPlayerId !== playerId && offer.toPlayerId !== playerId) continue;
      room.pendingTrades.delete(offerId);
      const otherId = offer.fromPlayerId === playerId ? offer.toPlayerId : offer.fromPlayerId;
      const otherSocket = room.connections.get(otherId);
      const name = offer.fromPlayerId === playerId ? offer.fromPlayerName : offer.toPlayerName;
      if (otherSocket) io.sockets.sockets.get(otherSocket)?.emit('trade offer cancelled', offerId, name);
      sendToLog(state, `The trade between ${escapeHtml(offer.fromPlayerName)} and ${escapeHtml(offer.toPlayerName)} was canceled because ${escapeHtml(name)} disconnected.`);
    }

    if (isRoomPaused(room)) {
      if (room.playback) {
        clearTimeout(room.playback.timer);
        room.playback.timer = undefined;
      }
      if (room.auctionTimer) clearInterval(room.auctionTimer);
      if (room.cardTimer) clearTimeout(room.cardTimer);
      room.auctionTimer = undefined;
      room.cardTimer = undefined;
    }
    const hasMatch = state.boardState.gameStarted || state.boardState.openingRoll;
    if (room.connections.size === 0 && (!hasMatch || state.boardState.winner)) {
      if (room.auctionTimer) clearInterval(room.auctionTimer);
      if (room.cardTimer) clearTimeout(room.cardTimer);
      if (!savesEnabled) deleteRoom(room.id);
      else {
        if (!hasMatch && reason !== 'server shutting down') Object.assign(room, createRoom(room.id));
        checkpoint(io, room);
      }
      return;
    }
    publishResolution(io, room);
  });
}
