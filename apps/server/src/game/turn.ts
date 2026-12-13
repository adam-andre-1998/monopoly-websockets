import type { GameState } from '@monopoly/shared';
import { playerLog, sendToLog } from './text';

// Declare a winner once only one player is left standing and at least one other
// has already gone bankrupt (so a solo game in progress is never "won").
export const checkWinner = (state: GameState): void => {
  if (state.boardState.winner) return;
  if (!state.boardState.gameStarted) return;
  const remaining = Object.keys(state.players);
  const someoneEliminated = Object.keys(state.boardState.finishedPlayers).length > 0;
  if (remaining.length === 1 && someoneEliminated) {
    const [id] = remaining;
    state.boardState.winner = { name: state.players[id].name, color: state.players[id].color, place: 1 };
    sendToLog(state, `<span class="bankrupt-message">${playerLog(state.players[id])} wins the game!</span>`);
  }
};

// Advance the turn to the next player (wrapping around).
export const nextTurn = (state: GameState): void => {
  const numberOfPlayers = state.boardState.players.length;
  const currentPlayerIndex = state.boardState.players.indexOf(state.boardState.currentPlayer.id);
  if (currentPlayerIndex + 1 < numberOfPlayers) {
    state.boardState.currentPlayer.id = state.boardState.players[currentPlayerIndex + 1];
  } else {
    const firstPlayer = state.boardState.players[0];
    state.boardState.currentPlayer.id = firstPlayer;
  }
  // A fresh turn always starts before the player has rolled.
  state.boardState.currentPlayer.hasMoved = false;
  state.boardState.currentPlayer.doublesCount = 0;
  delete state.boardState.slowRoll;
  state.turnInfo = {};
};

// Keep the current player's turn after a double; otherwise advance normally.
export const finishTurn = (state: GameState, playerId: string): void => {
  const player = state.players[playerId];
  if (!player) return;
  if (state.boardState.currentPlayer.id === playerId
    && state.boardState.currentPlayer.doublesCount > 0
    && player
    && !player.isJail) {
    state.boardState.currentPlayer.hasMoved = false;
    state.turnInfo = {};
    return;
  }
  nextTurn(state);
};
