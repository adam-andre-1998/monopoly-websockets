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
    if (state.players[playerId].accountBalance < price) startAuction(state, currentTile, null);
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
    player.jailRounds = 0;
  } else if (typeof card.moveToTile === 'number') {
    player.currentTile = card.moveToTile;
  } else if (card.moveToNearest) {
    const destinations = card.moveToNearest === 'railroad' ? railRoadTiles : utilityTiles;
    player.currentTile = destinations.find(tileId => tileId > startTile) ?? destinations[0];
  } else if (typeof card.moveBy === 'number') {
    player.currentTile = ((player.currentTile + card.moveBy) % 40 + 40) % 40;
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
        if (player.accountBalance < (tile.price ?? 0)) startAuction(state, currentTile, null);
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
      state.boardState.drawnCards.push({
        id: state.boardState.nextCardId,
        playerId,
        deck: tile.tileType,
        message: card.message,
      });
      state.boardState.nextCardId += 1;
      const tileBeforeCard = player.currentTile;
      applyCard(state, playerId, card, deckName, () => {
        if (!state.players[playerId]) return;
        if (player.currentTile !== tileBeforeCard && !player.isJail) {
          resolveTile(state, playerId, diceResult, drawCard, {
            railroadRentMultiplier: card.railroadRentMultiplier,
            utilityRentMultiplier: card.utilityRentMultiplier,
          });
        } else if (player.isJail) {
          nextTurn(state);
        } else {
          finishTurn(state, playerId);
        }
      });
      break;
    }
    default:
      finishTurn(state, playerId);
      break;
  }
};

// Resolve a roll made from jail. Doubles free the player; on the third attempt,
// a failed roll requires $50 bail. Escaping players move and resolve their tile.
export const handleJailRoll = (
  state: GameState,
  playerId: string,
  dice: DiceValue,
  drawCard?: CardDrawer,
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
      player.currentTile = currentTile + diceResult;
      player.isJail = false;
      player.jailRounds = 0;
      sendToLog(state, rolledDoubles
        ? `${playerLog(player)} rolled doubles and escaped jail!`
        : `${playerLog(player)} left jail after the third roll.`);
      resolveTile(state, playerId, diceResult, drawCard);
    };
    if (thirdAttempt && !rolledDoubles) {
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
