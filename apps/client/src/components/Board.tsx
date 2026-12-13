import { useContext, useMemo, useState } from 'react';
import { LayoutGroup } from 'framer-motion';
import './style/Board.css';
import stateContext from '../internal';
import displayPositionsContext from '../displayPositionsContext';
import useSteppedPositions from '../useSteppedPositions';
import Tile from './Tile';
import initialState from './BoardInitState';
import Dice from './Dice';
import Log from './Log';
import Dashboard from './Dashboard';
import JailPanel from './dashboard/JailPanel';
import DeedDialog from './DeedDialog';
import { canOpenDeed, GameOverview } from './GameViews';

const views = [
  ['board', 'Board'],
  ['players', 'Players'],
  ['activity', 'Activity'],
] as const;
type GameView = typeof views[number][0];

const tilePosition = (index: number): string => {
  if (index === 0) return 'tile__start';
  if (index <= 10) return 'tile__horizontal--bottom';
  if (index <= 19) return 'tile__vertical--left';
  if (index <= 30) return 'tile__horizontal--top';
  return 'tile__vertical--right';
};

export default function Board({ roomCode }: { roomCode?: string }) {
  const { state, socketFunctions, playerId } = useContext(stateContext);
  const [view, setView] = useState<GameView>('board');
  const [deedId, setDeedId] = useState<number>();
  const board = state.boardState;
  const myPlayer = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const canStart = state.loaded && !!myPlayer && !board.gameStarted && !board.openingRoll;
  const isMyTurn = !!myPlayer && board.gameStarted && !board.winner && board.currentPlayer.id === playerId;
  const showDeed = deedId !== undefined && !board.auction && !board.pendingDebt && !board.bankruptcyOffer && !board.winner;

  const actualPositions = useMemo(() => Object.fromEntries(
    Object.entries(state.players).map(([id, player]) => [id, player.currentTile]),
  ), [state.players]);
  const displayPositions = useSteppedPositions(actualPositions);

  const goToView = (nextView: GameView) => {
    setView(nextView);
    window.scrollTo(0, 0);
  };

  return (
    <displayPositionsContext.Provider value={displayPositions}>
      <div className="game-table" data-view={view}>
        <header className="game-header">
          <div className="game-header__brand">
            <span className="game-header__mark" aria-hidden="true">M</span>
            <span>Monopoly</span>
          </div>
          {roomCode && <span className="game-header__room">Room <b>{roomCode}</b></span>}
        </header>
        <nav className="game-navigation" aria-label="Game views">
          {views.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => goToView(id)}>{label}</button>
          ))}
        </nav>
        <div className="game-layout">
          <div className="game-board">
            <section className="Board" aria-label="Monopoly board">
              <LayoutGroup>
                {initialState.map((tile, index) => (
                  <Tile key={index} id={index} initState={tile} position={tilePosition(index)}
                    onOpenDeed={canOpenDeed(index) ? () => setDeedId(index) : undefined} />
                ))}
              </LayoutGroup>
              <div className="game-board__inlay" aria-hidden="true" />
              {canStart && (
                <button className="button__start-game button__start-game--board-corner" type="button"
                  onClick={() => socketFunctions.startGame()}>Start game</button>
              )}
            </section>
          </div>
          <section className="center">
            {(canStart || isMyTurn) && (
              <div className="game-actions">
                {canStart && <button className="game-button game-button--primary dice__start" type="button"
                  onClick={() => socketFunctions.startGame()}>Start game</button>}
                {isMyTurn && (
                  <>
                    <Dice />
                    <div className="game-jail"><JailPanel /></div>
                  </>
                )}
              </div>
            )}
            <GameOverview />
            <Log />
            <Dashboard />
          </section>
        </div>
        {showDeed && <DeedDialog key={deedId} id={deedId} onClose={() => setDeedId(undefined)} />}
      </div>
    </displayPositionsContext.Provider>
  );
}
