import { emptyCounters, playerNames, type Profile, type Rankings, type Standing } from '@monopoly/shared';
import { savesEnabled, sql } from './database';

let ready: Promise<void> | undefined;
function ensureLeaderboard() {
  return ready ??= initialize().catch(error => { ready = undefined; throw error; });
}

async function initialize() {
  await sql`CREATE TABLE IF NOT EXISTS player_stats (
    player_key TEXT PRIMARY KEY, name TEXT NOT NULL,
    games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
    place_sum BIGINT NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0,
    best_streak INTEGER NOT NULL DEFAULT 0,
    totals JSONB NOT NULL DEFAULT '{}', eliminated_by JSONB NOT NULL DEFAULT '{}', nemesis_key TEXT,
    win_rate FLOAT8 GENERATED ALWAYS AS (coalesce(100.0 * wins / nullif(games,0),0)) STORED,
    average_finish FLOAT8 GENERATED ALWAYS AS (coalesce(place_sum::float8 / nullif(games,0),0)) STORED,
    average_roll FLOAT8 GENERATED ALWAYS AS (
      coalesce((totals->>'pips')::float8 / nullif((totals->>'rolls')::float8,0),0)
    ) STORED
  )`;
  await sql`INSERT INTO player_stats(player_key, name)
    SELECT lower(value), value FROM jsonb_array_elements_text(${JSON.stringify(playerNames)}::text::jsonb)
    ON CONFLICT DO NOTHING`;
}

// Deleting the exact checkpoint gates the whole update. A retry after a lost
// response sees no matching save, so it can't award the result twice.
export async function finishMatch(room: string, revision: string, results: string) {
  await ensureLeaderboard();
  await sql`WITH ended AS (
    DELETE FROM game_saves WHERE room_code = ${room} AND game_state->>'revision' = ${revision}
    RETURNING 1
  )
  INSERT INTO player_stats AS p (player_key, name, games, wins, place_sum, streak, best_streak, totals, eliminated_by, nemesis_key)
    SELECT r.key, r.name, 1, (place=1)::int, place, (place=1)::int, (place=1)::int, r.totals,
      CASE WHEN r."eliminatedBy" IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(r."eliminatedBy",1) END, r."eliminatedBy"
    FROM ended CROSS JOIN jsonb_to_recordset(${results}::text::jsonb)
      AS r(key text, name text, place int, totals jsonb, "eliminatedBy" text)
    ORDER BY r.key
  ON CONFLICT (player_key) DO UPDATE SET
    games = p.games + 1, wins = p.wins + excluded.wins,
    place_sum = p.place_sum + excluded.place_sum,
    streak = (p.streak + 1) * excluded.wins,
    best_streak = greatest(p.best_streak, (p.streak + 1) * excluded.wins),
    totals = (SELECT jsonb_object_agg(k,
      CASE WHEN k IN ('peakCash','biggestRent','biggestJackpot','biggestBid','bestDiscount')
        THEN greatest(coalesce((p.totals->>k)::bigint,0), v::bigint)
        ELSE coalesce((p.totals->>k)::bigint,0) + v::bigint END)
      FROM jsonb_each_text(excluded.totals) AS inc(k,v)),
    nemesis_key = CASE WHEN excluded.nemesis_key IS NOT NULL AND
      coalesce((p.eliminated_by->>excluded.nemesis_key)::int,0) + 1 > coalesce((p.eliminated_by->>p.nemesis_key)::int,0)
      THEN excluded.nemesis_key ELSE p.nemesis_key END,
    eliminated_by = p.eliminated_by || coalesce((
      SELECT jsonb_object_agg(k,coalesce((p.eliminated_by->>k)::int,0)+1)
      FROM jsonb_each_text(excluded.eliminated_by) AS inc(k,v)), '{}'::jsonb)`;
}

export async function rankings(): Promise<Rankings> {
  if (!savesEnabled) return { persistent: false, players: [] };
  await ensureLeaderboard();
  const players = await sql`SELECT name, games, wins, win_rate AS "winRate",
    average_finish AS "averageFinish", streak, best_streak AS "bestStreak"
    FROM player_stats ORDER BY wins DESC, win_rate DESC, average_finish, player_key`;
  return { persistent: true, players: players as Standing[] };
}

export async function profile(name: string): Promise<Profile | null> {
  if (!savesEnabled || typeof name !== 'string' || name.length > 40) return null;
  await ensureLeaderboard();
  const [row] = await sql`SELECT name, games, wins, win_rate AS "winRate",
    average_finish AS "averageFinish", streak, best_streak AS "bestStreak",
    totals, average_roll AS "averageRoll",
    (SELECT rival.name FROM player_stats rival WHERE rival.player_key = p.nemesis_key) AS nemesis
    FROM player_stats p WHERE player_key = ${name.trim().toLowerCase()}`;
  if (!row) return null;
  const record = row as Profile;
  return { ...record, totals: { ...emptyCounters, ...record.totals } };
}
