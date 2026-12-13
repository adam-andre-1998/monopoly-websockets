import { tileState } from '@monopoly/shared';
import {
  sendToLog,
  nextTurn,
  rollDice,
  movePlayer,
  resolveTile,
  handleJailRoll,
} from '../game';
import { getRoom } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { scheduleCardDismissal } from './cards';

export function registerTurnHandlers(io: AppServer, socket: AppSocket): void {
  // Start the game.
  socket.on('start game', () => {
    const room = getRoom(socket.data.roomId);
    if (!room) return;
    const { state } = room;
    state.boardState.gameStarted = true;
    sendToLog(state, 'The Game has started!!! Good luck players!');
    nextTurn(state);
    io.to(room.id).emit('update', state);
  });

  // Roll the dice (server-authoritative). The server generates the dice, moves
  // the player, and resolves the landed tile — the client only asks to roll.
  socket.on('roll dice', () => {
    const room = getRoom(socket.data.roomId);
    if (!room) return;
    const { state } = room;
    const { id } = socket;
    const player = state.players[id];
    // Authority guards: game running and sender's turn. A utility rent roll is
    // the one case where a player may roll again after moving this turn.
    if (!player) return;
    if (!state.boardState.gameStarted) return;
    if (state.boardState.currentPlayer.id !== id) return;
    const utilityRentPending = state.turnInfo.utilityRentPending === true;
    if (state.boardState.currentPlayer.hasMoved && !utilityRentPending) return;

    const dice = rollDice();
    const diceResult = dice.dice1 + dice.dice2;

    if (utilityRentPending) {
      const utility = state.boardState.ownedProps[player.currentTile];
      const owner = utility ? state.players[utility.id] : undefined;
      state.boardState.diceValue = dice;
      state.turnInfo.utilityRentPending = false;
      if (utility && owner && !utility.mortgaged) {
        const ownsBothUtilities = [12, 28].every(
          tileId => state.boardState.ownedProps[tileId]?.id === utility.id,
        );
        const rent = diceResult * (ownsBothUtilities ? 10 : 4);
        player.accountBalance -= rent;
        owner.accountBalance += rent;
        sendToLog(state, `${player.name} rolled ${diceResult} for utility rent and paid $${rent} to ${owner.name}.`);
      }
      nextTurn(state);
      io.to(room.id).emit('update', state);
      return;
    }

    if (player.isJail) {
      handleJailRoll(state, id, dice);
      io.to(room.id).emit('update', state);
      scheduleCardDismissal(io, room);
      return;
    }

    state.boardState.diceValue = dice;
    state.boardState.currentPlayer.hasMoved = true;
    sendToLog(state, `${player.name} rolled ${diceResult}!`);
    movePlayer(state, id, diceResult);
    resolveTile(state, id, diceResult);
    io.to(room.id).emit('update', state);
    scheduleCardDismissal(io, room);
  });

  // Buy the property the player is standing on. Only the current player may buy,
  // only on a tile flagged buyable this turn, and only if they can afford it.
  socket.on('buy property', () => {
    const room = getRoom(socket.data.roomId);
    if (!room) return;
    const { state } = room;
    const player = state.players[socket.id];
    if (!player) return;
    if (state.boardState.currentPlayer.id !== socket.id) return;
    if (!state.turnInfo.canBuyProp) return;
    const { currentTile, name } = player;
    const price = tileState[currentTile].price ?? 0;
    if (player.accountBalance < price) {
      sendToLog(state, `${name} can't afford ${tileState[currentTile].streetName}.`);
      io.to(room.id).emit('update', state);
      return;
    }
    player.accountBalance -= price;
    state.boardState.ownedProps[currentTile] = {
      id: socket.id,
      color: player.color,
      houses: 0,
      mortgaged: false,
    };
    sendToLog(state, `${name} bought a property!`);
    nextTurn(state);
    io.to(room.id).emit('update', state);
  });
}
