import { canTakeBoardTurn } from '@monopoly/shared';
import {
  buildHouse,
  sellHouse,
  mortgageProperty,
  unmortgageProperty,
} from '../game';
import { sellGroupBuildings } from '../game/property';
import { startBuildingAuction } from '../game/auction';
import { continueDebtResolution } from '../game/debt';
import { getActionRoom } from '../rooms';
import type { AppServer, AppSocket } from './types';
import { broadcastUpdate } from './update';
import { publishResolution } from './auction';

export function registerBuildingHandlers(io: AppServer, socket: AppSocket): void {
  const liquidate = (tileId: number, action: typeof sellHouse, forDebt = false): void => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId || !Number.isInteger(tileId)) return;
    const { state } = room;
    if (state.boardState.winner) return;
    const mayLiquidate = forDebt
      ? state.boardState.pendingDebt?.debtorId === playerId
      : canTakeBoardTurn(state.boardState, playerId);
    if (!mayLiquidate) return;
    action(state, playerId, tileId);
    continueDebtResolution(state);
    publishResolution(io, room);
  };

  // Build a house/hotel on a monopolised property (owner only).
  socket.on('build house', (tileID) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    if (!canTakeBoardTurn(state.boardState, playerId) || !Number.isInteger(tileID)) return;
    if (!startBuildingAuction(state, playerId, tileID)) buildHouse(state, playerId, tileID);
    publishResolution(io, room);
  });

  // Sell a house/hotel back to the bank (owner only).
  socket.on('sell house', tileID => liquidate(tileID, sellHouse));

  // Mortgage a property for half its price (owner only).
  socket.on('mortgage property', tileID => liquidate(tileID, mortgageProperty));

  socket.on('raise debt cash', (tileID, action) => {
    if (action === 'sell') liquidate(tileID, sellHouse, true);
    else if (action === 'sell group') liquidate(tileID, sellGroupBuildings, true);
    else if (action === 'mortgage') liquidate(tileID, mortgageProperty, true);
  });

  // Lift a mortgage (owner only).
  socket.on('unmortgage property', (tileID) => {
    const playerId = socket.data.playerId;
    const room = getActionRoom(socket.data);
    if (!room || !playerId) return;
    const { state } = room;
    if (!canTakeBoardTurn(state.boardState, playerId) || !Number.isInteger(tileID)) return;
    unmortgageProperty(state, playerId, tileID);
    broadcastUpdate(io, room);
  });
}
