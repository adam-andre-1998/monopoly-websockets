import { stats, trackCash } from './stats';
import type { GameState, DiceValue, Die } from '@monopoly/shared';
import { playerLog, sendToLog } from './text';

export const rollDie = (): Die => Math.floor(Math.random() * 6) + 1;

// Roll two dice server-side (the only source of truth for a roll).
export const rollDice = (): DiceValue => ({ dice1: rollDie(), dice2: rollDie() });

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
    if (landedOnGo) stats(state, playerId).landedGo++;
    trackCash(state, playerId);
    sendToLog(state, landedOnGo
      ? `${playerLog(player)} landed on GO and received $400.`
      : `${playerLog(player)} passed GO and received $200.`);
  }
};
