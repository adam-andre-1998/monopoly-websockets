import { stats, trackCash, acquired } from './stats';
import {
  getPropertyGroup, hasPendingBoardDecision, mortgageAmount, mortgageFee, tileState, unmortgageAmount, type GameState,
} from '@monopoly/shared';
import { startAuction } from './auction';
import { playerLog, propertyLog, sendToLog } from './text';
import { checkWinner, nextTurn } from './turn';

export type Debt = NonNullable<GameState['boardState']['pendingDebt']>;
type DeedChoice = 'mortgaged' | 'unmortgaged' | 'decline';

export interface SavedDebt {
  debts: Debt[];
  bankDeeds: number[];
  turnPlayer: string;
  bail: boolean;
}

interface DebtResolution extends SavedDebt {
  resume: () => void;
}

const resolutions = new WeakMap<GameState, DebtResolution>();
export function saveDebt(state: GameState): SavedDebt | undefined {
  const current = resolutions.get(state);
  if (!current) return;
  const { debts, bankDeeds, turnPlayer, bail } = current;
  return { debts, bankDeeds, turnPlayer, bail };
}

export function restoreDebt(state: GameState, saved: SavedDebt, resume: () => void): void {
  if (state.boardState.pendingDebt) state.boardState.pendingDebt = saved.debts[0];
  resolutions.set(state, { ...saved, resume });
}
const returnedCards = new WeakMap<GameState, Array<'chance' | 'chest'>>();

export const takeReturnedCards = (state: GameState): Array<'chance' | 'chest'> => {
  const cards = returnedCards.get(state) ?? [];
  returnedCards.delete(state);
  return cards;
};

export const turnIsBlocked = (state: GameState): boolean =>
  hasPendingBoardDecision(state.boardState) || !!state.boardState.slowRoll;

const assetsFor = (state: GameState, playerId: string) =>
  Object.entries(state.boardState.ownedProps)
    .filter(([, deed]) => deed.id === playerId)
    .map(([id, deed]) => ({ id: Number(id), deed }));

const saleValue = (id: number, buildings: number): number =>
  Math.floor((tileState[id].houseCost ?? 0) / 2) * buildings;

const liquidationValue = (state: GameState, assets: ReturnType<typeof assetsFor>): number =>
  assets.reduce((total, { id, deed }) => {
    // An old trade may have left someone else's buildings in this group.
    const blocked = getPropertyGroup(id).some(member => {
      const neighbor = state.boardState.ownedProps[member];
      return neighbor && neighbor.id !== deed.id && neighbor.houses > 0;
    });
    const mortgage = deed.mortgaged || blocked ? 0 : mortgageAmount(tileState[id].price ?? 0);
    return total + saleValue(id, deed.houses) + mortgage;
  }, 0);

const pay = (state: GameState, debt: Debt, amount: number): void => {
  const debtor = state.players[debt.debtorId];
  debtor.accountBalance -= amount;
  const creditor = debt.creditorId ? state.players[debt.creditorId] : undefined;
  if (creditor) creditor.accountBalance += amount;
  else state.boardState.freeParkingPot += amount;
  if (debt.reason === 'bail') stats(state, debt.debtorId).bail += amount;
  if (creditor && debt.creditorId) {
    trackCash(state, debt.creditorId);
    if (debt.reason === 'rent') {
      stats(state, debt.debtorId).rentPaid += amount;
      const owner = stats(state, debt.creditorId);
      owner.rentReceived += amount;
      owner.biggestRent = Math.max(owner.biggestRent, amount);
    }
  }
  const recipient = creditor ? ` to ${playerLog(creditor)}` : '';
  const description = debt.reason === 'rent' ? 'rent' : `for ${debt.reason}`;
  sendToLog(state, `${playerLog(debtor)} paid $${amount} ${description}${recipient}.`);
};

