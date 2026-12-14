import { escapeHtml, sanitizeName, sendToLog, playerLog } from '../game';
import { getOrCreateRoom, getRoom, deleteRoom, isRoomPaused, normalizeRoomId } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { publishResolution } from './auction';

export function registerPlayerHandlers(io: AppServer, socket: AppSocket): void {
  socket.on('new player', (rawName, rawRoomId) => {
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
    const room = getOrCreateRoom(roomId);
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
      state.players[playerId] = {
        name,
        completedFirstLap: false,
        currentTile: 0,
        color: room.colors.pop() ?? 'grey',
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

  socket.on('disconnect', () => {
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
      deleteRoom(room.id);
      return;
    }
    publishResolution(io, room);
  });
}
