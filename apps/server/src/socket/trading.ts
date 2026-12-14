import { stats, acquired } from '../game/stats';
import { randomUUID } from 'node:crypto';
import { hasBuildingsInPropertyGroup, tileState, type GameState, type TradeOffer, type TradeOfferRequest } from '@monopoly/shared';
import { playerLog, propertyLog, sendToLog } from '../game';
import { getActionRoom } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { broadcastUpdate } from './update';
import { turnIsBlocked } from '../game/debt';

const validCash = (amount: number): boolean => Number.isSafeInteger(amount) && amount >= 0;
const tradeItems = (cash: number, deeds: number[]): string => [
  ...(cash > 0 ? [`$${cash}`] : []),
  ...deeds.map(id => propertyLog(tileState[id])),
].join(', ');
const canTradeProperty = (state: GameState, playerId: string, tileId: number): boolean =>
  Number.isInteger(tileId) && !!tileState[tileId]
  && state.boardState.ownedProps[tileId]?.id === playerId
  && !hasBuildingsInPropertyGroup(state.boardState.ownedProps, tileId);

export function registerTradingHandlers(io: AppServer, socket: AppSocket): void {
  socket.on('create trade offer', (request: TradeOfferRequest) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId || !request || typeof request !== 'object') return;
    const { state } = room;
    if (state.boardState.winner || turnIsBlocked(state)) return;
    const proposer = state.players[playerId];
    const target = state.players[request.targetPlayerId];
    if (!proposer || !target || request.targetPlayerId === playerId) return;
    if (!proposer.completedFirstLap || !target.completedFirstLap) return;
    if (!state.boardState.gameStarted || state.boardState.currentPlayer.id !== playerId) return;
    if (!Array.isArray(request.offeredPropertyIds) || !Array.isArray(request.requestedPropertyIds)) return;
    if (!validCash(request.offeredCash) || !validCash(request.requestedCash)) return;
    if (request.offeredCash > proposer.accountBalance || request.requestedCash > target.accountBalance) return;
    if (request.offeredPropertyIds.length + request.requestedPropertyIds.length === 0
      && request.offeredCash === 0 && request.requestedCash === 0) return;

    const offeredIds = [...new Set(request.offeredPropertyIds)];
    const requestedIds = [...new Set(request.requestedPropertyIds)];
    if (offeredIds.length !== request.offeredPropertyIds.length
      || requestedIds.length !== request.requestedPropertyIds.length) return;
    if (!offeredIds.every(tileId => canTradeProperty(state, playerId, tileId))) return;
    if (!requestedIds.every(tileId => canTradeProperty(state, request.targetPlayerId, tileId))) return;

    const offer: TradeOffer = {
      ...request,
      offeredPropertyIds: offeredIds,
      requestedPropertyIds: requestedIds,
      offerId: randomUUID(),
      fromPlayerId: playerId,
      fromPlayerName: proposer.name,
      toPlayerId: request.targetPlayerId,
      toPlayerName: target.name,
    };
    room.pendingTrades.set(offer.offerId, offer);
    stats(state, playerId).proposals++;
    sendToLog(state, `${playerLog(proposer)} sent a trade offer to ${playerLog(target)}.`);
    io.sockets.sockets.get(room.connections.get(offer.toPlayerId) ?? '')?.emit('trade offer received', offer);
    broadcastUpdate(io, room);
  });

  socket.on('decline trade offer', (offerId) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    const offer = room?.pendingTrades.get(offerId);
    if (!room || !playerId || !offer || offer.toPlayerId !== playerId) return;
    room.pendingTrades.delete(offerId);
    stats(room.state, offer.fromPlayerId).declined++;
    const responderName = room.state.players[playerId]?.name ?? offer.toPlayerName;
    const responder = room.state.players[playerId];
    sendToLog(room.state, `${responder ? playerLog(responder) : responderName} declined ${offer.fromPlayerName}'s trade offer.`);
    io.sockets.sockets.get(room.connections.get(offer.fromPlayerId) ?? '')?.emit('trade offer result', {
      offerId, accepted: false, responderName,
    });
    broadcastUpdate(io, room);
  });

  socket.on('accept trade offer', (offerId) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    const offer = room?.pendingTrades.get(offerId);
    if (!room || !playerId || !offer || offer.toPlayerId !== playerId) return;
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
      || !recipient.completedFirstLap || !proposer.completedFirstLap
      || !offer.offeredPropertyIds.every(tileId => canTradeProperty(state, offer.fromPlayerId, tileId))
      || !offer.requestedPropertyIds.every(tileId => canTradeProperty(state, offer.toPlayerId, tileId))) {
      room.pendingTrades.delete(offerId);
      io.sockets.sockets.get(room.connections.get(offer.fromPlayerId) ?? '')?.emit('trade offer result', {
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
    stats(state, offer.fromPlayerId).accepted++;
    stats(state, offer.fromPlayerId).trades++;
    stats(state, offer.toPlayerId).trades++;
    acquired(state, offer.toPlayerId, offer.offeredPropertyIds, false);
    acquired(state, offer.fromPlayerId, offer.requestedPropertyIds, false);
    const offered = tradeItems(offer.offeredCash, offer.offeredPropertyIds);
    const requested = tradeItems(offer.requestedCash, offer.requestedPropertyIds);
    if (offered && requested) {
      sendToLog(state, `${playerLog(proposer)} traded ${offered} to ${playerLog(recipient)} for ${requested}.`);
    } else if (offered) {
      sendToLog(state, `${playerLog(proposer)} gave ${offered} to ${playerLog(recipient)} in a trade.`);
    } else {
      sendToLog(state, `${playerLog(recipient)} gave ${requested} to ${playerLog(proposer)} in a trade.`);
    }
    io.sockets.sockets.get(room.connections.get(offer.fromPlayerId) ?? '')?.emit('trade offer result', {
      offerId, accepted: true, responderName: recipient.name,
    });
    broadcastUpdate(io, room);
  });
}
