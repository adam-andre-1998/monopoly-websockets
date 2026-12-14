import { randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { saveDebt, type SavedDebt } from './game/debt';
import { deleteRoom, getRoom, type Room } from './rooms';
import type { AppServer } from './socket/types';

export type Save = Pick<Room, 'state' | 'colors' | 'chanceDeck' | 'chestDeck' | 'lastDraw'> & {
  version: 1;
  revision: string;
  debt?: SavedDebt;
};

const url = process.env.DATABASE_URL?.trim();
export const savesEnabled = !!url;
const db = () => neon(url!, { fetchOptions: { signal: AbortSignal.timeout(12000) } });
let ready: Promise<void> | undefined;

async function initialize() {
  await db()`CREATE TABLE IF NOT EXISTS game_saves (
    room_code TEXT PRIMARY KEY,
    game_state JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
  )`;
  console.info('Neon game saves ready.');
}

export async function readSave(id: string): Promise<Save | undefined> {
  if (!url) return;
  ready ??= initialize().catch(error => { ready = undefined; throw error; });
  await ready;
  const sql = db();
  // Opportunistic cleanup avoids a scheduled job waking idle compute.
  const [, rows] = await sql.transaction([
    sql`DELETE FROM game_saves WHERE expires_at <= now()`,
    sql`SELECT game_state FROM game_saves WHERE room_code = ${id}`,
  ]);
  return rows[0]?.game_state as Save | undefined;
}

type Write = { json: string; revision: string; hours: number };
const queues = new Map<Room, { latest?: Write; running: Promise<void> }>();

class RevisionConflict extends Error {}

async function write(room: Room, save: Write) {
  const rows = await db()`INSERT INTO game_saves (room_code, game_state, updated_at, expires_at)
    VALUES (${room.id}, ${save.json}::jsonb, now(), now() + ${save.hours}::int * interval '1 hour')
    ON CONFLICT (room_code) DO UPDATE SET game_state = excluded.game_state,
      updated_at = excluded.updated_at,
      expires_at = CASE WHEN game_saves.game_state #>> '{state,boardState,winner}' IS NOT NULL
        AND excluded.game_state #>> '{state,boardState,winner}' IS NOT NULL
        THEN game_saves.expires_at ELSE excluded.expires_at END
    WHERE game_saves.game_state->>'revision' IN (${room.revision ?? ''}, ${save.revision})
    RETURNING room_code`;
  if (!rows.length) throw new RevisionConflict();
  room.revision = save.revision;
}

export function checkpoint(io: AppServer, room: Room) {
  if (!url) return;
  const { state, colors, chanceDeck, chestDeck, lastDraw } = room;
  const revision = randomUUID();
  const snapshot: Save = { version: 1, revision, state, colors, chanceDeck, chestDeck, lastDraw, debt: saveDebt(state) };
  const latest = { json: JSON.stringify(snapshot), revision, hours: state.boardState.winner ? 24 : 168 };
  // Freeze the state before yielding. While a request is in flight only the
  // newest pending checkpoint is needed, including all prior game actions.
  const active = queues.get(room);
  if (active) {
    active.latest = latest;
    return;
  }
  const queue: { latest?: Write; running: Promise<void> } = { latest, running: Promise.resolve() };
  queues.set(room, queue);
  queue.running = (async () => {
    while (queue.latest) {
      const current = queue.latest;
      delete queue.latest;
      let delay = 1000;
      for (;;) {
        try {
          await write(room, current);
          if (room.saveWarning) io.to(room.id).emit('save warning', false);
          room.saveWarning = false;
          break;
        } catch (error) {
          if (error instanceof RevisionConflict) {
            // A newer instance owns this room. Reconnect to its saved version.
            console.warn('Reloading newer game save for', room.id);
            clearInterval(room.auctionTimer);
            clearTimeout(room.cardTimer);
            clearTimeout(room.playback?.timer);
            queues.delete(room);
            if (getRoom(room.id) === room) deleteRoom(room.id);
            for (const id of room.connections.values()) io.sockets.sockets.get(id)?.conn.close();
            return;
          }
          if (!room.saveWarning) {
            console.error('Could not save game', room.id, error instanceof Error ? error.name : 'unknown');
            io.to(room.id).emit('save warning', true);
            room.saveWarning = true;
          }
          await new Promise(resolve => setTimeout(resolve, delay));
          delay = Math.min(delay * 2, 60000);
        }
      }
    }
    queues.delete(room);
    if (!room.connections.size && getRoom(room.id) === room) deleteRoom(room.id);
  })();
}

export async function drainSaves() {
  await Promise.all([...queues.values()].map(queue => queue.running));
}
