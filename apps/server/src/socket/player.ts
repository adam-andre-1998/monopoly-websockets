import { sanitizeName, sendToLog, playerLog, nextTurn } from '../game';
import {
  getOrCreateRoom,
  getRoom,
  deleteRoom,
  normalizeRoomId,
  returnJailFreeCardToDeck,
} from '../rooms';
import type { AppServer, AppSocket } from './types';
import { endAuction, publishResolution } from './auction';
import { continueDebtResolution } from '../game/debt';

export function registerPlayerHandlers(io: AppServer, socket: AppSocket): void {
  // A player joins a room. This is the only handler that runs before the socket
  // has a room; every other handler resolves the room from `socket.data.roomId`.
  socket.on('new player', (rawName, rawRoomId) => {
    const { id } = socket;
    const roomId = normalizeRoomId(rawRoomId);
    // `join` may return a promise; we don't need to await it before continuing.
    void socket.join(roomId);
    socket.data.roomId = roomId;
    const room = getOrCreateRoom(roomId);
    const { state } = room;

    // Ignore duplicate registrations from the same socket (e.g. a resend).
    if (state.players[id]) {
      io.to(roomId).emit('update', state);
      return;
    }

    const newName = sanitizeName(rawName) || 'Player';
    if (!state.boardState.gameStarted) {
      state.players[id] = {
        name: newName,
        currentTile: 0,
        color: room.colors.pop() ?? 'grey',
        accountBalance: 1500,
        isJail: false,
        jailRounds: 0,
        getOutOfJailCards: 0,
        getOutOfJailCardDecks: [],
      };
      sendToLog(state, `${playerLog(state.players[id])} joined the game.`);
      state.boardState.players = Object.keys(state.players);
    } else {
      sendToLog(state, `${newName}, the game has already started; you can't join.`);
    }
    io.to(roomId).emit('update', state);
  });

  // A player disconnects.
  socket.on('disconnect', () => {
    const room = getRoom(socket.data.roomId);
    if (!room) return;
    const { state } = room;
    if (state.players[socket.id]) {
      const departedPlayer = state.players[socket.id];
      const { boardState } = state;
      if (boardState.currentPlayer.id === socket.id) {
        if (boardState.auction && !boardState.auction.fromBankruptcy) {
          // The auction will advance from the previous seat when it ends.
          const index = boardState.players.indexOf(socket.id);
          const previous = (index + boardState.players.length - 1) % boardState.players.length;
          boardState.currentPlayer = { id: boardState.players[previous], hasMoved: true, doublesCount: 0 };
        } else {
          nextTurn(state);
        }
      }
      for (const deck of departedPlayer.getOutOfJailCardDecks ?? []) returnJailFreeCardToDeck(room, deck);
      room.colors.push(state.players[socket.id].color);
      sendToLog(state, `${playerLog(departedPlayer)} left the game.`);
      delete state.players[socket.id];
      for (let i = 0; i < 40; i++) {
        if (state.boardState.ownedProps[i] && state.boardState.ownedProps[i].id === socket.id) {
          const buildings = state.boardState.ownedProps[i].houses;
          if (buildings === 5) state.boardState.hotelsAvailable += 1;
          else state.boardState.housesAvailable += buildings;
          delete state.boardState.ownedProps[i];
        }
      }
    }
    for (const [offerId, offer] of room.pendingTrades) {
      if (offer.fromPlayerId === socket.id || offer.toPlayerId === socket.id) {
        room.pendingTrades.delete(offerId);
      }
    }
    state.boardState.players = Object.keys(state.players);

    // Drop the room entirely once no players remain.
    if (state.boardState.players.length === 0) {
      if (room.auctionTimer) clearInterval(room.auctionTimer);
      if (room.cardTimer) clearTimeout(room.cardTimer);
      deleteRoom(room.id);
      return;
    }

    // Remove the departed player from any running auction; end it if it collapses.
    const { auction } = state.boardState;
    if (auction) {
      auction.active = auction.active.filter((activeId) => activeId !== socket.id);
      auction.passed = auction.passed.filter((passedId) => passedId !== socket.id);
      if (auction.highestBidder === socket.id) {
        // The leader left: drop their bid and re-open the floor.
        auction.highestBidder = null;
        auction.highestBidderName = null;
        auction.highestBid = 0;
        auction.passed = [];
      }
      const stillToAct = auction.active.filter(
        (id) => id !== auction.highestBidder && !auction.passed.includes(id),
      );
      if (stillToAct.length === 0) {
        endAuction(io, room);
        return;
      }
    }
    continueDebtResolution(state);
    publishResolution(io, room);
  });
}
