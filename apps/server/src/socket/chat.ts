import { escapeHtml, playerLog, sendToLog } from '../game';
import { getRoom } from '../rooms';
import type { AppServer, AppSocket } from './types';

export function registerChatHandlers(io: AppServer, socket: AppSocket): void {
  // Chat message.
  socket.on('send chat', (message) => {
    const room = getRoom(socket.data.roomId);
    if (!room) return;
    const { state } = room;
    const safeMessage = escapeHtml(message);
    if (state.boardState.players.includes(socket.id)) {
      sendToLog(
        state,
        `${playerLog(state.players[socket.id])} says: ${safeMessage}`,
      );
    } else if (state.boardState.finishedPlayers[socket.id]) {
      sendToLog(
        state,
        `${playerLog(state.boardState.finishedPlayers[socket.id])} says: ${safeMessage}`,
      );
    } else {
      sendToLog(state, `<span style="color:grey" class="log-chat-name">Spectator</span> says: ${safeMessage}`);
    }
    io.to(room.id).emit('update', state);
  });
}
