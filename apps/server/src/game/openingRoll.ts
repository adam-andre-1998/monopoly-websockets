import { trackMatch } from './stats';
import type { DiceValue, GameState } from '@monopoly/shared';
import { rollDice } from './dice';
import { playerLog, sendToLog } from './text';
import { nextTurn } from './turn';

export const beginOpeningRoll = (state: GameState): boolean => {
  const board = state.boardState;
  if (board.gameStarted || board.openingRoll || board.players.length === 0) return false;
  board.openingRoll = { round: 1, groups: [[...board.players]], rolls: {} };
  trackMatch(state);
  sendToLog(state, 'Everyone rolls to decide the turn order.');
  return true;
};

const total = ({ dice1, dice2 }: DiceValue): number => dice1 + dice2;

export const rollForTurnOrder = (
  state: GameState, playerId: string, round: number, roll: () => DiceValue = rollDice,
): boolean => {
  const board = state.boardState;
  const opening = board.openingRoll;
  const player = state.players[playerId];
  if (!player || !opening || opening.round !== round || opening.rolls[playerId]?.at(-1)?.round === round) return false;
  const rollingGroups = opening.groups.filter(group => round === 1 || group.length > 1);
  if (!rollingGroups.some(group => group.includes(playerId))) return false;

  const dice = roll();
  (opening.rolls[playerId] ??= []).push({ round, dice });
  sendToLog(state, `${playerLog(player)} rolled ${total(dice)} for turn order.`);
  if (rollingGroups.some(group => group.some(id => opening.rolls[id]?.at(-1)?.round !== round))) return true;

  // Put higher totals first within each group. A later roll can only reorder
  // players who were tied, even if their new total beats a different group.
  opening.groups = opening.groups.flatMap(group => {
    if (group.length < 2) return [group];
    const byTotal = new Map<number, string[]>();
    for (const id of group) {
      const result = opening.rolls[id]?.at(-1);
      if (!result) continue; // All members of this group have rolled above.
      const score = total(result.dice);
      const tied = byTotal.get(score) ?? [];
      tied.push(id);
      byTotal.set(score, tied);
    }
    return [...byTotal.entries()].sort(([a], [b]) => b - a).map(([, tied]) => tied);
  });

  if (opening.groups.some(group => group.length > 1)) {
    opening.round += 1;
    sendToLog(state, 'Tied players roll again to break the tie.');
  } else {
    board.players = opening.groups.flat();
    board.openingRollResult = { order: [...board.players], rolls: opening.rolls };
    delete board.openingRoll;
    board.gameStarted = true;
    board.currentPlayer.id = '';
    nextTurn(state);
    sendToLog(state, `Turn order: ${board.players.map(id => playerLog(state.players[id])).join(' → ')}.`);
    sendToLog(state, 'The game has started. Good luck!');
  }
  return true;
};
