import {
  tileState,
  chestCards,
  chanceCards,
  type GameCard,
  type GameState,
  type DiceValue,
} from '@monopoly/shared';
import { playerLog, propertyLog, sendToLog } from './text';
import { finishTurn, nextTurn } from './turn';
import { streetRent } from './property';

const railRoadTiles = [5, 15, 25, 35];

// Decide what happens when a player lands on a property tile: offer to buy an
// unowned tile, run `payRent` on someone else's tile, or just pass the turn on
// when the player already owns it.
export const checkOwned = (
  state: GameState,
  playerId: string,
  currentTile: number,
  payRent: () => void,
): void => {
  if (!Object.prototype.hasOwnProperty.call(state.boardState.ownedProps, currentTile)) {
    state.turnInfo.canBuyProp = true;
  } else if (state.boardState.ownedProps[currentTile].id !== playerId) {
    payRent();
    finishTurn(state, playerId);
  } else {
    finishTurn(state, playerId);
  }
};

// Apply the effects of a drawn Chance / Community Chest card to a player, then
// log the card's message. Turn advancement is handled by the caller.
export const applyCard = (state: GameState, playerId: string, card: GameCard): void => {
  const player = state.players[playerId];
  if (!player) return;

  if (card.reward) player.accountBalance += card.reward;
  if (card.penalty) {
    player.accountBalance -= card.penalty;
    state.boardState.freeParkingPot += card.penalty;
  }

  if (typeof card.collectFromEachPlayer === 'number') {
    const amount = card.collectFromEachPlayer;
    Object.keys(state.players).forEach((otherId) => {
      if (otherId === playerId) return;
      state.players[otherId].accountBalance -= amount;
      player.accountBalance += amount;
    });
  }

  if (typeof card.payEachPlayer === 'number') {
    const amount = card.payEachPlayer;
    Object.keys(state.players).forEach((otherId) => {
      if (otherId === playerId) return;
      state.players[otherId].accountBalance += amount;
      player.accountBalance -= amount;
    });
  }

  if (card.getOutOfJailFree) {
    player.getOutOfJailCards += 1;
  }

  if (card.goToJail) {
    player.currentTile = 10;
    player.isJail = true;
    player.jailRounds = 0;
  } else if (typeof card.moveToTile === 'number') {
    // Money for advance cards is handled explicitly via `reward`, so no
    // automatic "pass GO" bonus is added here.
    player.currentTile = card.moveToTile;
  } else if (typeof card.moveBy === 'number') {
    player.currentTile = ((player.currentTile + card.moveBy) % 40 + 40) % 40;
  }

  sendToLog(state, `${playerLog(player)} ${card.message}`);
};

// Resolve whatever tile a player has just landed on: pay rent, draw a card, go to
// jail, pay tax, or offer to buy an unowned property. Advances the turn itself for
// every outcome except an unowned buyable tile (which waits for buy / end turn).
export const resolveTile = (state: GameState, playerId: string, _diceResult: number): void => {
  const player = state.players[playerId];
  if (!player) return;
  const { currentTile } = player;
  const tile = tileState[currentTile];
  const rent = tile.rent ?? 0;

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
        player.accountBalance -= rentDue;
        state.players[currentTileOwner].accountBalance += rentDue;
        sendToLog(state, `${playerLog(player)} paid $${rentDue} rent to ${playerLog(state.players[currentTileOwner])}.`);
      });
      break;
    case 'expense':
      player.accountBalance -= rent;
      state.boardState.freeParkingPot += rent;
      sendToLog(state, `${playerLog(player)} paid $${rent} in taxes.`);
      finishTurn(state, playerId);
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
        const priceToPay = 25 * 2 ** (ownedRailroads - 1);
        player.accountBalance -= priceToPay;
        state.players[ownerId].accountBalance += priceToPay;
        if (ownedRailroads > 1) {
          sendToLog(state, `${playerLog(player)} paid $${priceToPay} rent for ${ownedRailroads} railroads to ${playerLog(state.players[ownerId])}.`);
        } else {
          sendToLog(state, `${playerLog(player)} paid $${priceToPay} rent to ${playerLog(state.players[ownerId])}.`);
        }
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
      const owned = state.boardState.ownedProps[currentTile];
      if (!owned) {
        state.turnInfo.canBuyProp = true;
      } else if (owned.id === playerId) {
        finishTurn(state, playerId);
      } else if (owned.mortgaged) {
        sendToLog(state, `${playerLog(player)} landed on ${propertyLog(tile)} (mortgaged) — no rent due.`);
        finishTurn(state, playerId);
      } else {
        state.turnInfo.utilityRentPending = true;
        sendToLog(state, `${playerLog(player)} landed on ${propertyLog(tile)}. Roll again to determine rent.`);
      }
      break;
    }
    case 'chance':
    case 'chest': {
      const deck = tile.tileType === 'chance' ? chanceCards : chestCards;
      const card = deck[Math.floor(Math.random() * deck.length)];
      state.boardState.drawnCards.push({
        id: state.boardState.nextCardId,
        deck: tile.tileType,
        message: card.message,
      });
      state.boardState.nextCardId += 1;
      const tileBeforeCard = player.currentTile;
      applyCard(state, playerId, card);
      // Movement cards trigger the same effect as a normal roll landing on the
      // destination: rent, taxes, purchase offers, or another card draw.
      if (player.currentTile !== tileBeforeCard && !player.isJail) {
        resolveTile(state, playerId, diceResult);
      } else if (player.isJail) {
        nextTurn(state);
      } else {
        finishTurn(state, playerId);
      }
      break;
    }
    default:
      finishTurn(state, playerId);
      break;
  }
};

// Resolve a roll made from jail. Doubles free the player; on the third attempt,
// a failed roll requires $50 bail. Escaping players move and resolve their tile.
export const handleJailRoll = (state: GameState, playerId: string, dice: DiceValue): void => {
  const player = state.players[playerId];
  if (!player) return;
  const { jailRounds, currentTile } = player;
  const diceResult = dice.dice1 + dice.dice2;
  state.boardState.diceValue = dice;

  const rolledDoubles = dice.dice1 === dice.dice2;
  const thirdAttempt = jailRounds >= 2;

  if (rolledDoubles || thirdAttempt) {
    if (thirdAttempt && !rolledDoubles) {
      player.accountBalance -= 50;
      sendToLog(state, `${playerLog(player)} paid $50 bail after failing to roll doubles on the third attempt.`);
    }
    state.boardState.currentPlayer.hasMoved = true;
    player.currentTile = currentTile + diceResult;
    player.isJail = false;
    player.jailRounds = 0;
    sendToLog(state, rolledDoubles
      ? `${playerLog(player)} rolled doubles and escaped jail!`
      : `${playerLog(player)} left jail after the third roll.`);
    resolveTile(state, playerId, diceResult);
  } else {
    player.jailRounds += 1;
    sendToLog(state, `${playerLog(player)} has to stay in jail.`);
    nextTurn(state);
  }
};
