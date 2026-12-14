// Shared game data + state types, used by both the server and the client so the
// two sides always agree on the shape of the game state and its data tables.

export type TileType =
  | 'start'
  | 'normal'
  | 'chest'
  | 'chance'
  | 'expense'
  | 'railroad'
  | 'jail'
  | 'gojail'
  | 'company'
  | 'parking';

export interface Tile {
  streetName: string;
  tileType: TileType;
  color?: string;
  price?: number;
  // Base rent (no houses, not a monopoly).
  rent?: number;
  // Rent with [1, 2, 3, 4 houses, hotel]. Only on buildable street tiles.
  rentTiers?: number[];
  // Cost of one house/hotel on this tile's colour group.
  houseCost?: number;
}

// A Chance / Community Chest card. Every field except `message` is an optional
// effect; the server applies whichever ones are present (see `applyCard`).
export interface GameCard {
  // Text shown in the game log when the card is drawn.
  message: string;
  // Collect this amount from the bank.
  reward?: number;
  // Pay this amount to the bank.
  penalty?: number;
  // Move to an absolute tile index (money is handled explicitly via reward).
  moveToTile?: number;
  // Move relative to the current tile (negative = backwards); wraps the board.
  moveBy?: number;
  // Send the player straight to jail (no "pass GO" bonus).
  goToJail?: boolean;
  // Collect this amount from every other player.
  collectFromEachPlayer?: number;
  // Pay this amount to every other player.
  payEachPlayer?: number;
  // Grant a "Get out of jail free" card the player can keep and use later.
  getOutOfJailFree?: boolean;
  // Chance cards that move to the next railroad or utility.
  moveToNearest?: 'railroad' | 'utility';
  railroadRentMultiplier?: number;
  utilityRentMultiplier?: number;
  // Building repair cards charge these amounts per house and hotel.
  repairPerHouse?: number;
  repairPerHotel?: number;
}

export interface Player {
  disconnected?: boolean;
  completedFirstLap: boolean;
  name: string;
  currentTile: number;
  color: string;
  accountBalance: number;
  isJail: boolean;
  jailRounds: number;
  // Number of "Get out of jail free" cards the player is holding.
  getOutOfJailCards: number;
  getOutOfJailCardDecks: Array<'chance' | 'chest'>;
}

export interface FinishedPlayer {
  place?: number;
  completedFirstLap?: boolean;
  name: string;
  color: string;
}

export interface OwnedProp {
  id: string;
  color: string;
  // Houses built on this street (0-4 houses, 5 = a hotel).
  houses: number;
  // Whether the property is mortgaged (collects no rent while mortgaged).
  mortgaged: boolean;
}

// A single die's pip value, 1-6 (0 before the first roll). The client renders
// the pips from this number; the old Unicode glyph column is no longer used.
export type Die = number;

export interface DiceValue {
  dice1: Die;
  dice2: Die;
}

export interface CurrentPlayer {
  id: string;
  hasMoved: boolean;
  doublesCount: number;
}

export interface OpeningRoll {
  round: number;
  // Groups are in turn order. Members of the same group still need a tiebreaker.
  groups: string[][];
  rolls: Partial<Record<string, Array<{ round: number; dice: DiceValue }>>>;
}

export interface TurnInfo {
  canBuyProp?: boolean;
  // The current player must roll again to determine rent on an owned utility.
  utilityRentPending?: boolean;
  // Optional multiplier on a card-directed utility rent roll.
  utilityRentMultiplier?: number;
}

// A live auction for an unowned property. Any active
// player can bid; the highest bidder when it ends buys the tile.
export interface Auction {
  fromBankruptcy?: boolean;
  building?: {
    kind: 'house' | 'hotel';
    requestedBy: string;
    eligibleTiles: Record<string, number[]>;
    highestBidTile?: number;
  };
  tileID: number;
  tileName: string;
  // The player who declined to buy cannot bid. Automatic auctions have no initiator.
  initiatorId: string | null;
  price: number;
  highestBid: number;
  highestBidder: string | null;
  highestBidderName: string | null;
  // Eligible bidders for this auction.
  active: string[];
  // Player ids who have declined to bid since the last bid. Cleared whenever a
  // new bid is placed, so a fresh bid re-opens the floor to everyone.
  passed: string[];
  // Seconds remaining before the auction resolves.
  timer: number;
}

export interface BoardState {
  openingRoll?: OpeningRoll;
  openingRollResult?: { order: string[]; rolls: OpeningRoll['rolls'] };
  pendingDebt?: {
    debtorId: string;
    creditorId: string | null;
    amount: number;
    reason: string;
  };
  bankruptcyOffer?: {
    creditorId: string;
    tileIds: number[];
  };
  gameStarted: boolean;
  players: string[];
  finishedPlayers: Record<string, FinishedPlayer>;
  currentPlayer: CurrentPlayer;
  logs: string[];
  diceValue: DiceValue;
  slowRoll?: { playerId: string; firstDie: Die };
  motion?: { playerId: string; tile: number; kind: 'rolling' | 'tap' | 'fast' };
  movementCardId?: number;
  ownedProps: Record<number, OwnedProp>;
  // House-rule cash pot collected from taxes and card penalties.
  freeParkingPot: number;
  // Physical building supply in the bank (standard Monopoly: 32 houses, 12 hotels).
  housesAvailable: number;
  hotelsAvailable: number;
  chanceCardsRemaining: number;
  communityChestCardsRemaining: number;
  drawnCards: DrawnCard[];
  nextCardId: number;
  // Set once a single player remains; drives the win screen.
  winner: FinishedPlayer | null;
  // The live property auction, or null when none is running.
  auction: Auction | null;
}

export interface GameState {
  boardState: BoardState;
  players: Record<string, Player>;
  turnInfo: TurnInfo;
  loaded: boolean;
}

// ---- Player-to-player trade payloads ----

export interface TradeOfferRequest {
  targetPlayerId: string;
  offeredPropertyIds: number[];
  requestedPropertyIds: number[];
  offeredCash: number;
  requestedCash: number;
}

export interface TradeOffer extends TradeOfferRequest {
  offerId: string;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
}

export interface TradeOfferResult {
  offerId: string;
  accepted: boolean;
  responderName: string;
}

export interface DrawnCard {
  id: number;
  playerId: string;
  faceDown?: boolean;
  deck: 'chance' | 'chest';
  message: string;
}
