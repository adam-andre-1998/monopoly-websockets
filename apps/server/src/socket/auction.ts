import { tileState } from '@monopoly/shared';
import {
  finalizeAuction,
  startAuction,
  sendToLog,
  playerLog,
  propertyLog,
} from '../game';
import type { Room } from '../rooms';
import { getActionRoom, isRoomPaused, returnJailFreeCardToDeck } from '../rooms';
import {
  chooseBankruptcyDeed, continueDebtResolution, declineBankruptcyDeeds, takeReturnedCards, turnIsBlocked,
} from '../game/debt';
import { scheduleCardDismissal } from './cards';
import type { AppServer, AppSocket } from './types';

// Finalise the current auction, clear its countdown, and broadcast the result.
export const endAuction = (io: AppServer, room: Room): void => {
  if (room.auctionTimer) {
    clearInterval(room.auctionTimer);
    room.auctionTimer = undefined;
  }
  finalizeAuction(room.state);
  continueDebtResolution(room.state);
  publishResolution(io, room);
};

// Start an auction for `tileID` and run a one-second countdown that broadcasts
// each tick and finalises the sale when it reaches zero.
export const beginAuction = (io: AppServer, room: Room, tileID: number, initiatorId: string): void => {
  startAuction(room.state, tileID, initiatorId);
  publishResolution(io, room);
};

export const publishResolution = (io: AppServer, room: Room): void => {
  for (const deck of takeReturnedCards(room.state)) returnJailFreeCardToDeck(room, deck);
  startAuctionTimer(io, room);
  io.to(room.id).emit('update', room.state);
  scheduleCardDismissal(io, room);
};

const startAuctionTimer = (io: AppServer, room: Room): void => {
  if (!room.state.boardState.auction || room.auctionTimer || isRoomPaused(room)) return;
  room.auctionTimer = setInterval(() => {
    const { auction } = room.state.boardState;
    if (!auction) {
      if (room.auctionTimer) clearInterval(room.auctionTimer);
      room.auctionTimer = undefined;
      return;
    }
    auction.timer -= 1;
    if (auction.timer <= 0) {
      endAuction(io, room);
      return;
    }
    io.to(room.id).emit('update', room.state);
  }, 1000);
};

export function registerAuctionHandlers(io: AppServer, socket: AppSocket): void {
  socket.on('bankruptcy deed', (tileId, choice) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId || room.state.boardState.bankruptcyOffer?.creditorId !== playerId) return;
    chooseBankruptcyDeed(room.state, playerId, tileId, choice);
    publishResolution(io, room);
  });

  socket.on('decline bankruptcy deeds', () => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId || room.state.boardState.bankruptcyOffer?.creditorId !== playerId) return;
    declineBankruptcyDeeds(room.state, playerId);
    publishResolution(io, room);
  });

  // The current player declined to buy the tile they landed on — auction it.
  socket.on('decline property', () => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    const player = state.players[playerId];
    if (!player) return;
    if (state.boardState.currentPlayer.id !== playerId) return;
    if (!player.completedFirstLap || !state.turnInfo.canBuyProp) return;
    if (state.boardState.winner || turnIsBlocked(state)) return;
    beginAuction(io, room, player.currentTile, playerId);
  });

  // Place a bid in the running auction (any player who can afford it, regardless
  // of whose turn it is).
  socket.on('place bid', (amount) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    const { auction } = state.boardState;
    const player = state.players[playerId];
    if (!auction || !player) return;
    if (!auction.active.includes(playerId)) return;
    if (!Number.isFinite(amount)) return;
    // Normalise to a whole number first, then validate — otherwise a fractional
    // bid like `highestBid + 0.5` passes the check but floors back down to a
    // non-increasing bid once stored.
    const bid = Math.floor(amount);
    const minimumBid = auction.highestBid > 0
      ? auction.highestBid + 10
      : Math.ceil(auction.price / 2);
    if (bid < minimumBid) return;
    if (bid > player.accountBalance) return;
    auction.highestBid = bid;
    auction.highestBidder = playerId;
    auction.highestBidderName = player.name;
    // A fresh bid re-opens the floor: everyone who had declined can react again.
    auction.passed = [];
    // Keep the auction open a little longer after a fresh bid.
    if (auction.timer < 15) auction.timer = 15;
    sendToLog(state, `${playerLog(player)} bid $${auction.highestBid} for ${propertyLog(tileState[auction.tileID])}.`);
    if (auction.fromBankruptcy && auction.active.length === 1) {
      endAuction(io, room);
      return;
    }
    io.to(room.id).emit('update', state);
  });

  // Decline to bid (for now). The auction only ends when everyone except the
  // current top bidder has declined since the last bid — a new bid clears these,
  // so declining never locks you out of reacting to a later lowball bid.
  socket.on('pass bid', () => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    const { auction } = state.boardState;
    const player = state.players[playerId];
    if (!auction || !player) return;
    if (!auction.active.includes(playerId)) return;
    // The current top bidder can't decline their own leading bid.
    if (auction.highestBidder === playerId) return;
    if (!auction.passed.includes(playerId)) auction.passed.push(playerId);
    sendToLog(state, `${playerLog(player)} declined to bid on ${propertyLog(tileState[auction.tileID])}.`);
    // Everyone who could still act (everyone but the top bidder) has declined.
    const stillToAct = auction.active.filter(
      (id) => id !== auction.highestBidder && !auction.passed.includes(id),
    );
    if (stillToAct.length === 0) {
      endAuction(io, room);
      return;
    }
    io.to(room.id).emit('update', state);
  });
}
