import { stats } from '../game/stats';
import { playerLog, sendToLog } from '../game';
import { getActionRoom, returnJailFreeCardToDeck } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { broadcastUpdate } from './update';
import { turnIsBlocked } from '../game/debt';

export function registerJailHandlers(io: AppServer, socket: AppSocket): void {
  // Pay $50 bail to leave jail (current player, on their turn, while jailed).
  socket.on('pay bail', () => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    if (state.boardState.winner || turnIsBlocked(state)) return;
    const player = state.players[playerId];
    if (!player || !player.isJail) return;
    if (state.boardState.currentPlayer.id !== playerId) return;
    if (player.accountBalance < 50) {
      sendToLog(state, `${playerLog(player)} can't afford the $50 bail.`);
      broadcastUpdate(io, room);
      return;
    }
    player.accountBalance -= 50;
    stats(state, playerId).bail += 50;
    state.boardState.freeParkingPot += 50;
    player.isJail = false;
    player.jailRounds = 0;
    sendToLog(state, `${playerLog(player)} paid $50 bail and is free to move.`);
    broadcastUpdate(io, room);
  });

  // Use a Get Out Of Jail Free card (current player, on their turn, while jailed).
  socket.on('use jail card', () => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    if (state.boardState.winner || turnIsBlocked(state)) return;
    const player = state.players[playerId];
    if (!player || !player.isJail) return;
    if (state.boardState.currentPlayer.id !== playerId) return;
    if (player.getOutOfJailCards < 1) return;
    player.getOutOfJailCards -= 1;
    stats(state, playerId).jailCards++;
    const deckName = player.getOutOfJailCardDecks.pop() ?? 'chance';
    returnJailFreeCardToDeck(room, deckName);
    player.isJail = false;
    player.jailRounds = 0;
    sendToLog(state, `${playerLog(player)} used a Get Out Of Jail Free card.`);
    broadcastUpdate(io, room);
  });
}
