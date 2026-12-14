import type { Movement } from '../game/tiles';
import { isRoomPaused, type Room } from '../rooms';
import type { AppServer } from './types';

const TAP_MS = 60_000 / 220;
const ROLL_MS = 1100;

export function beginRoll(room: Room, playerId: string, resolve: () => void) {
  const board = room.state.boardState;
  board.motion = { playerId, tile: room.state.players[playerId].currentTile, kind: 'rolling' };
  room.playback = {
    delay: ROLL_MS,
    advance: () => {
      delete board.motion;
      resolve();
    },
  };
}

export function movementFor(room: Room, playerId: string): Movement {
  const board = room.state.boardState;
  function travel(steps: number, fast: boolean, direct: boolean, arrive: () => void) {
    const motion: typeof board.motion = {
      playerId, tile: room.state.players[playerId].currentTile, kind: fast ? 'fast' : 'tap',
    };
    board.motion = motion;
    let remaining = direct ? 1 : Math.abs(steps);
    const stride = direct ? steps : Math.sign(steps);
    // Keep the old 200ms pace for short card moves and cap long trips at two seconds.
    const delay = fast ? Math.min(200, 2000 / remaining) : TAP_MS;
    const advance = () => {
      if (remaining === 0) {
        delete board.motion;
        arrive();
        return;
      }
      motion.tile = (motion.tile + stride + 40) % 40;
      remaining--;
      room.playback = { delay: remaining ? delay : Math.max(delay, 220), advance };
    };
    advance();
  }
  return {
    walk: (steps, arrive) => travel(steps, false, false, arrive),
    afterCard: (id, steps, direct, arrive) => {
      board.movementCardId = id;
      room.afterCard = () => {
        delete board.movementCardId;
        travel(steps, true, direct, arrive);
      };
    },
  };
}

// Full snapshots include the current display tile for reconnects. Between
// decisions send only the step, avoiding a full game log on every beat.
export function schedulePlayback(io: AppServer, room: Room, publish: () => void) {
  const pending = room.playback;
  if (!pending || pending.timer || isRoomPaused(room)) return;
  pending.timer = setTimeout(() => {
    const board = room.state.boardState;
    const previous = board.motion;
    delete room.playback;
    pending.advance();
    if (previous && board.motion === previous) {
      io.to(room.id).emit('token step', previous.tile);
      schedulePlayback(io, room, publish);
    } else {
      publish();
    }
  }, pending.delay);
}
