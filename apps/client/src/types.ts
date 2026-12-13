import type { Socket } from 'socket.io-client';
import type {
  GameState,
  TradeOfferRequest,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@monopoly/shared';

// The client listens for ServerToClient events and emits ClientToServer ones.
export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface SocketFunctions {
  newPlayer: (name: string, roomId: string) => void;
  rollDice: () => void;
  slowRoll: (step: 1 | 2) => void;
  buyProperty: () => void;
  sendChat: (message: string) => void;
  createTradeOffer: (offer: TradeOfferRequest) => void;
  acceptTradeOffer: (offerId: string) => void;
  declineTradeOffer: (offerId: string) => void;
  startGame: () => void;
  rollForOrder: (round: number) => void;
  buildHouse: (tileID: number) => void;
  sellHouse: (tileID: number) => void;
  mortgageProperty: (tileID: number) => void;
  unmortgageProperty: (tileID: number) => void;
  payBail: () => void;
  useJailCard: () => void;
  declineProperty: () => void;
  placeBid: (amount: number, buildingTile?: number) => void;
  passBid: () => void;
}

export interface StateContextValue {
  state: GameState;
  socketFunctions: SocketFunctions;
  playerId: string | false;
  socket: AppSocket;
}
