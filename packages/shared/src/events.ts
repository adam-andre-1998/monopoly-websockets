// End-to-end typed Socket.IO event contracts. The server types its `Server` with
// these and the client types its `Socket`, so every emit/listener is checked
// against the same definitions.

import type {
  GameState,
  TradeOfferRequest,
  TradeOffer,
  TradeOfferResult,
} from './types';

export interface ServerToClientEvents {
  'save warning': (unsaved: boolean) => void;
  // boardState.logs starts at logOffset. Zero replaces the client's history.
  update: (state: GameState, logOffset: number) => void;
  'token step': (tile: number) => void;
  'seat joined': (playerId: string) => void;
  'join rejected': (message: string) => void;
  'trade offer received': (offer: TradeOffer) => void;
  'trade offer result': (result: TradeOfferResult) => void;
  'trade offer cancelled': (offerId: string, disconnectedName: string) => void;
}

import type { Profile, Rankings } from './leaderboard';
export interface ClientToServerEvents {
  leaderboard: (reply: (data: Rankings | null) => void) => void;
  profile: (name: string, reply: (data: Profile | null) => void) => void;
  'new player': (name: string, roomId: string) => void;
  'start game': (payload: string) => void;
  'new lobby': () => void;
  'roll for order': (round: number) => void;
  'send chat': (message: string) => void;
  // The server rolls the dice, moves the player, and resolves the tile it lands
  // on — clients no longer generate dice or drive movement (anti-cheat).
  'roll dice': () => void;
  'dismiss card': (cardId: number) => void;
  'flip card': (cardId: number) => void;
  'slow roll': (step: 1 | 2) => void;
  'buy property': (payload: boolean) => void;
  'create trade offer': (offer: TradeOfferRequest) => void;
  'accept trade offer': (offerId: string) => void;
  'decline trade offer': (offerId: string) => void;
  // Building / mortgaging (property owner only).
  'build house': (tileID: number) => void;
  'sell house': (tileID: number) => void;
  'raise debt cash': (tileID: number, action: 'sell' | 'sell group' | 'mortgage') => void;
  'bankruptcy deed': (tileID: number, choice: 'mortgaged' | 'unmortgaged' | 'decline') => void;
  'decline bankruptcy deeds': () => void;
  'mortgage property': (tileID: number) => void;
  'unmortgage property': (tileID: number) => void;
  // Jail actions (current player only, while jailed).
  'pay bail': () => void;
  'use jail card': () => void;
  // The current player declined to buy the tile they landed on — auction it.
  'decline property': () => void;
  // Auction participation (any active player).
  'place bid': (amount: number, buildingTile?: number) => void;
  'pass bid': () => void;
}

// Inter-server events (unused here) + per-socket data placeholder.
export type InterServerEvents = Record<string, never>;

export interface SocketData {
  roomId?: string;
  playerId?: string;
}
