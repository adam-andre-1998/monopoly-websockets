import { useContext } from 'react';
import stateContext from '../../internal';
import { openLeaderboard } from '../../rankNavigation';
import GameDialog from '../GameDialog';

const ordinalSuffixes: Partial<Record<number, string>> = { 1: 'st', 2: 'nd', 3: 'rd' };

const ordinal = (place: number): string => {
  const lastTwo = place % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ordinalSuffixes[place % 10] ?? 'th';
  return `${place}${suffix}`;
};

export default function WinnerBanner() {
  const { state, socket } = useContext(stateContext);
  const { winner, finishedPlayers } = state.boardState;
  const standings = winner
    ? [winner, ...Object.values(finishedPlayers).reverse()
      .sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity))]
    : [];

  if (!state.loaded || !winner) return null;
  return (
    <GameDialog titleId="standings-title" className="opening-roll">
      <h2 id="standings-title">Final standings</h2>
      <ol className="opening-roll__results winner-standings">
        {standings.map((player, index) => (
          <li key={index}>
            <span>{ordinal(player.place ?? index + 1)}{index === 0 && ' · Winner'}</span>
            <strong>{player.name}</strong>
          </li>
        ))}
      </ol>
      <div className="standings-actions">
        <button type="button" className="game-button game-button--primary" onClick={openLeaderboard}>Leaderboard</button>
        <button type="button" className="game-button game-button--quiet" onClick={() => socket.emit('new lobby')}>
          Back to Lobby
        </button>
      </div>
      <p className="standings-note">Back to Lobby returns everyone to this room for a new game.</p>
    </GameDialog>
  );
}
