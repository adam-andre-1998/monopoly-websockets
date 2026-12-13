import { useContext, useEffect, useMemo, useState } from 'react';
import { canTakeBoardTurn, hasBuildingsInPropertyGroup, tileState } from '@monopoly/shared';
import stateContext from '../../internal';
import propertyColors from '../propertyColors';
import GameDialog from '../GameDialog';
import { formatMoney } from './format';

interface TradeModalProps {
  targetPlayerId: string | false;
  onClose: () => void;
}

export default function TradeModal({ targetPlayerId, onClose }: TradeModalProps) {
  const { state, playerId, socketFunctions } = useContext(stateContext);
  const [offered, setOffered] = useState<number[]>([]);
  const [requested, setRequested] = useState<number[]>([]);
  const [offeredCash, setOfferedCash] = useState(0);
  const [requestedCash, setRequestedCash] = useState(0);

  useEffect(() => {
    setOffered([]);
    setRequested([]);
    setOfferedCash(0);
    setRequestedCash(0);
  }, [targetPlayerId]);

  const me = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const target = typeof targetPlayerId === 'string' ? state.players[targetPlayerId] : undefined;
  const canStartTrade = !!me?.completedFirstLap && !!target?.completedFirstLap
    && canTakeBoardTurn(state.boardState, playerId);
  const myProperties = useMemo(() => Object.entries(state.boardState.ownedProps)
    .filter(([, prop]) => prop.id === playerId)
    .map(([id]) => Number(id)), [state.boardState.ownedProps, playerId]);
  const theirProperties = useMemo(() => Object.entries(state.boardState.ownedProps)
    .filter(([, prop]) => prop.id === targetPlayerId)
    .map(([id]) => Number(id)), [state.boardState.ownedProps, targetPlayerId]);
  const hasOffer = offered.length > 0 || requested.length > 0 || offeredCash > 0 || requestedCash > 0;
  const validCash = !!me && !!target && offeredCash <= me.accountBalance && requestedCash <= target.accountBalance;
  const hasBuildings = (id: number) => hasBuildingsInPropertyGroup(state.boardState.ownedProps, id);
  const validProperties = offered.every(id => myProperties.includes(id) && !hasBuildings(id))
    && requested.every(id => theirProperties.includes(id) && !hasBuildings(id));

  const toggle = (values: number[], setValues: (next: number[]) => void, value: number) => {
    setValues(values.includes(value) ? values.filter(item => item !== value) : [...values, value]);
  };

  const sendTrade = () => {
    if (!canStartTrade || !targetPlayerId || !hasOffer || !validCash || !validProperties) return;
    socketFunctions.createTradeOffer({
      targetPlayerId,
      offeredPropertyIds: offered,
      requestedPropertyIds: requested,
      offeredCash,
      requestedCash,
    });
    onClose();
  };

  const propertyList = (
    ids: number[], selected: number[], setSelected: (next: number[]) => void,
  ) => (
    <div className="trade-modal__properties">
      {ids.length === 0
        ? <p className="trade-modal__empty">No properties</p>
        : ids.map(id => {
          const prop = state.boardState.ownedProps[id];
          const tile = tileState[id];
          const blocked = hasBuildings(id);
          return (
            <label key={id} className={`trade-modal__property${selected.includes(id) ? ' trade-modal__property--selected' : ''}`}>
              <input
                type="checkbox"
                disabled={blocked && !selected.includes(id)}
                checked={selected.includes(id)}
                onChange={() => toggle(selected, setSelected, id)}
              />
              <span
                className="trade-modal__property-color"
                style={{ backgroundColor: propertyColors[tile.color ?? ''] ?? '#777' }}
              />
              <span>{tile.streetName}</span>
              {prop.houses > 0 ? <small>{prop.houses === 5 ? 'Hotel' : `${prop.houses} ${prop.houses === 1 ? 'house' : 'houses'}`}</small> : null}
              {prop.mortgaged ? <small>Mortgaged</small> : null}
              {blocked ? <small>Sell all buildings in this color group to trade</small> : null}
            </label>
          );
        })}
    </div>
  );

  if (!targetPlayerId || !me || !target || !canStartTrade) return null;
  return (
    <GameDialog titleId="trade-title" className="trade-modal" onDismiss={onClose}>
      <button className="trade-modal__close" type="button" onClick={onClose} aria-label="Close trade">×</button>
      <h2 id="trade-title" className="trade-modal__title">Trade with {target.name}</h2>
      <section className="trade-modal__side trade-modal__side--opponent">
        <h3>You receive</h3>
        <p className="trade-modal__balance">{target.name}’s cash: {formatMoney(target.accountBalance)}</p>
        {propertyList(theirProperties, requested, setRequested)}
        <label className="trade-modal__cash">
          Cash you request
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max={target.accountBalance}
            value={requestedCash || ''}
            onChange={event => setRequestedCash(Math.max(0, Number.parseInt(event.target.value, 10) || 0))}
          />
        </label>
      </section>
      <section className="trade-modal__side trade-modal__side--self">
        <h3>You give</h3>
        <p className="trade-modal__balance">Your cash: {formatMoney(me.accountBalance)}</p>
        {propertyList(myProperties, offered, setOffered)}
        <label className="trade-modal__cash">
          Cash you offer
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max={me.accountBalance}
            value={offeredCash || ''}
            onChange={event => setOfferedCash(Math.max(0, Number.parseInt(event.target.value, 10) || 0))}
          />
        </label>
      </section>
      {!validCash && <p className="game-dialog__hint">The cash in the offer exceeds an available balance.</p>}
      <footer className="trade-modal__actions">
        <button type="button" className="modal__button--no" onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="modal__button--yes"
          disabled={!hasOffer || !validCash || !validProperties}
          onClick={sendTrade}
        >
          Send Trade
        </button>
      </footer>
    </GameDialog>
  );
}
