import { describe, it, expect } from 'vitest';
import { colorGroups, tileState, type GameState, type Player } from '@monopoly/shared';
import {
  sanitizeName,
  escapeHtml,
  movePlayer,
  ownsFullGroup,
  streetRent,
  buildHouse,
  sellHouse,
  mortgageProperty,
  unmortgageProperty,
  handleJailRoll,
  applyCard,
  resolveTile,
  nextTurn,
  checkWinner,
  startAuction,
  finalizeAuction,
} from './game';
import { chargeDebts, chooseBankruptcyDeed, continueDebtResolution } from './game/debt';
import { completedStats, matchStats, trackMatch } from './game/stats';
import { beginOpeningRoll, rollForTurnOrder } from './game/openingRoll';
import { startBuildingAuction } from './game/auction';

// ---- Test fixtures ----
//
// A minimal, deterministic game state we can mutate directly. `addPlayer` keeps
// `boardState.players` in sync with the `players` map and seeds the first player
// as the current player, mirroring how the real game is set up.

const makePlayer = (over: Partial<Player> = {}): Player => ({
  name: 'Player',
  completedFirstLap: true,
  currentTile: 0,
  color: 'red',
  accountBalance: 1500,
  isJail: false,
  jailRounds: 0,
  getOutOfJailCards: 0,
  getOutOfJailCardDecks: [],
  ...over,
});

const makeState = (): GameState => ({
  boardState: {
    gameStarted: true,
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

const addPlayer = (state: GameState, id: string, over: Partial<Player> = {}): Player => {
  state.players[id] = makePlayer(over);
  state.boardState.players = Object.keys(state.players);
  if (!state.boardState.currentPlayer.id) state.boardState.currentPlayer.id = id;
  return state.players[id];
};

// Mark a tile as owned by a player with sensible defaults.
const own = (
  state: GameState,
  tileIndex: number,
  id: string,
  over: Partial<GameState['boardState']['ownedProps'][number]> = {},
): void => {
  state.boardState.ownedProps[tileIndex] = {
    id, color: 'red', houses: 0, mortgaged: false, ...over,
  };
};

// Brown group is tiles 1 and 3 (Mediterranean Avenue / Baltic Avenue), houseCost 50.
const BROWN = [1, 3];

const STANDARD_STREET_RENTS: Array<{ tile: number; base: number; tiers: number[] }> = [
  { tile: 1, base: 2, tiers: [10, 30, 90, 160, 250] },
  { tile: 3, base: 4, tiers: [20, 60, 180, 320, 450] },
  { tile: 6, base: 6, tiers: [30, 90, 270, 400, 550] },
  { tile: 8, base: 6, tiers: [30, 90, 270, 400, 550] },
  { tile: 9, base: 8, tiers: [40, 100, 300, 450, 600] },
  { tile: 11, base: 10, tiers: [50, 150, 450, 625, 750] },
  { tile: 13, base: 10, tiers: [50, 150, 450, 625, 750] },
  { tile: 14, base: 12, tiers: [60, 180, 500, 700, 900] },
  { tile: 16, base: 14, tiers: [70, 200, 550, 750, 950] },
  { tile: 18, base: 14, tiers: [70, 200, 550, 750, 950] },
  { tile: 19, base: 16, tiers: [80, 220, 600, 800, 1000] },
  { tile: 21, base: 18, tiers: [90, 250, 700, 875, 1050] },
  { tile: 23, base: 18, tiers: [90, 250, 700, 875, 1050] },
  { tile: 24, base: 20, tiers: [100, 300, 750, 925, 1100] },
  { tile: 26, base: 22, tiers: [110, 330, 800, 975, 1150] },
  { tile: 27, base: 22, tiers: [110, 330, 800, 975, 1150] },
  { tile: 29, base: 24, tiers: [120, 360, 850, 1025, 1200] },
  { tile: 31, base: 26, tiers: [130, 390, 900, 1100, 1275] },
  { tile: 32, base: 26, tiers: [130, 390, 900, 1100, 1275] },
  { tile: 34, base: 28, tiers: [150, 450, 1000, 1200, 1400] },
  { tile: 37, base: 35, tiers: [175, 500, 1100, 1300, 1500] },
  { tile: 39, base: 50, tiers: [200, 600, 1400, 1700, 2000] },
];

describe('sanitizeName / escapeHtml', () => {
  it('strips markup characters and trims', () => {
    expect(sanitizeName('  <b>Bob</b>  ')).toBe('bBob/b');
  });

  it('caps the name at 20 characters', () => {
    expect(sanitizeName('a'.repeat(50))).toHaveLength(20);
  });

  it('escapes HTML-significant characters', () => {
    expect(escapeHtml('<script>"x" & \'y\'')).toBe(
      '&lt;script&gt;&quot;x&quot; &amp; &#039;y&#039;',
    );
  });
});

describe('movePlayer', () => {
  it('advances without a bonus when it does not pass GO', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 5, accountBalance: 1500 });
    movePlayer(state, 'p1', 3);
    expect(state.players.p1.currentTile).toBe(8);
    expect(state.players.p1.accountBalance).toBe(1500);
  });

  it('wraps the board and pays $200 for passing GO', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 39, accountBalance: 1500, completedFirstLap: false });
    movePlayer(state, 'p1', 3);
    expect(state.players.p1.currentTile).toBe(2);
    expect(state.players.p1.accountBalance).toBe(1700);
    expect(state.players.p1.completedFirstLap).toBe(true);
  });

  it('pays $400 when landing exactly on GO', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 38, accountBalance: 1500, completedFirstLap: false });
    movePlayer(state, 'p1', 2);
    expect(state.players.p1.currentTile).toBe(0);
    expect(state.players.p1.accountBalance).toBe(1900);
    expect(state.players.p1.completedFirstLap).toBe(true);
  });
});

