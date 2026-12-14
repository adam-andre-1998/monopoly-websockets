import { stats, wonAuction } from './stats';
import { tileState, colorGroups, hasBuildingsInPropertyGroup, mortgageAmount, unmortgageAmount, type GameState } from '@monopoly/shared';
import { playerLog, propertyLog, sendToLog } from './text';

// True when `ownerId` owns every tile in a colour group (a monopoly).
export const ownsFullGroup = (state: GameState, ownerId: string, color: string): boolean => {
  const group = colorGroups[color];
  if (!group) return false;
  return group.every((tileIndex) => state.boardState.ownedProps[tileIndex]?.id === ownerId);
};

// Rent owed for landing on an owned street: nothing if mortgaged, the house-tier
// rent when built up, double the base rent for an unbuilt monopoly, else base.
export const streetRent = (state: GameState, tileIndex: number): number => {
  const owned = state.boardState.ownedProps[tileIndex];
  const tile = tileState[tileIndex];
  if (!owned || owned.mortgaged) return 0;
  const base = tile.rent ?? 0;
  if (owned.houses > 0 && tile.rentTiers) return tile.rentTiers[owned.houses - 1];
  if (ownsFullGroup(state, owned.id, tile.color ?? '')) return base * 2;
  return base;
};

export const getBuildingPlan = (
  state: GameState, playerId: string, tileID: number,
): { kind: 'house' | 'hotel'; price: number } | undefined => {
  const owned = state.boardState.ownedProps[tileID];
  const tile = tileState[tileID];
  const player = state.players[playerId];
  if (!player || !owned || owned.id !== playerId) return;
  if (!player.completedFirstLap) return;
  if (tile.tileType !== 'normal' || !tile.houseCost || !tile.rentTiers) return;
  if (!ownsFullGroup(state, playerId, tile.color ?? '')) return;
  if (owned.houses >= 5) return;
  const buildingHotel = owned.houses === 4;
  if (buildingHotel ? state.boardState.hotelsAvailable < 1 : state.boardState.housesAvailable < 1) return;
  const group = colorGroups[tile.color ?? ''] ?? [];
  // Can't build while any tile in the group is mortgaged.
  if (group.some((t) => state.boardState.ownedProps[t]?.mortgaged)) return;
  // Even building: only add to a tile currently at the group's minimum.
  const minHouses = Math.min(...group.map((t) => state.boardState.ownedProps[t]?.houses ?? 0));
  if (owned.houses !== minHouses) return;
  return { kind: buildingHotel ? 'hotel' : 'house', price: tile.houseCost };
};

// Add one building, paying the list price or a winning auction bid.
export const buildHouse = (state: GameState, playerId: string, tileID: number, auctionPrice?: number): void => {
  const plan = getBuildingPlan(state, playerId, tileID);
  if (!plan) return;
  const owned = state.boardState.ownedProps[tileID];
  const tile = tileState[tileID];
  const player = state.players[playerId];
  const price = auctionPrice ?? plan.price;
  if (player.accountBalance < price) {
    sendToLog(state, `${playerLog(player)} can't afford to build on ${propertyLog(tile)}.`);
    return;
  }
  player.accountBalance -= price;
  stats(state, playerId)[plan.kind === 'house' ? 'houses' : 'hotels']++;
  if (auctionPrice !== undefined) wonAuction(state, playerId, price, plan.price);
  if (plan.kind === 'hotel') {
    owned.houses = 5;
    state.boardState.hotelsAvailable -= 1;
    state.boardState.housesAvailable += 4;
  } else {
    owned.houses += 1;
    state.boardState.housesAvailable -= 1;
  }
  if (auctionPrice !== undefined) {
    sendToLog(state, `${playerLog(player)} won the last ${plan.kind} for $${price} and built it on ${propertyLog(tile)}.`);
    return;
  }
  const label = owned.houses === 5 ? 'a hotel' : `house #${owned.houses}`;
  sendToLog(state, `${playerLog(player)} built ${label} on ${propertyLog(tile)}.`);
};

