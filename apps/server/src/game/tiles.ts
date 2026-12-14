import { stats, trackCash } from './stats';
import {
  tileState,
  type GameCard,
  type GameState,
  type DiceValue,
} from '@monopoly/shared';
import { playerLog, propertyLog, sendToLog } from './text';
import { finishTurn, nextTurn } from './turn';
import { streetRent } from './property';
import { startAuction } from './auction';
import { chargeDebts, type Debt } from './debt';

const railRoadTiles = [5, 15, 25, 35];
const utilityTiles = [12, 28];
type CardDeckName = 'chance' | 'chest';
type CardDrawer = (deck: CardDeckName) => GameCard | undefined;
export interface Movement {
  walk: (steps: number, arrive: () => void) => void;
  afterCard: (id: number, steps: number, direct: boolean, arrive: () => void) => void;
}

function cardSteps(card: GameCard, from: number): number {
  if (card.goToJail) return 10 - from;
  let target = card.moveToTile;
  if (card.moveToNearest) {
    const destinations = card.moveToNearest === 'railroad' ? railRoadTiles : utilityTiles;
    target = destinations.find(tile => tile > from) ?? destinations[0];
  }
  return target === undefined ? card.moveBy ?? 0 : (target - from + 40) % 40;
}
interface CardRentModifiers {
  railroadRentMultiplier?: number;
  utilityRentMultiplier?: number;
}

// Decide what happens when a player lands on a property tile: offer to buy an
// unowned tile, run `payRent` on someone else's tile, or just pass the turn on
// when the player already owns it.
export const checkOwned = (
  state: GameState,
  playerId: string,
  currentTile: number,
  getRent: () => Debt | void,
): void => {
  if (!Object.prototype.hasOwnProperty.call(state.boardState.ownedProps, currentTile)) {
    const price = tileState[currentTile].price ?? 0;
    if (state.players[playerId].accountBalance < price) startAuction(state, currentTile, playerId);
    else state.turnInfo.canBuyProp = true;
  } else if (state.boardState.ownedProps[currentTile].id !== playerId) {
    const rent = getRent();
    chargeDebts(state, rent ? [rent] : [], () => finishTurn(state, playerId));
  } else {
    finishTurn(state, playerId);
  }
};

// Apply the effects of a drawn Chance / Community Chest card to a player, then
// log the card's message. Turn advancement is handled by the caller.
export const applyCard = (
  state: GameState,
  playerId: string,
  card: GameCard,
  deckName: CardDeckName = 'chance',
  resume: () => void = () => {},
): void => {
  const player = state.players[playerId];
  if (!player) return;
  const startTile = player.currentTile;
  const debts: Debt[] = [];

  if (card.reward) player.accountBalance += card.reward;
  if (card.penalty) {
    debts.push({ debtorId: playerId, creditorId: null, amount: card.penalty, reason: 'a card fee' });
  }

  if (card.repairPerHouse || card.repairPerHotel) {
    let houses = 0;
    let hotels = 0;
    Object.values(state.boardState.ownedProps).forEach((owned) => {
      if (owned.id !== playerId) return;
      if (owned.houses === 5) hotels += 1;
      else houses += owned.houses;
    });
    const repairCost = houses * (card.repairPerHouse ?? 0) + hotels * (card.repairPerHotel ?? 0);
    debts.push({ debtorId: playerId, creditorId: null, amount: repairCost, reason: 'building repairs' });
  }

  if (typeof card.collectFromEachPlayer === 'number') {
    const amount = card.collectFromEachPlayer;
    Object.keys(state.players).forEach((otherId) => {
      if (otherId === playerId) return;
      debts.push({ debtorId: otherId, creditorId: playerId, amount, reason: 'a card payment' });
    });
  }

  if (typeof card.payEachPlayer === 'number') {
    const amount = card.payEachPlayer;
    Object.keys(state.players).forEach((otherId) => {
      if (otherId === playerId) return;
      debts.push({ debtorId: playerId, creditorId: otherId, amount, reason: 'a card payment' });
    });
  }

  if (card.getOutOfJailFree) {
    player.getOutOfJailCards += 1;
    player.getOutOfJailCardDecks.push(deckName);
  }

  if (card.goToJail) {
    player.currentTile = 10;
    player.isJail = true;
    stats(state, playerId).jail++;
    player.jailRounds = 0;
  } else {
    player.currentTile = (startTile + cardSteps(card, startTile) + 40) % 40;
  }

  sendToLog(state, `${playerLog(player)} drew ${deckName === 'chance' ? 'Chance' : 'Community Chest'}: ${card.message}`);

  const crossedGo = !card.goToJail
    && ((typeof card.moveToTile === 'number' && card.moveToTile < startTile)
      || (typeof card.moveToNearest === 'string' && player.currentTile < startTile)
      || (typeof card.moveBy === 'number' && card.moveBy > 0 && startTile + card.moveBy >= 40));
  // Moving directly to GO pays the card's explicit $200 reward; other forward
  // card movement that wraps past GO gets the usual salary once.
  const goSalaryAlreadyPaid = player.currentTile === 0 && (card.reward ?? 0) >= 200;
  if (crossedGo) player.completedFirstLap = true;
  if (crossedGo && !goSalaryAlreadyPaid) {
    player.accountBalance += 200;
    trackCash(state, playerId);
    sendToLog(state, `${playerLog(player)} passed GO and received $200.`);
  }
  chargeDebts(state, debts, resume);
};