describe('ownsFullGroup / streetRent', () => {
  it('matches the standard Monopoly rent schedule for every street', () => {
    STANDARD_STREET_RENTS.forEach(({ tile, base, tiers }) => {
      const state = makeState();
      addPlayer(state, 'p1');
      const group = colorGroups[tileState[tile].color ?? ''];
      group.forEach(groupTile => own(state, groupTile, 'p1'));

      expect(streetRent(state, tile), `${tileState[tile].streetName} monopoly rent`).toBe(base * 2);
      tiers.forEach((rent, index) => {
        state.boardState.ownedProps[tile].houses = index + 1;
        expect(streetRent(state, tile), `${tileState[tile].streetName} with ${index + 1} buildings`).toBe(rent);
      });
    });
  });

  it('reports a monopoly only when every tile in the group is owned', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    own(state, 1, 'p1');
    expect(ownsFullGroup(state, 'p1', 'brown')).toBe(false);
    own(state, 3, 'p1');
    expect(ownsFullGroup(state, 'p1', 'brown')).toBe(true);
  });

  it('charges base rent for a single owned tile', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    own(state, 1, 'p1');
    expect(streetRent(state, 1)).toBe(2);
  });

  it('doubles base rent for an unbuilt monopoly', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    BROWN.forEach((t) => own(state, t, 'p1'));
    expect(streetRent(state, 1)).toBe(4);
  });

  it('uses the house tier once built up', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    BROWN.forEach((t) => own(state, t, 'p1'));
    state.boardState.ownedProps[1].houses = 2;
    // rentTiers for Mediterranean Avenue are [10, 30, 90, 160, 250]; index houses-1.
    expect(streetRent(state, 1)).toBe(30);
  });

  it('collects no rent while mortgaged', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    own(state, 1, 'p1', { mortgaged: true });
    expect(streetRent(state, 1)).toBe(0);
  });
});

