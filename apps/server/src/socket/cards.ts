import { drawRoomCard, isRoomPaused, type Room } from '../rooms';
import { resolveDrawnCard } from '../game/tiles';
import { movementFor } from './movement';

const CARD_DISPLAY_MS = 7000;

export function flipCard(room: Room, playerId: string, cardId: number): boolean {
  const board = room.state.boardState;
  const card = board.drawnCards[0];
  const draw = room.lastDraw;
  if (!card?.faceDown || card.id !== cardId || card.playerId !== playerId
    || board.currentPlayer.id !== playerId || draw?.deck !== card.deck) return false;
  card.faceDown = false;
  card.message = draw.card.message;
  const { dice1, dice2 } = board.diceValue;
  resolveDrawnCard(room.state, playerId, dice1 + dice2, draw.card, draw.deck, cardId,
    deck => drawRoomCard(room, deck), movementFor(room, playerId));
  return true;
}

export const dismissCard = (room: Room, id: number): void => {
  const board = room.state.boardState;
  if (board.drawnCards[0]?.id !== id || board.drawnCards[0].faceDown) return;
  clearTimeout(room.cardTimer);
  room.cardTimer = undefined;
  board.drawnCards.shift();
  if (board.movementCardId === id) {
    const resume = room.afterCard;
    delete room.afterCard;
    resume?.();
  }
};

export const scheduleCardDismissal = (room: Room, publish: () => void): void => {
  if (room.cardTimer || room.state.boardState.drawnCards.length === 0 || isRoomPaused(room)) return;
  const firstCard = room.state.boardState.drawnCards[0];
  if (firstCard.faceDown) return;
  room.cardTimer = setTimeout(() => {
    dismissCard(room, firstCard.id);
    publish();
  }, CARD_DISPLAY_MS);
};
