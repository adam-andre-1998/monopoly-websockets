import { randomUUID } from 'node:crypto';
import { tileState, type TradeOffer, type TradeOfferRequest } from '@monopoly/shared';
import { playerLog, sendToLog } from '../game';
import { getRoom } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { turnIsBlocked } from '../game/debt';

const validCash = (amount: number): boolean => Number.isSafeInteger(amount) && amount >= 0;

export function registerTradingHandlers(io: AppServer, socket: AppSocket): void {
  socket.on('create trade offer', (request: TradeOfferRequest) => {
    const room = getRoom(socket.data.roomId);
    if (!room || !request || typeof request !== 'object') return;
    const { state } = room;
    if (state.boardState.winner || turnIsBlocked(state)) return;
    const proposer = state.players[socket.id];
    const target = state.players[request.targetPlayerId];
    if (!proposer || !target || request.targetPlayerId === socket.id) return;
    if (!state.boardState.gameStarted || state.boardState.currentPlayer.id !== socket.id) return;
    if (!Array.isArray(request.offeredPropertyIds) || !Array.isArray(request.requestedPropertyIds)) return;
    if (!validCash(request.offeredCash) || !validCash(request.requestedCash)) return;
    if (request.offeredCash > proposer.accountBalance || request.requestedCash > target.accountBalance) return;
    if (request.offeredPropertyIds.length + request.requestedPropertyIds.length === 0
      && request.offeredCash === 0 && request.requestedCash === 0) return;

    const offeredIds = [...new Set(request.offeredPropertyIds)];
    const requestedIds = [...new Set(request.requestedPropertyIds)];
    if (offeredIds.length !== request.offeredPropertyIds.length
      || requestedIds.length !== request.requestedPropertyIds.length) return;
    if (offeredIds.some((tileId) => !Number.isInteger(tileId)
      || !tileState[tileId]
      || state.boardState.ownedProps[tileId]?.id !== socket.id)) return;
    if (requestedIds.some((tileId) => !Number.isInteger(tileId)
      || !tileState[tileId]
      || state.boardState.ownedProps[tileId]?.id !== request.targetPlayerId)) return;

    const offer: TradeOffer = {
      ...request,
      offeredPropertyIds: offeredIds,
      requestedPropertyIds: requestedIds,
      offerId: randomUUID(),
      fromPlayerId: socket.id,
      fromPlayerName: proposer.name,
      toPlayerId: request.targetPlayerId,
      toPlayerName: target.name,
    };
    room.pendingTrades.set(offer.offerId, offer);
    sendToLog(state, `${playerLog(proposer)} sent a trade offer to ${playerLog(target)}.`);
    io.to(offer.toPlayerId).emit('trade offer received', offer);
    io.to(room.id).emit('update', state);
  });

  socket.on('decline trade offer', (offerId) => {
    const room = getRoom(socket.data.roomId);
    const offer = room?.pendingTrades.get(offerId);
    if (!room || !offer || offer.toPlayerId !== socket.id) return;
    room.pendingTrades.delete(offerId);
    const responderName = room.state.players[socket.id]?.name ?? offer.toPlayerName;
    const responder = room.state.players[socket.id];
    sendToLog(room.state, `${responder ? playerLog(responder) : responderName} declined ${offer.fromPlayerName}'s trade offer.`);
    io.to(offer.fromPlayerId).emit('trade offer result', {
      offerId, accepted: false, responderName,
    });
    io.to(room.id).emit('update', room.state);
  });

  socket.on('accept trade offer', (offerId) => {
    const room = getRoom(socket.data.roomId);
    const offer = room?.pendingTrades.get(offerId);
    if (!room || !offer || offer.toPlayerId !== socket.id) return;
    const { state } = room;
    if (state.boardState.winner || turnIsBlocked(state)) return;
    const proposer = state.players[offer.fromPlayerId];
    const recipient = state.players[offer.toPlayerId];
    if (!proposer || !recipient) {
      room.pendingTrades.delete(offerId);
      return;
    }
    if (proposer.accountBalance < offer.offeredCash
      || recipient.accountBalance < offer.requestedCash
      || offer.offeredPropertyIds.some((tileId) => state.boardState.ownedProps[tileId]?.id !== offer.fromPlayerId)
      || offer.requestedPropertyIds.some((tileId) => state.boardState.ownedProps[tileId]?.id !== offer.toPlayerId)) {
      room.pendingTrades.delete(offerId);
      io.to(offer.fromPlayerId).emit('trade offer result', {
        offerId, accepted: false, responderName: recipient.name,
      });
      return;
    }

    proposer.accountBalance += offer.requestedCash - offer.offeredCash;
    recipient.accountBalance += offer.offeredCash - offer.requestedCash;
    offer.offeredPropertyIds.forEach((tileId) => {
      state.boardState.ownedProps[tileId].id = offer.toPlayerId;
      state.boardState.ownedProps[tileId].color = recipient.color;
    });
    offer.requestedPropertyIds.forEach((tileId) => {
      state.boardState.ownedProps[tileId].id = offer.fromPlayerId;
      state.boardState.ownedProps[tileId].color = proposer.color;
    });
    room.pendingTrades.delete(offerId);
    sendToLog(state, `${playerLog(recipient)} accepted ${playerLog(proposer)}'s trade offer.`);
    io.to(offer.fromPlayerId).emit('trade offer result', {
      offerId, accepted: true, responderName: recipient.name,
    });
    io.to(room.id).emit('update', state);
  });
}