describe('buildHouse', () => {
  it('builds a house, deducts the cost, and enforces the even-build rule', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 1000 });
    BROWN.forEach((t) => own(state, t, 'p1'));

    buildHouse(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].houses).toBe(1);
    expect(state.boardState.housesAvailable).toBe(31);
    expect(state.players.p1.accountBalance).toBe(950);

    // Tile 1 is now ahead of tile 3, so building on it again is blocked.
    buildHouse(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].houses).toBe(1);

    // Building on the lagging tile is allowed.
    buildHouse(state, 'p1', 3);
    expect(state.boardState.ownedProps[3].houses).toBe(1);
    expect(state.boardState.housesAvailable).toBe(30);
  });

  it('refuses to build without a full-group monopoly', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 1000 });
    own(state, 1, 'p1');
    buildHouse(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].houses).toBe(0);
    expect(state.players.p1.accountBalance).toBe(1000);
  });

  it('refuses to build when a tile in the group is mortgaged', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 1000 });
    own(state, 1, 'p1');
    own(state, 3, 'p1', { mortgaged: true });
    buildHouse(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].houses).toBe(0);
  });

  it('caps at a hotel (5) and does not build when unaffordable', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 40 });
    BROWN.forEach((t) => own(state, t, 'p1', { houses: 5 }));
    buildHouse(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].houses).toBe(5);
    expect(state.players.p1.accountBalance).toBe(40);
  });

  it('trades four bank houses for a hotel at the same building cost', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 1000 });
    BROWN.forEach((t) => own(state, t, 'p1', { houses: 4 }));
    state.boardState.housesAvailable = 24;

    buildHouse(state, 'p1', 1);

    expect(state.boardState.ownedProps[1].houses).toBe(5);
    expect(state.boardState.housesAvailable).toBe(28);
    expect(state.boardState.hotelsAvailable).toBe(11);
    expect(state.players.p1.accountBalance).toBe(950);
  });

  it('cannot build when the bank has no houses or hotels', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 1000 });
    BROWN.forEach((t) => own(state, t, 'p1'));
    state.boardState.housesAvailable = 0;

    buildHouse(state, 'p1', 1);

    expect(state.boardState.ownedProps[1].houses).toBe(0);
    expect(state.players.p1.accountBalance).toBe(1000);
  });
});

describe('sellHouse', () => {
  it('refunds half the build cost and keeps the group even', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 0 });
    own(state, 1, 'p1', { houses: 2 });
    own(state, 3, 'p1', { houses: 1 });

    // Tile 1 is at the group max, so it can be sold down first.
    sellHouse(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].houses).toBe(1);
    expect(state.players.p1.accountBalance).toBe(25);

    // Now both are level; selling from tile 3 (no longer the max) is blocked.
    own(state, 1, 'p1', { houses: 2 });
    sellHouse(state, 'p1', 3);
    expect(state.boardState.ownedProps[3].houses).toBe(1);
  });

  it('exchanges a sold hotel for four bank houses and returns the hotel', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 0 });
    own(state, 1, 'p1', { houses: 5 });
    own(state, 3, 'p1', { houses: 4 });
    state.boardState.housesAvailable = 24;

    sellHouse(state, 'p1', 1);

    expect(state.boardState.ownedProps[1].houses).toBe(4);
    expect(state.boardState.housesAvailable).toBe(20);
    expect(state.boardState.hotelsAvailable).toBe(13);
    expect(state.players.p1.accountBalance).toBe(25);
  });
});

describe('mortgageProperty / unmortgageProperty', () => {
  it('mortgages for half the tile price', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 0 });
    own(state, 1, 'p1');
    mortgageProperty(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].mortgaged).toBe(true);
    expect(state.players.p1.accountBalance).toBe(30);
  });

  it('refuses to mortgage a built-up property', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 0 });
    own(state, 1, 'p1', { houses: 1 });
    mortgageProperty(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].mortgaged).toBe(false);
    expect(state.players.p1.accountBalance).toBe(0);
  });

  it('lifts a mortgage for half the price plus 10% interest', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 100 });
    own(state, 1, 'p1', { mortgaged: true });
    unmortgageProperty(state, 'p1', 1);
    // Half of $60 plus 10% of $60.
    expect(state.boardState.ownedProps[1].mortgaged).toBe(false);
    expect(state.players.p1.accountBalance).toBe(64);
  });

  it('will not lift a mortgage the player cannot afford', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 10 });
    own(state, 1, 'p1', { mortgaged: true });
    unmortgageProperty(state, 'p1', 1);
    expect(state.boardState.ownedProps[1].mortgaged).toBe(true);
    expect(state.players.p1.accountBalance).toBe(10);
  });
});