// Resolve whatever tile a player has just landed on: pay rent, draw a card, go to
// jail, pay tax, or offer to buy an unowned property. Advances the turn itself for
// every outcome except an unowned buyable tile (which waits for buy / end turn).
export const resolveTile = (
  state: GameState,
  playerId: string,
  diceResult: number,
  drawCard?: CardDrawer,
  rentModifiers: CardRentModifiers = {},
  movement?: Movement,
): void => {
  const player = state.players[playerId];
  if (!player) return;
  const { currentTile } = player;
  const tile = tileState[currentTile];
  const rent = tile.rent ?? 0;
  const owned = state.boardState.ownedProps[currentTile];

  if (!player.completedFirstLap) {
    // Only an explicit card instruction can charge rent before a player passes GO.
    const cardChargesRent = owned && (
      (tile.tileType === 'railroad' && rentModifiers.railroadRentMultiplier)
      || (tile.tileType === 'company' && rentModifiers.utilityRentMultiplier)
    );
    const isProperty = ['normal', 'railroad', 'company'].includes(tile.tileType);
    if (tile.tileType === 'expense' || (isProperty && !cardChargesRent)) {
      finishTurn(state, playerId);
      return;
    }
  }

  switch (tile.tileType) {
    case 'normal':
      checkOwned(state, playerId, currentTile, () => {
        const owned = state.boardState.ownedProps[currentTile];
        const currentTileOwner = owned.id;
        const rentDue = streetRent(state, currentTile);
        if (rentDue <= 0) {
          sendToLog(state, `${playerLog(player)} landed on ${propertyLog(tile)} (mortgaged) — no rent due.`);
          return;
        }
        return { debtorId: playerId, creditorId: currentTileOwner, amount: rentDue, reason: 'rent' };
      });
      break;
    case 'expense':
      chargeDebts(state, [{ debtorId: playerId, creditorId: null, amount: rent, reason: 'taxes' }],
        () => finishTurn(state, playerId));
      break;
    case 'parking': {
      const payout = state.boardState.freeParkingPot;
      if (payout > 0) {
        player.accountBalance += payout;
        const record = stats(state, playerId);
        record.jackpots++;
        record.parkingCash += payout;
        record.biggestJackpot = Math.max(record.biggestJackpot, payout);
        state.boardState.freeParkingPot = 0;
        sendToLog(state, `${playerLog(player)} collected $${payout} from Free Parking.`);
      }
      finishTurn(state, playerId);
      break;
    }
    case 'railroad':
      checkOwned(state, playerId, currentTile, () => {
        const ownerId = state.boardState.ownedProps[currentTile].id;
        if (state.boardState.ownedProps[currentTile].mortgaged) {
          sendToLog(state, `${playerLog(player)} landed on ${propertyLog(tile)} (mortgaged) — no rent due.`);
          return;
        }
        let ownedRailroads = 0;
        railRoadTiles.forEach((tileNumb) => {
          if (
            state.boardState.ownedProps[tileNumb]
            && state.boardState.ownedProps[tileNumb].id === ownerId
            && !state.boardState.ownedProps[tileNumb].mortgaged
          ) {
            ownedRailroads += 1;
          }
        });
        const priceToPay = 25 * 2 ** (ownedRailroads - 1) * (rentModifiers.railroadRentMultiplier ?? 1);
        return { debtorId: playerId, creditorId: ownerId, amount: priceToPay, reason: 'rent' };
      });
      break;
    case 'gojail':
      player.isJail = true;
      stats(state, playerId).jail++;
      player.jailRounds = 0;
      player.currentTile = 10;
      sendToLog(state, `${playerLog(player)} was sent to jail.`);
      nextTurn(state);
      break;
    case 'jail':
      finishTurn(state, playerId);
      break;
    case 'company': {
      if (!owned) {
        if (player.accountBalance < (tile.price ?? 0)) startAuction(state, currentTile, playerId);
        else state.turnInfo.canBuyProp = true;
      } else if (owned.id === playerId) {
        finishTurn(state, playerId);
      } else if (owned.mortgaged) {
        sendToLog(state, `${playerLog(player)} landed on ${propertyLog(tile)} (mortgaged) — no rent due.`);
        finishTurn(state, playerId);
      } else {
        state.turnInfo.utilityRentPending = true;
        if (rentModifiers.utilityRentMultiplier) {
          state.turnInfo.utilityRentMultiplier = rentModifiers.utilityRentMultiplier;
        }
        sendToLog(state, `${playerLog(player)} landed on ${propertyLog(tile)}. Roll again to determine rent.`);
      }
      break;
    }
    case 'chance':
    case 'chest': {
      const deckName = tile.tileType === 'chance' ? 'chance' : 'chest';
      const card = drawCard?.(deckName);
      if (!card) {
        finishTurn(state, playerId);
        break;
      }
      const cardId = state.boardState.nextCardId++;
      stats(state, playerId)[deckName]++;
      // Live turns pause here. The private card stays in room.lastDraw until
      // the drawing seat reveals it, including after a saved game is restored.
      state.boardState.drawnCards.push({
        id: cardId,
        playerId,
        deck: tile.tileType,
        faceDown: !!movement,
        message: movement ? '' : card.message,
      });
      if (!movement) resolveDrawnCard(state, playerId, diceResult, card, deckName, cardId, drawCard);
      break;
    }
    default:
      finishTurn(state, playerId);
      break;
  }
};

