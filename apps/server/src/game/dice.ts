import type { GameState, DiceValue, Die } from '@monopoly/shared';
import { playerLog, sendToLog } from './text';

// Roll two dice server-side (the only source of truth for a roll).
export const rollDice = (): DiceValue => {
  const rollOne = (): Die => Math.floor(Math.random() * 6) + 1;
  return { dice1: rollOne(), dice2: rollOne() };
};

// Advance a player `steps` tiles forward. Passing GO pays $200; landing exactly
// on it with a roll pays $400.
export const movePlayer = (state: GameState, playerId: string, steps: number): void => {
  const player = state.players[playerId];
  if (!player) return;
  const from = player.currentTile;
  if (from + steps < 40) {
    player.currentTile = from + steps;
  } else {
    player.currentTile = from + steps - 40;
    player.completedFirstLap = true;
    const landedOnGo = from + steps === 40;
    const salary = landedOnGo ? 400 : 200;
    player.accountBalance += salary;
    sendToLog(state, landedOnGo
      ? `${playerLog(player)} landed on GO and received $400.`
      : `${playerLog(player)} passed GO and received $200.`);
  }
};