describe('handleJailRoll', () => {
  it('escapes on a double and moves by the roll', () => {
    const state = makeState();
    addPlayer(state, 'p2');
    addPlayer(state, 'p1', { isJail: true, jailRounds: 1, currentTile: 10 });
    state.boardState.currentPlayer.id = 'p1';
    handleJailRoll(state, 'p1', { dice1: 3, dice2: 3 });
    expect(state.players.p1.isJail).toBe(false);
    expect(state.players.p1.currentTile).toBe(16);
  });

  it('is released automatically after two rounds', () => {
    const state = makeState();
    addPlayer(state, 'p2');
    addPlayer(state, 'p1', { isJail: true, jailRounds: 2, currentTile: 10 });
    state.boardState.currentPlayer.id = 'p1';
    handleJailRoll(state, 'p1', { dice1: 1, dice2: 2 });
    expect(state.players.p1.isJail).toBe(false);
    expect(state.players.p1.currentTile).toBe(13);
  });

  it('stays jailed and counts the round on a non-double', () => {
    const state = makeState();
    addPlayer(state, 'p2');
    addPlayer(state, 'p1', { isJail: true, jailRounds: 0, currentTile: 10 });
    state.boardState.currentPlayer.id = 'p1';
    handleJailRoll(state, 'p1', { dice1: 1, dice2: 2 });
    expect(state.players.p1.isJail).toBe(true);
    expect(state.players.p1.jailRounds).toBe(1);
    expect(state.players.p1.currentTile).toBe(10);
  });
});

describe('applyCard', () => {
  it('applies rewards and penalties', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 100 });
    applyCard(state, 'p1', { message: 'bank pays you', reward: 50 });
    expect(state.players.p1.accountBalance).toBe(150);
    applyCard(state, 'p1', { message: 'pay the bank', penalty: 30 });
    expect(state.players.p1.accountBalance).toBe(120);
  });

  it('collects from every other player', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 100 });
    addPlayer(state, 'p2', { accountBalance: 100 });
    addPlayer(state, 'p3', { accountBalance: 100 });
    applyCard(state, 'p1', { message: 'birthday', collectFromEachPlayer: 10 });
    expect(state.players.p1.accountBalance).toBe(120);
    expect(state.players.p2.accountBalance).toBe(90);
    expect(state.players.p3.accountBalance).toBe(90);
  });

  it('pays every other player', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 100 });
    addPlayer(state, 'p2', { accountBalance: 100 });
    applyCard(state, 'p1', { message: 'chairman', payEachPlayer: 40 });
    expect(state.players.p1.accountBalance).toBe(60);
    expect(state.players.p2.accountBalance).toBe(140);
  });

  it('grants a get-out-of-jail card and sends a player to jail', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 5 });
    applyCard(state, 'p1', { message: 'free pass', getOutOfJailFree: true });
    expect(state.players.p1.getOutOfJailCards).toBe(1);
    applyCard(state, 'p1', { message: 'go to jail', goToJail: true });
    expect(state.players.p1.isJail).toBe(true);
    expect(state.players.p1.currentTile).toBe(10);
  });

  it('moves relative to the current tile and wraps the board', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 2 });
    applyCard(state, 'p1', { message: 'go back 3', moveBy: -3 });
    expect(state.players.p1.currentTile).toBe(39);
  });
});

