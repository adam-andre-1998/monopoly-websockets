import { acquired, wonAuction } from './stats';
import { tileState, type GameState } from '@monopoly/shared';
import { playerLog, propertyLog, sendToLog } from './text';
import { finishTurn } from './turn';
import { buildHouse, getBuildingPlan } from './property';

export const startBuildingAuction = (state: GameState, requester: string, tileId: number): boolean => {
  const plan = getBuildingPlan(state, requester, tileId);
  if (!plan || state.players[requester].accountBalance < plan.price) return false;
  const stock = plan.kind === 'hotel' ? state.boardState.hotelsAvailable : state.boardState.housesAvailable;
  if (stock !== 1) return false;

  const eligibleTiles: Record<string, number[]> = { [requester]: [tileId] };
  const minimum = Math.ceil(plan.price / 2);
  const ownedTileIds = Object.keys(state.boardState.ownedProps).map(Number);
  for (const id of state.boardState.players) {
    if (id === requester || state.players[id].accountBalance < minimum) continue;
    const tiles = ownedTileIds.filter(candidate => getBuildingPlan(state, id, candidate)?.kind === plan.kind);
    if (tiles.length) eligibleTiles[id] = tiles;
  }
  const active = Object.keys(eligibleTiles);
  if (active.length < 2) return false;

  state.boardState.auction = {
    building: { kind: plan.kind, requestedBy: requester, eligibleTiles },
    tileID: tileId,
    tileName: tileState[tileId].streetName,
    initiatorId: null,
    price: plan.price,
    highestBid: 0,
    highestBidder: null,
    highestBidderName: null,
    active,
    passed: [],
    timer: 15,
  };
  sendToLog(state, `${playerLog(state.players[requester])} requested the last ${plan.kind} for ${propertyLog(tileState[tileId])}.`);
  return true;
};

// Start an auction, excluding the player who chose to send the deed to auction.
export const startAuction = (
  state: GameState, tileID: number, initiatorId: string | null, fromBankruptcy = false,
): boolean => {
  const tile = tileState[tileID];
  state.turnInfo.canBuyProp = false;
  const active = Object.keys(state.players).filter(id => id !== initiatorId && state.players[id].completedFirstLap);
  if (active.length === 0) {
    sendToLog(state, `No eligible bidders for ${propertyLog(tile)}; it stays unowned.`);
    if (!fromBankruptcy) finishTurn(state, state.boardState.currentPlayer.id);
    return false;
  }
  state.boardState.auction = {
    fromBankruptcy,
    tileID,
    tileName: tile.streetName,
    initiatorId,
    price: tile.price ?? 0,
    highestBid: 0,
    highestBidder: null,
    highestBidderName: null,
    active,
    passed: [],
    timer: 15,
  };
  sendToLog(state, `Auction started for ${propertyLog(tile)}.`);
  return true;
};

// Award the auctioned tile to the highest bidder (if any).
export const finalizeAuction = (state: GameState): void => {
  const auction = state.boardState.auction;
  if (!auction) return;
  const { building } = auction;
  if (building) {
    state.boardState.auction = null;
    if (auction.highestBidder && building.highestBidTile !== undefined) {
      buildHouse(state, auction.highestBidder, building.highestBidTile, auction.highestBid);
    } else {
      buildHouse(state, building.requestedBy, auction.tileID);
    }
    return;
  }
  if (auction.highestBidder && auction.highestBid > 0 && state.players[auction.highestBidder]) {
    const winner = state.players[auction.highestBidder];
    winner.accountBalance -= auction.highestBid;
    state.boardState.ownedProps[auction.tileID] = {
      id: auction.highestBidder,
      color: winner.color,
      houses: 0,
      mortgaged: false,
    };
    acquired(state, auction.highestBidder, [auction.tileID]);
    wonAuction(state, auction.highestBidder, auction.highestBid, auction.price);
    sendToLog(state, `${playerLog(winner)} won the auction for ${propertyLog(tileState[auction.tileID])} at $${auction.highestBid}.`);
  } else {
    sendToLog(state, `No bids for ${propertyLog(tileState[auction.tileID])}; it stays unowned.`);
  }
  state.boardState.auction = null;
  if (!auction.fromBankruptcy) finishTurn(state, state.boardState.currentPlayer.id);
};
