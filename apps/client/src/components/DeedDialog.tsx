import { useContext, useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import {
  canTakeBoardTurn, colorGroups, hasBuildingsInPropertyGroup, mortgageAmount, tileState, unmortgageAmount,
} from '@monopoly/shared';
import stateContext from '../internal';
import propertyColors from './propertyColors';
import { formatMoney } from './dashboard/format';

export default function DeedDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { state, playerId, socketFunctions } = useContext(stateContext);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  const board = state.boardState;
  const tile = tileState[id];
  const deed = board.ownedProps[id];
  const owner = deed && state.players[deed.id];
  const me = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const canManage = !!me && deed?.id === playerId && canTakeBoardTurn(board, playerId);
  const price = tile.price ?? 0;
  const houseCost = tile.houseCost ?? 0;
  const balance = me?.accountBalance ?? 0;
  const built = deed?.houses ?? 0;
  const group = colorGroups[tile.color ?? ''] ?? [];
  const groupLevels = group.map(member => board.ownedProps[member]?.houses ?? 0);
  const hasSet = group.length > 0 && group.every(member => board.ownedProps[member]?.id === playerId);

  let buildBlock = '';
  if (!me?.completedFirstLap) buildBlock = 'Complete your first lap to build.';
  else if (!hasSet) buildBlock = 'Own the whole color group to build.';
  else if (group.some(member => board.ownedProps[member]?.mortgaged)) buildBlock = 'Unmortgage the entire group first.';
  else if (built === 5) buildBlock = 'This deed has a hotel.';
  else if (built !== Math.min(...groupLevels)) buildBlock = 'Build evenly across the group.';
  else if (built === 4 ? board.hotelsAvailable === 0 : board.housesAvailable === 0) buildBlock = 'The bank has no buildings of this type left.';
  else if (balance < houseCost) buildBlock = 'You need more cash to build.';
  const canSell = built > 0 && groupLevels.every(level => level <= built)
    && (built !== 5 || board.housesAvailable >= 4);
  const hasBuildings = hasBuildingsInPropertyGroup(board.ownedProps, id);

  const rates = tile.tileType === 'normal'
    ? [
      ['Base rent', formatMoney(tile.rent ?? 0)],
      ...(tile.rentTiers ?? []).map((rent, index) => [
        index === 4 ? 'With hotel' : `With ${index + 1} ${index === 0 ? 'house' : 'houses'}`, formatMoney(rent),
      ]),
    ]
    : tile.tileType === 'railroad'
      ? [25, 50, 100, 200].map((rent, index) => [
        `${index + 1} ${index === 0 ? 'railroad' : 'railroads'} owned`, formatMoney(rent),
      ])
      : [['One utility owned', '4× rent roll'], ['Both utilities owned', '10× rent roll']];

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') onClose();
    if (event.key !== 'Tab') return;
    const controls = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    const first = controls[0];
    const last = controls[controls.length - 1];
    const wrap = event.shiftKey ? document.activeElement === first : document.activeElement === last;
    if (wrap) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };

  return (
    <div className="modal__overlay deed-overlay">
      <button className="deed-overlay__backdrop" type="button" tabIndex={-1} aria-label="Dismiss deed" onClick={onClose} />
      <section className="modal__card deed-dialog" role="dialog" aria-modal="true" aria-labelledby="deed-title"
        style={{ '--deed-color': propertyColors[tile.color ?? ''] ?? '#657e92' } as CSSProperties}
        onKeyDown={onKeyDown}>
        <header className="deed-dialog__header">
          <div>
            <p className="game-eyebrow">{tile.tileType === 'railroad' ? 'Railroad' : tile.tileType === 'company' ? 'Utility' : 'Title deed'}</p>
            <h2 id="deed-title">{tile.streetName}</h2>
          </div>
          <button ref={closeRef} type="button" className="deed-dialog__close" aria-label="Close deed" onClick={onClose}>×</button>
        </header>
        <div className="deed-dialog__stats">
          <div><span>Board price</span><strong>{formatMoney(price)}</strong></div>
          <div><span>Owner</span><strong>{deed?.id === playerId ? 'You' : owner?.name ?? 'Unowned'}</strong></div>
          {tile.houseCost && <div><span>House / Hotel</span><strong>{formatMoney(houseCost)}</strong></div>}
        </div>
        {deed?.mortgaged && <p className="deed-dialog__notice">Mortgaged · Collects no rent</p>}
        {built > 0 && <p className="deed-dialog__notice">{built === 5 ? 'Hotel' : `${built} ${built === 1 ? 'house' : 'houses'}`}</p>}
        <dl className="deed-dialog__rates">
          {rates.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}
        </dl>
        {canManage && (
          <>
            {tile.tileType === 'normal' && !deed?.mortgaged && buildBlock && <p className="deed-dialog__hint">{buildBlock}</p>}
            <div className="deed-dialog__actions">
              {tile.tileType === 'normal' && !deed?.mortgaged && (
                <>
                  <button className="game-button game-button--primary" type="button" disabled={!!buildBlock}
                    onClick={() => socketFunctions.buildHouse(id)}>
                    {built === 4 ? 'Build hotel' : 'Build house'}
                  </button>
                  {built > 0 && <button className="game-button game-button--quiet" type="button" disabled={!canSell}
                    onClick={() => socketFunctions.sellHouse(id)}>{built === 5 ? 'Sell hotel' : 'Sell house'}</button>}
                </>
              )}
              {deed?.mortgaged ? (
                <button className="game-button game-button--quiet" type="button" disabled={!me?.completedFirstLap || balance < unmortgageAmount(price)}
                  onClick={() => socketFunctions.unmortgageProperty(id)}>Unmortgage · {formatMoney(unmortgageAmount(price))}</button>
              ) : (
                <button className="game-button game-button--quiet" type="button" disabled={hasBuildings}
                  onClick={() => socketFunctions.mortgageProperty(id)}>Mortgage · {formatMoney(mortgageAmount(price))}</button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
