import { stats, acquired } from '../game/stats';
import { hasPendingBoardDecision, tileState } from '@monopoly/shared';
import {
  sendToLog,
  nextTurn,
  finishTurn,
  rollDice,
  movePlayer,
  resolveTile,
  handleJailRoll,
  playerLog,
  propertyLog,
} from '../game';
import { drawRoomCard, getActionRoom, type Room } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { broadcastUpdate } from './update';
import { chargeDebts, turnIsBlocked } from '../game/debt';
import { beginOpeningRoll, rollForTurnOrder } from '../game/openingRoll';
import { rollDie } from '../game/dice';
import { beginRoll, movementFor } from './movement';
import { dismissCard, flipCard } from './cards';
import { publishResolution } from './auction';

export function playSavedRoll(room: Room, id: string): void {
  const { state } = room;
  const player = state.players[id];
  const dice = state.boardState.diceValue;
  const utilityRentPending = state.turnInfo.utilityRentPending === true;
  const diceResult = dice.dice1 + dice.dice2;

  const movement = movementFor(room, id);
  const draw = (deck: 'chance' | 'chest') => drawRoomCard(room, deck);
  beginRoll(room, id, () => {
    if (utilityRentPending) {
      const utility = state.boardState.ownedProps[player.currentTile];
      const owner = utility ? state.players[utility.id] : undefined;

      state.turnInfo.utilityRentPending = false;
      const cardMultiplier = state.turnInfo.utilityRentMultiplier;
      state.turnInfo.utilityRentMultiplier = undefined;
      if (utility && owner && !utility.mortgaged) {
        const ownsBothUtilities = [12, 28].every(
          tileId => state.boardState.ownedProps[tileId]?.id === utility.id,
        );
        const multiplier = cardMultiplier ?? (ownsBothUtilities ? 10 : 4);
        const rent = diceResult * multiplier;
        sendToLog(state, `${playerLog(player)} rolled ${diceResult} for utility rent.`);
        chargeDebts(state, [{ debtorId: id, creditorId: utility.id, amount: rent, reason: 'rent' }],
          () => finishTurn(state, id));
      } else {
        finishTurn(state, id);
      }
      return;
    }

    if (player.isJail) {
      handleJailRoll(state, id, dice, draw, movement);
      return;
    }

    const rolledDouble = dice.dice1 === dice.dice2;
    state.boardState.currentPlayer.doublesCount = rolledDouble
      ? state.boardState.currentPlayer.doublesCount + 1
      : 0;
    if (state.boardState.currentPlayer.doublesCount === 3) {
      player.isJail = true;
      stats(state, id).tripleDoubles++;
      stats(state, id).jail++;
      player.jailRounds = 0;
      player.currentTile = 10;
      sendToLog(state, `${playerLog(player)} rolled three doubles and was sent to jail.`);
      nextTurn(state);
      return;
    }
    state.boardState.currentPlayer.hasMoved = true;
    sendToLog(state, `${playerLog(player)} rolled ${diceResult}.`);
    movement.walk(diceResult, () => {
      movePlayer(state, id, diceResult);
      resolveTile(state, id, diceResult, draw, {}, movement);
    });
  });
}

export function registerTurnHandlers(io: AppServer, socket: AppSocket): void {
  // Lock the roster and collect opening rolls before the first board turn.
  socket.on('start game', () => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    if (!state.players[playerId] || !beginOpeningRoll(state)) return;
    broadcastUpdate(io, room);
  });

  socket.on('roll for order', (round) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId || !rollForTurnOrder(room.state, playerId, round)) return;
    broadcastUpdate(io, room);
  });

  // Roll the dice (server-authoritative). The server generates the dice, moves
  // the player, and resolves the landed tile — the client only asks to roll.
  const playRoll = (mode: 'normal' | 'first' | 'second'): void => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    const id = playerId;
    // Authority guards: game running and sender's turn. A utility rent roll is
    // the one case where a player may roll again after moving this turn.
    if (!state.players[id]) return;
    if (!state.boardState.gameStarted) return;
    if (state.boardState.winner || hasPendingBoardDecision(state.boardState)) return;
    if (state.boardState.currentPlayer.id !== id) return;
    const utilityRentPending = state.turnInfo.utilityRentPending === true;
    if (state.boardState.currentPlayer.hasMoved && !utilityRentPending) return;

    const pending = state.boardState.slowRoll;
    if ((mode === 'second') !== !!pending || (pending && pending.playerId !== id)) return;
    if (mode === 'first') {
      state.boardState.slowRoll = { playerId: id, firstDie: rollDie() };
      broadcastUpdate(io, room);
      return;
    }

    const dice = pending ? { dice1: pending.firstDie, dice2: rollDie() } : rollDice();
    delete state.boardState.slowRoll;
    state.boardState.diceValue = dice;
    const record = stats(state, id);
    record.rolls++;
    record.pips += dice.dice1 + dice.dice2;
    if (dice.dice1 === dice.dice2) record.doubles++;
    if (pending) record.slowRolls++;
    playSavedRoll(room, id);
    publishResolution(io, room);
  };

  socket.on('flip card', cardId => {
    const room = getActionRoom(socket.data);
    const id = socket.data.playerId;
    if (room && id && flipCard(room, id, cardId)) publishResolution(io, room);
  });

  socket.on('dismiss card', cardId => {
    const room = getActionRoom(socket.data);
    const card = room?.state.boardState.drawnCards[0];
    if (!room || !card || card.id !== cardId || card.playerId !== socket.data.playerId
      || room.state.boardState.movementCardId !== cardId) return;
    dismissCard(room, cardId);
    publishResolution(io, room);
  });

  socket.on('roll dice', () => playRoll('normal'));
  socket.on('slow roll', step => {
    if (step === 1 || step === 2) playRoll(step === 1 ? 'first' : 'second');
  });

  // Buy the property the player is standing on. Only the current player may buy,
  // only on a tile flagged buyable this turn, and only if they can afford it.
  socket.on('buy property', () => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    const player = state.players[playerId];
    if (!player) return;
    if (state.boardState.winner || turnIsBlocked(state)) return;
    if (state.boardState.currentPlayer.id !== playerId) return;
    if (!player.completedFirstLap || !state.turnInfo.canBuyProp) return;
    const { currentTile } = player;
    const price = tileState[currentTile].price ?? 0;
    if (player.accountBalance < price) {
      sendToLog(state, `${playerLog(player)} can't afford ${propertyLog(tileState[currentTile])}.`);
      broadcastUpdate(io, room);
      return;
    }
    player.accountBalance -= price;
    state.boardState.ownedProps[currentTile] = {
      id: playerId,
      color: player.color,
      houses: 0,
      mortgaged: false,
    };
    acquired(state, playerId, [currentTile]);
    sendToLog(state, `${playerLog(player)} bought ${propertyLog(tileState[currentTile])}.`);
    finishTurn(state, playerId);
    broadcastUpdate(io, room);
  });
}
