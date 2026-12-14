import { useContext } from 'react';
import { canTakeBoardTurn } from '@monopoly/shared';
import stateContext from '../../internal';
import { formatMoney } from './format';

// The "Players" panel: the active roster (with balances, jail/card badges and a
// "Turn" marker) plus a "Bankrupt" list once players start dropping out.
// `activePlayerId` is held by Dashboard so the turn marker only moves once every
// token has finished walking, rather than the instant the server flips turns.
export default function PlayerList({
  activePlayerId,
  onLeaderboard,
  onTrade,
}: {
  activePlayerId: string;
  onLeaderboard: () => void;
  onTrade: (targetPlayerId: string) => void;
}) {
  const { state, playerId } = useContext(stateContext);
  const canStartTrade = canTakeBoardTurn(state.boardState, playerId);
  const myLapComplete = typeof playerId === 'string' && state.players[playerId]?.completedFirstLap;

  return (
    <section className="center__dashboard__block center__dashboard__block--players">
      <div className="roster-heading">
        <h3 className="center__dashboard__title">Players</h3>
        <button type="button" className="rank-link" onClick={onLeaderboard}>Leaderboard</button>
      </div>
      {canStartTrade && !myLapComplete && <p>Trading unlocks after your first lap.</p>}

      {state.loaded
        ? (
          <ul className="player-list">
            {state.boardState.players.map((player) => {
              const {
                name, color, accountBalance, isJail, jailRounds, getOutOfJailCards, completedFirstLap,
              } = state.players[player];
              const isCurrent = activePlayerId === player;
              const tradeEnabled = !!myLapComplete && completedFirstLap;
              const tradeLabel = tradeEnabled ? `Trade with ${name}`
                : !myLapComplete ? 'Complete your first lap to trade'
                  : `${name} must complete their first lap to trade`;
              return (
                <li
                  key={player}
                  className={`player-card${isCurrent ? ' player-card--active' : ''}`}
                  style={{ borderLeftColor: color }}
                >
                  <span className="player-card__disc" style={{ backgroundColor: color }}>
                    <span className="player-card__initial">{name.slice(0, 1).toUpperCase()}</span>
                  </span>
                  <div className="player-card__info">
                    <span className="player-card__name">
                      {name}
                      {isJail
                        ? (
                          <span className="player-card__jail-pill" title="Jail roll attempts">
                            {`${['1st', '2nd', '3rd'][Math.min(jailRounds, 2)]} Roll`}
                          </span>
                        )
                        : null}
                      {getOutOfJailCards > 0
                        ? (
                          <span
                            className="player-card__tag"
                            title={`Holds ${getOutOfJailCards} Get Out Of Jail Free card${getOutOfJailCards > 1 ? 's' : ''}`}
                          >
                            {getOutOfJailCards > 1 ? `🔑×${getOutOfJailCards}` : '🔑'}
                          </span>
                        )
                        : null}
                    </span>
                    <span className="player-card__balance-row">
                      <span className="player-card__balance">{formatMoney(accountBalance)}</span>
                      {!completedFirstLap && <span className="player-card__lap-pill">First lap</span>}
                    </span>
                  </div>
                  {isCurrent
                    ? (
                      <span className="player-card__turn" title="Now playing">
                        <span className="player-card__turn-dot" />
                        Turn
                      </span>
                    )
                    : null}
                  {canStartTrade && player !== playerId
                    ? (
                      <button
                        className="player-card__trade"
                        type="button"
                        disabled={!tradeEnabled}
                        title={tradeLabel}
                        aria-label={tradeLabel}
                        onClick={() => onTrade(player)}
                      >
                        <span>←</span>
                        <span>→</span>
                      </button>
                    )
                    : null}
                </li>
              );
            })}
          </ul>
        )
        : 'Loading...'}

      {state.loaded && Object.keys(state.boardState.finishedPlayers).length > 0
        ? (
          <>
            <h3 className="center__dashboard__title center__dashboard__title--sub">Bankrupt</h3>
            <ul className="player-list">
              {Object.keys(state.boardState.finishedPlayers).map((player) => {
                const { name, color, completedFirstLap } = state.boardState.finishedPlayers[player];
                return (
                  <li
                    key={player}
                    className="player-card player-card--out"
                    style={{ borderLeftColor: color }}
                  >
                    <span className="player-card__disc" style={{ backgroundColor: color }}>
                      <span className="player-card__initial">{name.slice(0, 1).toUpperCase()}</span>
                    </span>
                    <div className="player-card__info">
                      <span className="player-card__name">{name}</span>
                      <span className="player-card__balance-row">
                        <span className="player-card__balance">Bankrupt</span>
                        {completedFirstLap === false && <span className="player-card__lap-pill">First lap</span>}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )
        : null}
    </section>
  );
}