// Sell one house back to the bank for half its build cost, keeping the group even.
export const sellHouse = (state: GameState, playerId: string, tileID: number): void => {
  const owned = state.boardState.ownedProps[tileID];
  const tile = tileState[tileID];
  const player = state.players[playerId];
  if (!player || !owned || owned.id !== playerId) return;
  if (!tile.houseCost || owned.houses <= 0) return;
  const group = colorGroups[tile.color ?? ''] ?? [];
  // Even selling: only remove from a tile currently at the group's maximum.
  const maxHouses = Math.max(...group.map((t) => {
    const deed = state.boardState.ownedProps[t];
    return deed?.id === playerId ? deed.houses : 0;
  }));
  if (owned.houses !== maxHouses) return;
  const sellingHotel = owned.houses === 5;
  if (sellingHotel && state.boardState.housesAvailable < 4) return;
  owned.houses -= 1;
  if (owned.houses === 4) {
    state.boardState.hotelsAvailable += 1;
    state.boardState.housesAvailable -= 4;
  } else {
    state.boardState.housesAvailable += 1;
  }
  const refund = Math.floor(tile.houseCost / 2);
  player.accountBalance += refund;
  sendToLog(state, `${playerLog(player)} sold ${sellingHotel ? 'a hotel' : 'a house'} on ${propertyLog(tile)} for $${refund}.`);
};

// Liquidate all buildings in a color group at once when individual hotel
// downgrades would require houses the bank does not have.
export const sellGroupBuildings = (state: GameState, playerId: string, tileID: number): void => {
  if (state.boardState.pendingDebt?.debtorId !== playerId) return;
  if (state.boardState.ownedProps[tileID]?.id !== playerId) return;
  const player = state.players[playerId];
  const tile = tileState[tileID];
  if (!player || !tile) return;
  const group = colorGroups[tile.color ?? ''] ?? [];
  let proceeds = 0;
  for (const id of group) {
    const deed = state.boardState.ownedProps[id];
    if (deed?.id !== playerId || !deed.houses) continue;
    proceeds += Math.floor((tileState[id].houseCost ?? 0) / 2) * deed.houses;
    if (deed.houses === 5) state.boardState.hotelsAvailable += 1;
    else state.boardState.housesAvailable += deed.houses;
    deed.houses = 0;
  }
  if (proceeds === 0) return;
  player.accountBalance += proceeds;
  sendToLog(state, `${playerLog(player)} sold all buildings in the group for $${proceeds}.`);
};

// Mortgage a property for half its price. Only allowed with no houses on it.
export const mortgageProperty = (state: GameState, playerId: string, tileID: number): void => {
  const owned = state.boardState.ownedProps[tileID];
  const tile = tileState[tileID];
  const player = state.players[playerId];
  if (!player || !owned || owned.id !== playerId) return;
  if (owned.mortgaged || hasBuildingsInPropertyGroup(state.boardState.ownedProps, tileID)) return;
  const value = mortgageAmount(tile.price ?? 0);
  if (value <= 0) return;
  owned.mortgaged = true;
  stats(state, playerId).mortgages++;
  player.accountBalance += value;
  sendToLog(state, `${playerLog(player)} mortgaged ${propertyLog(tile)} for $${value}.`);
};

// The owner can lift a mortgage on their turn for 60% of the printed price.
export const unmortgageProperty = (state: GameState, playerId: string, tileID: number): void => {
  const owned = state.boardState.ownedProps[tileID];
  const tile = tileState[tileID];
  const player = state.players[playerId];
  if (!player || !owned || owned.id !== playerId) return;
  if (!player.completedFirstLap || state.boardState.currentPlayer.id !== playerId) return;
  if (!owned.mortgaged) return;
  const cost = unmortgageAmount(tile.price ?? 0);
  if (player.accountBalance < cost) {
    sendToLog(state, `${playerLog(player)} can't afford to lift the mortgage on ${propertyLog(tile)}.`);
    return;
  }
  owned.mortgaged = false;
  player.accountBalance -= cost;
  sendToLog(state, `${playerLog(player)} lifted the mortgage on ${propertyLog(tile)} for $${cost}.`);
};