describe('first lap', () => {
  it.each([1, 5, 12])('skips purchases and rent on property tile %i', (currentTile) => {
    const state = makeState();
    const player = addPlayer(state, 'p1', { currentTile, completedFirstLap: false });
    const owner = addPlayer(state, 'p2');
    resolveTile(state, 'p1', 0);
    expect(state.turnInfo.canBuyProp).toBeUndefined();
    expect(state.boardState.auction).toBeNull();
    own(state, currentTile, 'p2');
    state.boardState.currentPlayer.id = 'p1';
    resolveTile(state, 'p1', 0);
    expect(player.accountBalance).toBe(1500);
    expect(owner.accountBalance).toBe(1500);
    expect(state.turnInfo.utilityRentPending).toBeUndefined();
  });

  it('skips board taxes but charges a card fee', () => {
    const state = makeState();
    const player = addPlayer(state, 'p1', { currentTile: 4, completedFirstLap: false });
    resolveTile(state, 'p1', 0);
    expect(player.accountBalance).toBe(1500);
    expect(state.boardState.freeParkingPot).toBe(0);
    player.currentTile = 7;
    resolveTile(state, 'p1', 0, () => ({ message: 'Pay a $15 fee.', penalty: 15 }));
    expect(player.accountBalance).toBe(1485);
    expect(state.boardState.freeParkingPot).toBe(15);
  });

  it('honors a Chance card that expressly charges railroad rent', () => {
    const state = makeState();
    const player = addPlayer(state, 'p1', { currentTile: 7, completedFirstLap: false });
    const owner = addPlayer(state, 'p2');
    own(state, 15, 'p2');
    resolveTile(state, 'p1', 0, () => ({
      message: 'Advance to the next railroad and pay double rent.',
      moveToNearest: 'railroad',
      railroadRentMultiplier: 2,
    }));
    expect(player.completedFirstLap).toBe(false);
    expect(player.accountBalance).toBe(1450);
    expect(owner.accountBalance).toBe(1550);
  });

  it('counts a card that advances to GO and leaves the lap incomplete on a jail card', () => {
    const state = makeState();
    const player = addPlayer(state, 'p1', { currentTile: 36, completedFirstLap: false });
    applyCard(state, 'p1', { message: 'Go to Jail.', goToJail: true });
    expect(player.completedFirstLap).toBe(false);
    expect(player.accountBalance).toBe(1500);
    player.isJail = false;
    player.currentTile = 36;
    applyCard(state, 'p1', { message: 'Advance to GO.', moveToTile: 0, reward: 200 });
    expect(player.completedFirstLap).toBe(true);
    expect(player.accountBalance).toBe(1700);
  });

  it('only includes players who finished their first lap in the auction', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    addPlayer(state, 'p2', { completedFirstLap: false });
    addPlayer(state, 'p3');
    startAuction(state, 1, 'p1');
    expect(state.boardState.auction?.active).toEqual(['p3']);
  });
});

describe('resolveTile', () => {
  it('flags an unowned property as buyable', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 1 });
    resolveTile(state, 'p1', 0);
    expect(state.turnInfo.canBuyProp).toBe(true);
  });

  it('transfers street rent to the owner', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 1, accountBalance: 1000 });
    addPlayer(state, 'p2', { accountBalance: 1000 });
    own(state, 1, 'p2');
    resolveTile(state, 'p1', 0);
    expect(state.players.p1.accountBalance).toBe(998);
    expect(state.players.p2.accountBalance).toBe(1002);
  });

  it('scales railroad rent with the number owned', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 5, accountBalance: 1000 });
    addPlayer(state, 'p2', { accountBalance: 1000 });
    // p2 owns two railroads: rent is 25 * 2^(2-1) = 50.
    own(state, 5, 'p2', { color: 'railroad' });
    own(state, 15, 'p2', { color: 'railroad' });
    resolveTile(state, 'p1', 0);
    expect(state.players.p1.accountBalance).toBe(950);
    expect(state.players.p2.accountBalance).toBe(1050);
  });

  it('waits for a separate utility rent roll', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 12, accountBalance: 1000 });
    addPlayer(state, 'p2', { accountBalance: 1000 });
    own(state, 12, 'p2', { color: 'company' });
    resolveTile(state, 'p1', 8);
    expect(state.turnInfo.utilityRentPending).toBe(true);
    expect(state.players.p1.accountBalance).toBe(1000);
    expect(state.players.p2.accountBalance).toBe(1000);
  });

  it('charges a tax tile against the bank', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 4, accountBalance: 1000 });
    resolveTile(state, 'p1', 0);
    // Income Tax on tile 4 is 200.
    expect(state.players.p1.accountBalance).toBe(800);
  });

  it('sends a player to jail from the go-to-jail tile', () => {
    const state = makeState();
    addPlayer(state, 'p1', { currentTile: 30 });
    addPlayer(state, 'p2');
    resolveTile(state, 'p1', 0);
    expect(state.players.p1.isJail).toBe(true);
    expect(state.players.p1.currentTile).toBe(10);
  });
});

