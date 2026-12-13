import { tileState, type GameState } from '@monopoly/shared';
import { playerLog, propertyLog, sendToLog } from './text';
import { finishTurn } from './turn';

// Start an auction for the tile the current player declined to buy.
export const startAuction = (state: GameState, tileID: number, initiatorId: string): void => {
  const tile = tileState[tileID];
  state.turnInfo.canBuyProp = false;
  state.boardState.auction = {
    tileID,
    tileName: tile.streetName,
    initiatorId,
    price: tile.price ?? 0,
    highestBid: 0,
    highestBidder: null,
    highestBidderName: null,
    active: Object.keys(state.players).filter((playerId) => playerId !== initiatorId),
    passed: [],
    timer: 30,
  };
  sendToLog(state, `Auction started for ${propertyLog(tile)}.`);
};

// Award the auctioned tile to the highest bidder (if any) and pass the turn on.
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
  finishTurn(state, state.boardState.currentPlayer.id);
};
