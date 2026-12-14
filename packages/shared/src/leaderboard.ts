export const playerNames = ['Adam', 'Carolina', 'Megan', 'Patrick', 'Sergio'];

export const emptyCounters = {
  rentReceived: 0, rentPaid: 0, peakCash: 1500, biggestRent: 0,
  deeds: 0, sets: 0, houses: 0, hotels: 0, mortgages: 0,
  auctions: 0, auctionSpend: 0, bestDiscount: 0, biggestBid: 0,
  proposals: 0, accepted: 0, declined: 0, trades: 0,
  rolls: 0, pips: 0, doubles: 0, tripleDoubles: 0, slowRolls: 0,
  jail: 0, escapes: 0, bail: 0, jailCards: 0,
  jackpots: 0, biggestJackpot: 0, parkingCash: 0, landedGo: 0, chance: 0, chest: 0,
  eliminations: 0, boardLosses: 0,
};

export type Counters = typeof emptyCounters;
export interface Standing {
  name: string;
  games: number;
  wins: number;
  winRate: number;
  averageFinish: number;
  streak: number;
  bestStreak: number;
}

export interface Profile extends Standing {
  totals: Counters;
  averageRoll: number;
  nemesis: string | null;
}

export type Rankings = { players: Standing[]; persistent: boolean };
