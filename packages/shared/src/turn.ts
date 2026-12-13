import type { BoardState } from './types';

export const canTakeBoardTurn = (board: BoardState, playerId: string | false): boolean =>
  board.gameStarted && board.currentPlayer.id === playerId
  && !board.winner && !board.auction && !board.pendingDebt && !board.bankruptcyOffer;