const bankrupt = (state: GameState, debt: Debt, resolution: DebtResolution): void => {
  const debtor = state.players[debt.debtorId];
  const assets = assetsFor(state, debt.debtorId);
  debtor.accountBalance += liquidationValue(state, assets);
  const partial = Math.min(debt.amount, debtor.accountBalance);
  if (debt.creditorId) {
    stats(state, debt.creditorId).eliminations++;
    stats(state, debt.debtorId).eliminatedBy = state.players[debt.creditorId].name;
  } else stats(state, debt.debtorId).boardLosses++;
  if (partial > 0) pay(state, debt, partial);

  const board = state.boardState;
  for (const { id, deed } of assets) {
    if (deed.houses === 5) board.hotelsAvailable += 1;
    else board.housesAvailable += deed.houses;
    delete board.ownedProps[id];
  }
  const tileIds = assets.map(({ id }) => id);
  if (board.players.length > 2) {
    if (!debt.creditorId) {
      resolution.bankDeeds.push(...tileIds);
    } else if (tileIds.length && state.players[debt.creditorId]?.completedFirstLap) {
      board.bankruptcyOffer = { creditorId: debt.creditorId, tileIds };
    }
  }

  const cards = debtor.getOutOfJailCardDecks ?? [];
  if (cards.length) returnedCards.set(state, [...(returnedCards.get(state) ?? []), ...cards]);
  sendToLog(state, `${playerLog(debtor)} went bankrupt owing $${debt.amount - partial} for ${debt.reason}.`);
  board.finishedPlayers[debt.debtorId] = {
    name: debtor.name, color: debtor.color, completedFirstLap: debtor.completedFirstLap, place: board.players.length,
  };
  if (board.currentPlayer.id === debt.debtorId) nextTurn(state);
  delete state.players[debt.debtorId];
  board.players = board.players.filter(id => id !== debt.debtorId);
};

export const continueDebtResolution = (state: GameState): void => {
  const resolution = resolutions.get(state);
  const board = state.boardState;
  if (!resolution || board.auction) return;
  if (board.bankruptcyOffer) {
    if (state.players[board.bankruptcyOffer.creditorId]) return;
    delete board.bankruptcyOffer;
  }

  while (true) {
    const bankDeed = resolution.bankDeeds.shift();
    if (bankDeed !== undefined) {
      if (startAuction(state, bankDeed, null, true)) return;
      continue;
    }
    const debt = resolution.debts[0];
    if (!debt) break;
    const debtor = state.players[debt.debtorId];
    if (!debtor || (debt.creditorId && !state.players[debt.creditorId])) {
      delete board.pendingDebt;
      resolution.debts.shift();
      continue;
    }
    if (debtor.accountBalance >= debt.amount) {
      delete board.pendingDebt;
      pay(state, debt, debt.amount);
      resolution.debts.shift();
      continue;
    }
    if (debtor.accountBalance + liquidationValue(state, assetsFor(state, debt.debtorId)) >= debt.amount) {
      if (board.pendingDebt !== debt) {
        sendToLog(state, `${playerLog(debtor)} owes $${debt.amount} for ${debt.reason} and needs to raise cash.`);
      }
      board.pendingDebt = debt;
      return;
    }
    delete board.pendingDebt;
    resolution.debts.shift();
    bankrupt(state, debt, resolution);
    if (board.players.length === 1) {
      resolutions.delete(state);
      checkWinner(state);
      return;
    }
    if (board.bankruptcyOffer) return;
  }

  delete board.pendingDebt;
  resolutions.delete(state);
  resolution.resume();
  if (!turnIsBlocked(state)) checkWinner(state);
};

export const chargeDebts = (state: GameState, debts: Debt[], resume: () => void): void => {
  const payable = debts.filter(debt => debt.amount > 0);
  if (payable.length === 0) {
    resume();
    return;
  }
  resolutions.set(state, {
    debts: payable, bankDeeds: [], resume,
    turnPlayer: state.boardState.currentPlayer.id, bail: payable[0].reason === 'bail',
  });
  continueDebtResolution(state);
};

export const chooseBankruptcyDeed = (
  state: GameState, playerId: string, tileId: number, choice: DeedChoice,
): void => {
  const offer = state.boardState.bankruptcyOffer;
  const player = state.players[playerId];
  if (!player || offer?.creditorId !== playerId || !offer.tileIds.includes(tileId)) return;
  if (choice !== 'mortgaged' && choice !== 'unmortgaged' && choice !== 'decline') return;

  if (choice !== 'decline') {
    if (!player.completedFirstLap) return;
    const tile = tileState[tileId];
    const price = tile.price ?? 0;
    const cost = choice === 'mortgaged' ? mortgageFee(price) : unmortgageAmount(price);
    if (player.accountBalance < cost) return;
    player.accountBalance -= cost;
    state.boardState.ownedProps[tileId] = {
      id: playerId, color: player.color, houses: 0, mortgaged: choice === 'mortgaged',
    };
    acquired(state, playerId, [tileId]);
    sendToLog(state, `${playerLog(player)} bought ${propertyLog(tile)} ${choice} for $${cost}.`);
  }
  offer.tileIds = offer.tileIds.filter(id => id !== tileId);
  if (offer.tileIds.length === 0) declineBankruptcyDeeds(state, playerId);
};

export const declineBankruptcyDeeds = (state: GameState, playerId: string): void => {
  if (state.boardState.bankruptcyOffer?.creditorId !== playerId) return;
  delete state.boardState.bankruptcyOffer;
  continueDebtResolution(state);
};