describe('opening rolls', () => {
  const rollTotal = (value: number) => () => {
    const dice1 = Math.min(6, value - 1);
    return { dice1, dice2: value - dice1 };
  };

  it('waits for everyone to roll before starting with the highest total', () => {
    const state = makeState();
    state.boardState.gameStarted = false;
    addPlayer(state, 'ava');
    addPlayer(state, 'ben');
    addPlayer(state, 'cora');
    expect(beginOpeningRoll(state)).toBe(true);
    expect(rollForTurnOrder(state, 'ava', 1, rollTotal(6))).toBe(true);
    expect(rollForTurnOrder(state, 'ava', 1, rollTotal(12))).toBe(false);
    expect(rollForTurnOrder(state, 'cora', 1, rollTotal(9))).toBe(true);
    expect(state.boardState.gameStarted).toBe(false);
    expect(rollForTurnOrder(state, 'ben', 1, rollTotal(5))).toBe(true);
    expect(state.boardState.players).toEqual(['cora', 'ava', 'ben']);
    expect(state.boardState.currentPlayer.id).toBe('cora');
    expect(state.boardState.gameStarted).toBe(true);
    expect(state.players.cora.currentTile).toBe(0);
    nextTurn(state);
    expect(state.boardState.currentPlayer.id).toBe('ava');
  });

  it('keeps each tied group in its original position through repeated tiebreakers', () => {
    const state = makeState();
    state.boardState.gameStarted = false;
    for (const id of ['a', 'b', 'c', 'd', 'e']) addPlayer(state, id);
    beginOpeningRoll(state);
    for (const [id, score] of Object.entries({ a: 9, b: 9, c: 7, d: 6, e: 6 })) {
      rollForTurnOrder(state, id, 1, rollTotal(score));
    }

    expect(state.boardState.openingRoll?.groups).toEqual([['a', 'b'], ['c'], ['d', 'e']]);
    expect(rollForTurnOrder(state, 'c', 2, rollTotal(12))).toBe(false);
    expect(rollForTurnOrder(state, 'a', 1, rollTotal(12))).toBe(false);
    for (const [id, score] of Object.entries({ a: 3, b: 3, d: 11, e: 12 })) {
      rollForTurnOrder(state, id, 2, rollTotal(score));
    }
    expect(state.boardState.openingRoll?.groups).toEqual([['a', 'b'], ['c'], ['e'], ['d']]);
    expect(rollForTurnOrder(state, 'e', 3, rollTotal(12))).toBe(false);
    rollForTurnOrder(state, 'a', 3, rollTotal(3));
    rollForTurnOrder(state, 'b', 3, rollTotal(4));
    expect(state.boardState.openingRoll).toBeUndefined();
    expect(state.boardState.players).toEqual(['b', 'a', 'c', 'e', 'd']);
    expect(state.boardState.openingRollResult?.order).toEqual(['b', 'a', 'c', 'e', 'd']);
    expect(state.boardState.openingRollResult?.rolls.b?.map(({ dice }) => dice.dice1 + dice.dice2))
      .toEqual([9, 3, 4]);
  });
});

describe('nextTurn', () => {
  it('advances to the next player and wraps around', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    addPlayer(state, 'p2');
    addPlayer(state, 'p3');
    state.boardState.currentPlayer.id = 'p1';
    nextTurn(state);
    expect(state.boardState.currentPlayer.id).toBe('p2');
    state.boardState.currentPlayer.id = 'p3';
    nextTurn(state);
    expect(state.boardState.currentPlayer.id).toBe('p1');
  });
});

