import { escapeHtml, playerLog, sendToLog } from '../game';
import { getRoom } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { broadcastUpdate } from './update';

export function registerChatHandlers(io: AppServer, socket: AppSocket): void {
  // Chat message.
  socket.on('send chat', (message) => {
    const playerId = socket.data.playerId;
    const room = getRoom(socket.data.roomId);
    if (!room || !playerId) return;
    const { state } = room;
    const safeMessage = escapeHtml(message);
    if (state.boardState.players.includes(playerId)) {
      sendToLog(
        state,
        `${playerLog(state.players[playerId])} says: ${safeMessage}`,
      );
    } else if (state.boardState.finishedPlayers[playerId]) {
      sendToLog(
        state,
        `${playerLog(state.boardState.finishedPlayers[playerId])} says: ${safeMessage}`,
      );
    } else {
      sendToLog(state, `<span style="color:grey" class="log-chat-name">Spectator</span> says: ${safeMessage}`);
    }
    broadcastUpdate(io, room);
  });
}
