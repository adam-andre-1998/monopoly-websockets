import { useContext, type CSSProperties } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import './style/Board.css';
import stateContext from '../internal';
import type { BoardInitTile } from './BoardInitState';
import propertyColors from './propertyColors';

interface TileProps {
  initState: BoardInitTile;
  id: number;
  position: string;
  onOpenDeed?: () => void;
}

// Renders the tokens of every player currently standing on this tile. Each token
// carries a stable `layoutId`, so when a player moves the token glides from its
// old tile to the new one (framer-motion shared-layout animation).
function PlayerTokens({ tileId }: { tileId: number }) {
  const { state } = useContext(stateContext);
  const move = state.boardState.motion;
  const reduced = useReducedMotion() ?? false;
  return (
    <div className="player__token--wrapper">
      {Object.keys(state.players)
        .filter(playerKey => (move?.playerId === playerKey ? move.tile : state.players[playerKey].currentTile)
          === tileId)
        .map(playerKey => (
          <motion.div
            key={playerKey}
            layoutId={`token-${playerKey}`}
            className={move?.kind === 'tap' && move.playerId === playerKey && !reduced
              ? 'player__token player__token--tap' : 'player__token'}
            style={{ backgroundColor: state.players[playerKey].color }}
            transition={reduced
              ? { duration: 0 }
              : { type: 'tween', ease: 'linear', duration: move?.kind === 'fast' ? 0.09 : 0.18 }}
          >
            <span className="player__token-initial">
              {state.players[playerKey].name.slice(0, 1).toUpperCase()}
            </span>
          </motion.div>
        ))}
    </div>
  );
}

function Tile({ initState, id, position, onOpenDeed }: TileProps) {
  const { state } = useContext(stateContext);

  const isOwned = state.loaded
    && Object.prototype.hasOwnProperty.call(state.boardState.ownedProps, id);
  const owned = isOwned ? state.boardState.ownedProps[id] : undefined;
  const priceOrStatus = owned?.mortgaged
    ? <span className="tile__mortgaged" title="Mortgaged. Collects no rent.">Mortgaged</span>
    : initState.price ? `$${initState.price}` : '';

  return (
      <article className={`Tile tile${id} ${position}`} id={String(id)}>
        {owned
          ? (
            <div
              className="tile__owner-frame"
              title="Owned property"
              style={{ '--owner-color': owned.color } as CSSProperties}
            />
          )
          : null}
        {owned && owned.houses > 0
          ? (
            <div
              className="tile__buildings"
              title={owned.houses === 5 ? 'Hotel' : `${owned.houses} house${owned.houses > 1 ? 's' : ''}`}
            >
              {owned.houses === 5
                ? <span className="tile__building tile__building--hotel" />
                : Array.from({ length: owned.houses }).map((_unused, index) => (
                  <span key={`house-${index}`} className="tile__building" />
                ))}
            </div>
          )
          : null}
        {initState.color && initState.color !== 'railroad'
          ? (
            <>
              <div className="tile__color-box" style={{ backgroundColor: propertyColors[initState.color] ?? initState.color }} />
              <div className="tile__wrapper">
                <p className="tile__street-name">{initState.streetName}</p>
                <PlayerTokens tileId={id} />
                <p className="tile__price">{priceOrStatus}</p>
              </div>
            </>
          )
          : (
            <div className="tile__special--wrapper">
              <p className="tile__special-name">{initState.streetName}</p>
              <PlayerTokens tileId={id} />
              <p className="tile__special--price">{priceOrStatus}</p>
            </div>
          )}
        {id === 20
          ? <p className="tile__parking-pot">Pot: ${state.boardState.freeParkingPot.toLocaleString()}</p>
          : null}
        {onOpenDeed && (
          <button className="tile__open-deed" type="button" onClick={onOpenDeed} aria-label={`View ${initState.streetName} deed`} />
        )}
      </article>
  );
}

export default Tile;
