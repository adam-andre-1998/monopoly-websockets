import { randomUUID } from 'node:crypto';
import { savesEnabled, sql } from './database';
import { finishMatch } from './leaderboard';
import { completedStats, matchStats, trackCash, type MatchStats } from './game/stats';
import { saveDebt, type SavedDebt } from './game/debt';
import { deleteRoom, getRoom, type Room } from './rooms';
import type { AppServer } from './socket/types';

export { savesEnabled };

export type Save = Pick<Room, 'state' | 'colors' | 'chanceDeck' | 'chestDeck' | 'lastDraw'> & {
  version: 1;
  revision: string;
  stats?: MatchStats;
  debt?: SavedDebt;
};

let ready: Promise<void> | undefined;

async function initialize() {
  await sql`CREATE TABLE IF NOT EXISTS game_saves (
    room_code TEXT PRIMARY KEY,
    game_state JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
  )`;
  // Apply the shorter retention period to saves from earlier releases.
  await sql`UPDATE game_saves SET expires_at = updated_at + interval '24 hours'
    WHERE expires_at > updated_at + interval '24 hours'`;
  await sql`DELETE FROM game_saves WHERE game_state #>> '{state,boardState,winner}' IS NOT NULL`;
  console.info('Postgres game saves ready.');
}

export async function readSave(id: string): Promise<Save | undefined> {
  if (!savesEnabled) return;
  ready ??= initialize().catch(error => { ready = undefined; throw error; });
  await ready;
  const rows = await sql`WITH expired AS (DELETE FROM game_saves WHERE expires_at <= now())
    SELECT game_state FROM game_saves WHERE room_code = ${id} AND expires_at > now()`;
  return rows[0]?.game_state as Save | undefined;
}

type Write = { kind: 'save'; json: string; revision: string } | { kind: 'finish'; json: string };
const queues = new Map<Room, { pending: Write[]; running: Promise<void> }>();

class RevisionConflict extends Error {}

async function write(room: Room, save: Write) {
  if (save.kind === 'finish') {
    // Wait for earlier writes and only remove this match's last checkpoint.
    if (room.revision) {
      await finishMatch(room.id, room.revision, save.json);
      delete room.revision;
    }
    return;
  }
  const rows = await sql`INSERT INTO game_saves (room_code, game_state, updated_at, expires_at)
    VALUES (${room.id}, ${save.json}::text::jsonb, now(), now() + interval '24 hours')
    ON CONFLICT (room_code) DO UPDATE SET game_state = excluded.game_state,
      updated_at = excluded.updated_at, expires_at = excluded.expires_at
    WHERE game_saves.game_state->>'revision' IN (${room.revision ?? ''}, ${save.revision})
    RETURNING room_code`;
  if (!rows.length) throw new RevisionConflict();
  room.revision = save.revision;
}

export function checkpoint(io: AppServer, room: Room) {
  if (!savesEnabled) return;
  const { state, colors, chanceDeck, chestDeck, lastDraw } = room;
  const revision = randomUUID();
  for (const id of Object.keys(state.players)) trackCash(state, id);
  const snapshot: Save = { stats: matchStats(state), version: 1, revision, state, colors, chanceDeck, chestDeck, lastDraw, debt: saveDebt(state) };
  const latest: Write = state.boardState.winner
    ? { kind: 'finish', json: JSON.stringify(completedStats(state)) }
    : { kind: 'save', json: JSON.stringify(snapshot), revision };
  // Coalesce adjacent checkpoints, never across a finish / new lobby boundary.
  const active = queues.get(room);
  if (active) {
    if (active.pending.at(-1)?.kind === latest.kind) active.pending.pop();
    active.pending.push(latest);
    return;
  }
  const queue = { pending: [latest], running: Promise.resolve() };
  queues.set(room, queue);
  queue.running = (async () => {
    while (queue.pending.length) {
      const current = queue.pending.shift()!;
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

// Opening the leaderboard from final standings should include this win.
export async function waitForResult(id?: string) {
  const room = getRoom(id);
  if (room?.state.boardState.winner) await queues.get(room)?.running;
}

export async function drainSaves() {
  await Promise.all([...queues.values()].map(queue => queue.running));
}
