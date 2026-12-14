import { isRoomPaused, type Room } from '../rooms';

const CARD_DISPLAY_MS = 7000;

export const dismissCard = (room: Room, id: number): void => {
  const board = room.state.boardState;
  if (board.drawnCards[0]?.id !== id) return;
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
  room.cardTimer = setTimeout(() => {
    dismissCard(room, firstCard.id);
    publish();
  }, CARD_DISPLAY_MS);
};
