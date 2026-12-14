import {
  chanceCards,
  chestCards,
  type GameCard,
  type GameState,
  type SocketData,
  type TradeOffer,
} from '@monopoly/shared';

interface CardDeck {
  drawPile: GameCard[];
  discardPile: GameCard[];
}

// One independent game per room. `state` is mutated in place by the game logic
// and socket handlers. A seat keeps its identity across socket connections.
export interface Room {
  id: string;
  state: GameState;
  colors: string[];
  connections: Map<string, string>;
  publishedLogCount: number;
  revision?: string;
  saveWarning?: boolean;
  // Interval handle for a running property auction's countdown, if any.
  auctionTimer?: ReturnType<typeof setInterval>;
  pendingTrades: Map<string, TradeOffer>;
  chanceDeck: CardDeck;
  chestDeck: CardDeck;
  lastDraw?: { card: GameCard; deck: 'chance' | 'chest' };
  cardTimer?: ReturnType<typeof setTimeout>;
  afterCard?: () => void;
  playback?: { delay: number; advance: () => void; timer?: ReturnType<typeof setTimeout> };
}

const rooms = new Map<string, Room>();

// Seats take colors from the end, preserving the original join order.
const seatColors = [
  'purple',
  'black',
  'white',
  'orange',
  'red',
  'blue',
  'green',
  'yellow',
];
export const MAX_PLAYERS = seatColors.length;

const freshState = (): GameState => ({
  boardState: {
    gameStarted: false,
    players: [],
    finishedPlayers: {},
    currentPlayer: { id: '', hasMoved: false, doublesCount: 0 },
    logs: [],
    diceValue: { dice1: 0, dice2: 0 },
    ownedProps: {},
    freeParkingPot: 0,
    housesAvailable: 32,
    hotelsAvailable: 12,
    chanceCardsRemaining: 16,
    communityChestCardsRemaining: 16,
    drawnCards: [],
    nextCardId: 1,
    winner: null,
    auction: null,
  },
  players: {},
  turnInfo: {},
  loaded: true,
});

const shuffled = (cards: GameCard[]): GameCard[] => {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

const freshDeck = (cards: GameCard[]): CardDeck => ({
  drawPile: shuffled(cards),
  discardPile: [],
});

export const drawRoomCard = (room: Room, deckName: 'chance' | 'chest'): GameCard | undefined => {
  const deck = deckName === 'chance' ? room.chanceDeck : room.chestDeck;
  if (deck.drawPile.length === 0) {
    deck.drawPile = shuffled(deck.discardPile);
    deck.discardPile = [];
  }
  const card = deck.drawPile.pop();
  if (!card) return undefined;
  room.lastDraw = { card, deck: deckName };
  if (!card.getOutOfJailFree) deck.discardPile.push(card);
  if (deckName === 'chance') room.state.boardState.chanceCardsRemaining = deck.drawPile.length;
  else room.state.boardState.communityChestCardsRemaining = deck.drawPile.length;
  return card;
};

export const returnJailFreeCardToDeck = (room: Room, deckName: 'chance' | 'chest'): void => {
  const deck = deckName === 'chance' ? room.chanceDeck : room.chestDeck;
  const originalCards = deckName === 'chance' ? chanceCards : chestCards;
  const card = originalCards.find(candidate => candidate.getOutOfJailFree);
  if (card) deck.discardPile.push(card);
};

// Normalise a raw room code to a safe, shareable id; blank falls back to LOBBY.
export const normalizeRoomId = (raw: unknown): string => {
  const value = (typeof raw === 'string' ? raw : '')
    .replace(/[^a-zA-Z0-9-]/g, '')
    .trim()
    .slice(0, 20)
    .toUpperCase();
  return value || 'LOBBY';
};

export const createRoom = (id: string): Room => ({
  id,
  state: freshState(),
  colors: [...seatColors],
  connections: new Map(),
  publishedLogCount: 0,
  pendingTrades: new Map(),
  chanceDeck: freshDeck(chanceCards),
  chestDeck: freshDeck(chestCards),
});

export const getOrCreateRoom = (id: string, restored?: Room): Room => {
  let room = rooms.get(id);
  if (!room) {
    room = restored ?? createRoom(id);
    rooms.set(id, room);
  }
  return room;
};

export const getRoom = (id: string | undefined): Room | undefined => (
  id ? rooms.get(id) : undefined
);

export const isRoomPaused = (room: Room): boolean =>
  !room.state.boardState.winner && Object.values(room.state.players).some(player => player.disconnected);

export const getActionRoom = (data: SocketData): Room | undefined => {
  const room = getRoom(data.roomId);
  return room && data.playerId && !isRoomPaused(room) ? room : undefined;
};

export const deleteRoom = (id: string): void => {
  rooms.delete(id);
};
