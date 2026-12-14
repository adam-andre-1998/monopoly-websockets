import { trackMatch } from '../game/stats';
import { finishTurn, handleJailRoll, movePlayer, resolveTile, startAuction } from '../game';
import { restoreDebt } from '../game/debt';
import { resolveDrawnCard } from '../game/tiles';
import { createRoom, drawRoomCard, getOrCreateRoom, getRoom, type Room } from '../rooms';
import { readSave, type Save } from '../saves';
import { movementFor } from './movement';
import { playSavedRoll } from './turn';

function restore(id: string, save: Save): Room {
  if (save.version !== 1) throw new Error('Unsupported game save');
  const room = createRoom(id);
  const { state, chanceDeck, chestDeck, lastDraw, debt, revision } = save;
  Object.assign(room, { state, chanceDeck, chestDeck, lastDraw, revision });
  if (save.stats) trackMatch(state, save.stats);
  const board = state.boardState;
  // Rebuild the pool so lobbies saved with the old seven-color palette can fill seat eight.
  const seats = [...Object.values(state.players), ...Object.values(board.finishedPlayers)];
  room.colors = room.colors.filter(color => !seats.some(seat => seat.color === color));
  const playerId = board.currentPlayer.id;
  const dice = board.diceValue;
  const total = dice.dice1 + dice.dice2;
  const draw = (deck: 'chance' | 'chest') => drawRoomCard(room, deck);
  const movement = movementFor(room, playerId);

  // Connections and outstanding trade offers end with the old process.
  for (const player of Object.values(state.players)) player.disconnected = true;
  room.publishedLogCount = board.logs.length;
  // Older automatic auctions omitted the landing player. Keep valid bids,
  // reopening only if the excluded player led or nobody else can bid.
  const auction = board.auction;
  if (auction && !auction.building && !auction.fromBankruptcy && auction.initiatorId === null) {
    auction.initiatorId = playerId;
    auction.active = auction.active.filter(id => id !== playerId);
    auction.passed = auction.passed.filter(id => id !== playerId);
    if (auction.highestBidder === playerId || !auction.active.length) {
      board.auction = null;
      startAuction(state, auction.tileID, playerId);
    }
  }
  if (debt) {
    restoreDebt(state, debt, () => {
      if (!state.players[debt.turnPlayer]) return;
      if (debt.bail) handleJailRoll(state, debt.turnPlayer, dice, draw, movement, true);
      else finishTurn(state, debt.turnPlayer);
    });
  }

  // Logical positions change only on arrival. Rebuild the interrupted animation
  // from its start without rolling again, drawing again or repeating a payment.
  if (board.motion?.kind === 'rolling') {
    playSavedRoll(room, playerId);
  } else if (board.motion?.kind === 'tap') {
    movement.walk(total, () => {
      movePlayer(state, playerId, total);
      resolveTile(state, playerId, total, draw, {}, movement);
    });
  } else if (board.movementCardId || board.motion?.kind === 'fast') {
    if (!lastDraw) throw new Error('Missing movement card');
    const alreadyClosed = !board.movementCardId;
    resolveDrawnCard(state, playerId, total, lastDraw.card, lastDraw.deck,
      board.movementCardId ?? board.nextCardId - 1, draw, movement);
    if (alreadyClosed) {
      const resume = room.afterCard;
      delete room.afterCard;
      resume?.();
    }
  }
  return room;
}

// Players often reconnect together. Only load and reconstruct each room once.
const loading = new Map<string, Promise<Room>>();
export function openRoom(id: string): Promise<Room> {
  const current = getRoom(id);
  if (current) return Promise.resolve(current);
  const pending = loading.get(id);
  if (pending) return pending;
  const load = readSave(id)
    .then(save => getOrCreateRoom(id, save ? restore(id, save) : undefined))
    .finally(() => loading.delete(id));
  loading.set(id, load);
  return load;
}
