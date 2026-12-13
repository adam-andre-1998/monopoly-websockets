import { tileState, type GameState } from '@monopoly/shared';
import { playerLog, propertyLog, sendToLog } from './text';
import { finishTurn } from './turn';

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
    timer: 30,
  };
  sendToLog(state, `Auction started for ${propertyLog(tile)}.`);
  return true;
};

// Award the auctioned tile to the highest bidder (if any).
export const finalizeAuction = (state: GameState): void => {
  const auction = state.boardState.auction;
  if (!auction) return;
  if (auction.highestBidder && auction.highestBid > 0 && state.players[auction.highestBidder]) {
    const winner = state.players[auction.highestBidder];
    winner.accountBalance -= auction.highestBid;
    state.boardState.ownedProps[auction.tileID] = {
      id: auction.highestBidder,
      color: winner.color,
      houses: 0,
      mortgaged: false,
    };
    sendToLog(state, `${playerLog(winner)} won the auction for ${propertyLog(tileState[auction.tileID])} at $${auction.highestBid}.`);
  } else {
    sendToLog(state, `No bids for ${propertyLog(tileState[auction.tileID])}; it stays unowned.`);
  }
  state.boardState.auction = null;
  if (!auction.fromBankruptcy) finishTurn(state, state.boardState.currentPlayer.id);
};
