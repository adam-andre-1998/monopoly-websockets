import { getActionRoom, isRoomPaused, type Room } from '../rooms';
import type { AppServer, AppSocket } from './types';

const CARD_DISPLAY_MS = 7000;

export const scheduleCardDismissal = (io: AppServer, room: Room): void => {
  if (room.cardTimer || room.state.boardState.drawnCards.length === 0 || isRoomPaused(room)) return;
  const firstCard = room.state.boardState.drawnCards[0];
  room.cardTimer = setTimeout(() => {
    if (room.state.boardState.drawnCards[0]?.id === firstCard.id) {
      room.state.boardState.drawnCards.shift();
    }
    room.cardTimer = undefined;
    io.to(room.id).emit('update', room.state);
    scheduleCardDismissal(io, room);
  }, CARD_DISPLAY_MS);
};

export function registerCardHandlers(io: AppServer, socket: AppSocket): void {
  socket.on('dismiss drawn card', (cardId) => {
    const room = getActionRoom(socket.data);
    if (!room || room.state.boardState.drawnCards[0]?.id !== cardId) return;
    if (room.state.boardState.currentPlayer.id !== socket.data.playerId) return;
    if (room.cardTimer) clearTimeout(room.cardTimer);
    room.cardTimer = undefined;
    room.state.boardState.drawnCards.shift();
    io.to(room.id).emit('update', room.state);
    scheduleCardDismissal(io, room);
  });
}