export function resolveDrawnCard(
  state: GameState, playerId: string, diceResult: number, card: GameCard, deckName: CardDeckName,
  cardId: number, drawCard?: CardDrawer, movement?: Movement,
): void {
  const tileBeforeCard = state.players[playerId].currentTile;
  const arrive = () => applyCard(state, playerId, card, deckName, () => {
    const player = state.players[playerId];
    if (!player) return;
    if (player.currentTile !== tileBeforeCard && !player.isJail) {
      resolveTile(state, playerId, diceResult, drawCard, {
        railroadRentMultiplier: card.railroadRentMultiplier,
        utilityRentMultiplier: card.utilityRentMultiplier,
      }, movement);
    } else if (player.isJail) {
      nextTurn(state);
    } else {
      finishTurn(state, playerId);
    }
  });
  const steps = cardSteps(card, tileBeforeCard);
  if (steps && movement) movement.afterCard(cardId, steps, !!card.goToJail, arrive);
  else arrive();
}

// Resolve a roll made from jail. Doubles free the player; on the third attempt,
// a failed roll requires $50 bail. Escaping players move and resolve their tile.
export const handleJailRoll = (
  state: GameState,
  playerId: string,
  dice: DiceValue,
  drawCard?: CardDrawer,
  movement?: Movement,
  bailPaid = false,
): void => {
  const player = state.players[playerId];
  if (!player) return;
  const { jailRounds, currentTile } = player;
  const diceResult = dice.dice1 + dice.dice2;
  state.boardState.diceValue = dice;

  const rolledDoubles = dice.dice1 === dice.dice2;
  const thirdAttempt = jailRounds >= 2;

  if (rolledDoubles || thirdAttempt) {
    const leaveJail = () => {
      if (!state.players[playerId]) return;
      state.boardState.currentPlayer.hasMoved = true;
      player.isJail = false;
      if (rolledDoubles) stats(state, playerId).escapes++;
      player.jailRounds = 0;
      sendToLog(state, rolledDoubles
        ? `${playerLog(player)} rolled doubles and escaped jail!`
        : `${playerLog(player)} left jail after the third roll.`);
      const arrive = () => {
        player.currentTile = currentTile + diceResult;
        resolveTile(state, playerId, diceResult, drawCard, {}, movement);
      };
      if (movement) movement.walk(diceResult, arrive);
      else arrive();
    };
    if (thirdAttempt && !rolledDoubles && !bailPaid) {
      chargeDebts(state, [{ debtorId: playerId, creditorId: null, amount: 50, reason: 'bail' }], leaveJail);
    } else {
      leaveJail();
    }
  } else {
    player.jailRounds += 1;
    sendToLog(state, `${playerLog(player)} has to stay in jail.`);
    nextTurn(state);
  }
};
