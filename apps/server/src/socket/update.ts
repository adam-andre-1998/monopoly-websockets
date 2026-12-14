import type { Room } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { checkpoint } from '../saves';

// Socket.IO delivers room events in order. A new connection gets its own
// snapshot, so the room's append cursor only applies to existing connections.
export function broadcastUpdate(io: AppServer, room: Room, joining?: AppSocket, save = true): void {
  const { state, publishedLogCount } = room;
  const board = state.boardState;
  const audience = io.to(room.id);
  if (joining) joining.emit('update', state, 0);
  const existing = joining ? audience.except(joining.id) : audience;
  existing.emit('update', {
    ...state,
    boardState: { ...board, logs: board.logs.slice(publishedLogCount) },
  }, publishedLogCount);
  room.publishedLogCount = board.logs.length;
  if (joining) joining.emit('save warning', !!room.saveWarning);
  if (save) checkpoint(io, room);
}