describe('debt and bankruptcy', () => {
  it('keeps a player with zero cash and no debt in the game', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 0 });
    addPlayer(state, 'p2', { accountBalance: 1500 });
    own(state, 1, 'p1');
    nextTurn(state);
    expect(state.players.p1.accountBalance).toBe(0);
    expect(state.boardState.ownedProps[1].id).toBe('p1');
    expect(state.boardState.winner).toBeNull();
  });

  it('waits for the debtor to mortgage a chosen property, then settles rent once', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 20, currentTile: 39 });
    addPlayer(state, 'p2', { accountBalance: 1000 });
    own(state, 1, 'p1');
    own(state, 39, 'p2');
    resolveTile(state, 'p1', 0);
    expect(state.boardState.pendingDebt?.amount).toBe(50);
    expect(state.boardState.currentPlayer.id).toBe('p1');
    expect(state.players.p2.accountBalance).toBe(1000);
    mortgageProperty(state, 'p1', 1);
    continueDebtResolution(state);
    continueDebtResolution(state);
    expect(state.players.p1.accountBalance).toBe(0);
    expect(state.players.p2.accountBalance).toBe(1050);
    expect(state.boardState.currentPlayer.id).toBe('p2');
    expect(state.boardState.pendingDebt).toBeUndefined();
  });

  it('lets only the creditor choose between buying a mortgaged deed and lifting it immediately', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 4, currentTile: 39 });
    addPlayer(state, 'p2', { accountBalance: 100 });
    addPlayer(state, 'p3', { accountBalance: 100 });
    own(state, 1, 'p1', { mortgaged: true });
    own(state, 3, 'p1', { mortgaged: true });
    own(state, 39, 'p2');
    resolveTile(state, 'p1', 0);
    expect(state.players.p1).toBeUndefined();
    expect(state.players.p2.accountBalance).toBe(104);
    chooseBankruptcyDeed(state, 'p3', 1, 'mortgaged');
    expect(state.boardState.ownedProps[1]).toBeUndefined();
    chooseBankruptcyDeed(state, 'p2', 1, 'mortgaged');
    chooseBankruptcyDeed(state, 'p2', 3, 'unmortgaged');
    expect(state.boardState.ownedProps[1]).toMatchObject({ id: 'p2', mortgaged: true });
    expect(state.boardState.ownedProps[3]).toMatchObject({ id: 'p2', mortgaged: false });
    expect(state.players.p2.accountBalance).toBe(62);
    expect(state.boardState.bankruptcyOffer).toBeUndefined();
  });

  it('auctions deeds after bankruptcy to the board while two or more players remain', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 0, currentTile: 4 });
    addPlayer(state, 'p2', { accountBalance: 1500 });
    addPlayer(state, 'p3', { accountBalance: 1500 });
    own(state, 1, 'p1');
    resolveTile(state, 'p1', 0);
    expect(state.players.p1).toBeUndefined();
    expect(state.boardState.finishedPlayers.p1).toBeDefined();
    expect(state.boardState.ownedProps[1]).toBeUndefined();
    expect(state.boardState.auction?.tileID).toBe(1);
    expect(state.boardState.winner).toBeNull();
    finalizeAuction(state);
    continueDebtResolution(state);
    expect(state.boardState.winner).toBeNull();
    expect(state.boardState.finishedPlayers.p1.place).toBe(3);
  });

  it('skips deed decisions when the last opponent goes bankrupt and records each place', () => {
    const state = makeState();
    addPlayer(state, 'p1', { name: 'First out', accountBalance: 0, currentTile: 4 });
    addPlayer(state, 'p2', { name: 'Runner-up', accountBalance: 0, currentTile: 39 });
    addPlayer(state, 'p3', { name: 'Winner' });
    own(state, 1, 'p2', { mortgaged: true });
    own(state, 39, 'p3');
    resolveTile(state, 'p1', 0);
    resolveTile(state, 'p2', 0);
    expect(state.boardState.bankruptcyOffer).toBeUndefined();
    expect(state.boardState.auction).toBeNull();
    expect(state.boardState.finishedPlayers.p1.place).toBe(3);
    expect(state.boardState.finishedPlayers.p2.place).toBe(2);
    expect(state.boardState.winner).toMatchObject({ name: 'Winner', place: 1 });
  });

  it('does not declare a winner while nobody has been eliminated', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 1500 });
    checkWinner(state);
    expect(state.boardState.winner).toBeNull();
  });
});

