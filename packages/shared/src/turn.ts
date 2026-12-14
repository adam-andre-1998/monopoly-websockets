import type { BoardState } from './types';

export const hasPendingBoardDecision = (board: BoardState): boolean =>
  !!(board.motion || board.movementCardId || board.drawnCards.some(card => card.faceDown)
    || board.auction || board.pendingDebt || board.bankruptcyOffer);

export const canTakeBoardTurn = (board: BoardState, playerId: string | false): boolean =>
  board.gameStarted && board.currentPlayer.id === playerId
  && !board.winner && !hasPendingBoardDecision(board) && !board.slowRoll;
