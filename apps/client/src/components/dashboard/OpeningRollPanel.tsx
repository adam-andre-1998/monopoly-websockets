import { useContext } from 'react';
import type { DiceValue } from '@monopoly/shared';
import stateContext from '../../internal';
import GameDialog from '../GameDialog';

const formatRoll = ({ dice1, dice2 }: DiceValue) => `${dice1 + dice2} (${dice1} + ${dice2})`;

export default function OpeningRollPanel({ onClose }: { onClose: () => void }) {
  const { state, playerId, socketFunctions } = useContext(stateContext);
  const { openingRoll: opening, openingRollResult: result, finishedPlayers } = state.boardState;
  if (!opening && !result) return null;

  const round = opening?.round;
  const order = opening?.groups.flat() ?? result?.order ?? [];
  const rolls = opening?.rolls ?? result?.rolls ?? {};
  const needsRoll = (id: string) => !!opening && rolls[id]?.at(-1)?.round !== round
    && opening.groups.some(group => group.includes(id) && (round === 1 || group.length > 1));
  const canRoll = typeof playerId === 'string' && needsRoll(playerId);

  return (
    <GameDialog titleId="opening-roll-title" className="modal__card--offers opening-roll" onDismiss={opening ? undefined : onClose}>
      <h2 id="opening-roll-title">{!opening ? 'Turn order' : round === 1 ? 'Roll for turn order' : 'Tiebreaker'}</h2>
      <p>{!opening ? 'Opening rolls and any tiebreakers' : round === 1
        ? 'Highest roll goes first.'
        : 'Only players who are still tied roll again.'}</p>
      <ul className="opening-roll__results" aria-live="polite">
        {order.map((id, index) => {
          const history = rolls[id] ?? [];
          const dice = history.at(-1)?.dice;
          const name = state.players[id]?.name ?? finishedPlayers[id]?.name;
          return (
            <li key={id}>
              <strong>{!opening && `${index + 1}. `}{name}</strong>
              <span>
                {opening ? dice && formatRoll(dice) : history.map(roll => formatRoll(roll.dice)).join(' → ')}
                {needsRoll(id) && (dice ? ' · Waiting to reroll' : 'Waiting to roll')}
              </span>
            </li>
          );
        })}
      </ul>
      {opening && canRoll && (
        <button className="button__purchase--yes" type="button" onClick={() => socketFunctions.rollForOrder(opening.round)}>
          {round === 1 ? 'Roll Dice' : 'Roll Again'}
        </button>
      )}
      {!opening && (
        <button className="button__purchase--yes" type="button" onClick={onClose}>
          Close
        </button>
      )}
    </GameDialog>
  );
}