describe('last building auctions', () => {
  it('offers the last house to eligible rivals using the requester’s build price', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    addPlayer(state, 'p2');
    addPlayer(state, 'p3');
    own(state, 37, 'p1');
    own(state, 39, 'p1');
    own(state, 1, 'p2');
    own(state, 3, 'p2');
    own(state, 16, 'p3');
    state.boardState.housesAvailable = 1;
    expect(startBuildingAuction(state, 'p1', 39)).toBe(true);
    const auction = state.boardState.auction!;
    expect(auction.price / 2).toBe(100);
    expect(auction.building?.eligibleTiles).toEqual({ p1: [39], p2: [1, 3] });
    auction.highestBidder = 'p2';
    auction.highestBid = 100;
    auction.building!.highestBidTile = 3;
    finalizeAuction(state);
    expect(state.boardState.ownedProps[3]).toMatchObject({ id: 'p2', houses: 1 });
    expect(state.boardState.ownedProps[39]).toMatchObject({ id: 'p1', houses: 0 });
    expect(state.players.p2.accountBalance).toBe(1400);
    expect(state.boardState.housesAvailable).toBe(0);
    expect(state.boardState.currentPlayer.id).toBe('p1');
  });

  it('requires four houses across the group and sells an uncontested hotel at list price', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    addPlayer(state, 'p2');
    own(state, 37, 'p1', { houses: 4 });
    own(state, 39, 'p1', { houses: 4 });
    own(state, 1, 'p2', { houses: 4 });
    own(state, 3, 'p2', { houses: 3 });
    state.boardState.hotelsAvailable = 1;
    state.boardState.housesAvailable = 12;
    expect(startBuildingAuction(state, 'p1', 39)).toBe(false);
    state.boardState.ownedProps[3].houses = 4;
    expect(startBuildingAuction(state, 'p1', 39)).toBe(true);
    finalizeAuction(state);
    expect(state.players.p1.accountBalance).toBe(1300);
    expect(state.boardState.ownedProps[39].houses).toBe(5);
    expect(state.boardState.hotelsAvailable).toBe(0);
    expect(state.boardState.housesAvailable).toBe(16);
  });
});

describe('finalizeAuction', () => {
  it('awards the tile to the highest bidder and charges them', () => {
    const state = makeState();
    addPlayer(state, 'p1', { accountBalance: 1000 });
    addPlayer(state, 'p2', { accountBalance: 1000 });
    state.boardState.auction = {
      initiatorId: null,
      tileID: 1,
      tileName: 'Mediterranean Avenue',
      price: 60,
      highestBid: 120,
      highestBidder: 'p2',
      highestBidderName: 'Player',
      active: ['p1', 'p2'],
      passed: [],
      timer: 0,
    };
    finalizeAuction(state);
    expect(state.players.p2.accountBalance).toBe(880);
    expect(state.boardState.ownedProps[1].id).toBe('p2');
    expect(state.boardState.auction).toBeNull();
  });

  it('leaves the tile unowned when there were no bids', () => {
    const state = makeState();
    addPlayer(state, 'p1');
    state.boardState.auction = {
      initiatorId: null,
      tileID: 1,
      tileName: 'Mediterranean Avenue',
      price: 60,
      highestBid: 0,
      highestBidder: null,
      highestBidderName: null,
      active: ['p1'],
      passed: [],
      timer: 0,
    };
    finalizeAuction(state);
    expect(state.boardState.ownedProps[1]).toBeUndefined();
    expect(state.boardState.auction).toBeNull();
  });
});

describe('Lifetime stats', () => {
  it('only publishes a complete result and counts actual rent across a restart', () => {
    const state = makeState();
    addPlayer(state, 'a', { name: 'ADAM' });
    addPlayer(state, 'b', { name: 'Custom', accountBalance: 80 });
    trackMatch(state);
    const charge = (game: GameState, amount: number) =>
      chargeDebts(game, [{ debtorId: 'b', creditorId: 'a', amount, reason: 'rent' }], () => {});
    charge(state, 30);
    expect(completedStats(state)).toEqual([]);
    const restored = structuredClone(state);
    trackMatch(restored, structuredClone(matchStats(state)));
    charge(restored, 200);
    expect(completedStats(restored)).toMatchObject([
      { key: 'custom', place: 2, eliminatedBy: 'adam', totals: { rentPaid: 80 } },
      { key: 'adam', place: 1, totals: { rentReceived: 80, biggestRent: 50, eliminations: 1 } },
    ]);
  });

  it('only counts successful purchases and completed color groups', () => {
    const state = makeState();
    addPlayer(state, 'a');
    addPlayer(state, 'b');
    trackMatch(state);
    own(state, 1, 'a');
    buildHouse(state, 'a', 1);
    startAuction(state, 3, 'b');
    Object.assign(state.boardState.auction!, { highestBidder: 'a', highestBid: 40 });
    finalizeAuction(state);
    buildHouse(state, 'a', 1);
    expect(matchStats(state)?.a).toMatchObject({
      deeds: 1, sets: 1, auctions: 1, auctionSpend: 40, bestDiscount: 20, houses: 1,
    });
  });
});
