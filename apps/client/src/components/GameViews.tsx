import { useContext } from 'react';
import { tileState } from '@monopoly/shared';
import stateContext from '../internal';
import { formatMoney } from './dashboard/format';

export const canOpenDeed = (id: number): boolean => {
  const type = tileState[id]?.tileType;
  return type === 'normal' || type === 'railroad' || type === 'company';
};

export function GameOverview({ roomCode, activePlayerId }: { roomCode?: string; activePlayerId: string }) {
  const { state, playerId } = useContext(stateContext);
  const board = state.boardState;
  const active = state.players[activePlayerId];
  const me = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const turn = board.winner?.name ?? (active
    ? activePlayerId === playerId ? 'You' : active.name
    : board.openingRoll ? 'Rolling for order' : 'Waiting to start');

  return (
    <section className="game-overview" aria-label="Board summary">
      <div className="game-stat game-stat--turn">
        <span>{board.winner ? 'Winner' : 'Turn'}</span>
        <strong aria-live="polite">{turn}</strong>
      </div>
      {me && (
        <div className="game-stat">
          <span>Your cash</span>
          <strong>{formatMoney(me.accountBalance)}</strong>
        </div>
      )}
      <div className="game-stat">
        <span>Free Parking</span>
        <strong>{formatMoney(board.freeParkingPot)}</strong>
      </div>
      {roomCode && <div className="game-stat game-stat--room"><span>Room</span><strong>{roomCode}</strong></div>}
    </section>
  );
}
