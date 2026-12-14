import { colorGroups, emptyCounters, type Counters, type GameState } from '@monopoly/shared';

type MatchPlayer = Counters & { eliminatedBy?: string };
export type MatchStats = Record<string, MatchPlayer>;

// Server-only. The active checkpoint includes these counters, socket updates do not.
const matches = new WeakMap<GameState, MatchStats>();
export function trackMatch(state: GameState, saved: MatchStats = {}) {
  matches.set(state, saved);
}
export const matchStats = (state: GameState) => matches.get(state);

export function stats(state: GameState, id: string): MatchPlayer {
  const match = matches.get(state);
  if (!match) return { ...emptyCounters };
  return match[id] ??= { ...emptyCounters };
}

export function trackCash(state: GameState, id: string) {
  const player = stats(state, id);
  player.peakCash = Math.max(player.peakCash, state.players[id].accountBalance);
}

// Count a set once when the last missing deed changes hands, including trades.
export function acquired(state: GameState, id: string, tiles: number[], purchase = true) {
  const player = stats(state, id);
  if (purchase) player.deeds += tiles.length;
  for (const group of Object.values(colorGroups)) {
    if (group.some(tile => tiles.includes(tile)) && group.every(tile => state.boardState.ownedProps[tile]?.id === id)) {
      player.sets++;
    }
  }
}

export function wonAuction(state: GameState, id: string, price: number, list: number) {
  const player = stats(state, id);
  player.auctions++;
  player.auctionSpend += price;
  player.bestDiscount = Math.max(player.bestDiscount, list - price);
  player.biggestBid = Math.max(player.biggestBid, price);
}

export function completedStats(state: GameState) {
  const { winner, finishedPlayers, players } = state.boardState;
  if (!winner || !matches.has(state) || players.length !== 1 || !Object.keys(finishedPlayers).length) return [];
  return Object.entries({ ...finishedPlayers, [players[0]]: winner }).map(([id, player]) => {
    const { eliminatedBy, ...totals } = stats(state, id);
    return {
      key: player.name.toLowerCase(), name: player.name, place: player.place,
      totals, eliminatedBy: eliminatedBy?.toLowerCase(),
    };
  });
}
