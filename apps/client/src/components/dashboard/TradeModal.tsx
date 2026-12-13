import { useContext, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { canTakeBoardTurn, hasBuildingsInPropertyGroup, tileState } from '@monopoly/shared';
import stateContext from '../../internal';
import propertyColors from '../propertyColors';
import { useModalMotion } from './useModalMotion';
import { formatMoney } from './format';

interface TradeModalProps {
  targetPlayerId: string | false;
  onClose: () => void;
}

export default function TradeModal({ targetPlayerId, onClose }: TradeModalProps) {
  const { state, playerId, socketFunctions } = useContext(stateContext);
  const { backdropMotion, modalMotion } = useModalMotion();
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
  const canStartTrade = canTakeBoardTurn(state.boardState, playerId);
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
    && requested.every(id => theirProperties.includes(id) && !hasBuildings(id))
    && (offered.length === 0 || target?.completedFirstLap)
    && (requested.length === 0 || me?.completedFirstLap);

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
    ids: number[], selected: number[], setSelected: (next: number[]) => void, recipientCompletedLap: boolean,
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
                disabled={(blocked || !recipientCompletedLap) && !selected.includes(id)}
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

  return (
    <AnimatePresence>
      {targetPlayerId && me && target && canStartTrade
        ? (
          <motion.div
            key={`trade-modal-${targetPlayerId}`}
            className="modal__overlay"
            role="presentation"
            onClick={onClose}
            {...backdropMotion}
          >
            <motion.section
              className="modal__card trade-modal"
              role="dialog"
              aria-modal="true"
              aria-label={`Trade with ${target.name}`}
              onClick={event => event.stopPropagation()}
              {...modalMotion}
            >
              <button className="trade-modal__close" type="button" onClick={onClose} aria-label="Close trade">×</button>
              <h2 className="trade-modal__title">Trade with {target.name}</h2>
              <section className="trade-modal__side trade-modal__side--opponent">
                <h3>{target.name}’s properties and cash — requested</h3>
                <p className="trade-modal__balance">Available: {formatMoney(target.accountBalance)}</p>
                {!me.completedFirstLap && <p>Complete your first lap to receive property.</p>}
                {propertyList(theirProperties, requested, setRequested, me.completedFirstLap)}
                <label className="trade-modal__cash">
                  Cash you request
                  <input
                    type="number"
                    min="0"
                    max={target.accountBalance}
                    value={requestedCash || ''}
                    onChange={event => setRequestedCash(Math.max(0, Number.parseInt(event.target.value, 10) || 0))}
                  />
                </label>
              </section>
              <section className="trade-modal__side trade-modal__side--self">
                <h3>You offer</h3>
                <p className="trade-modal__balance">Available: {formatMoney(me.accountBalance)}</p>
                {!target.completedFirstLap && <p>{target.name} must complete their first lap to receive property.</p>}
                {propertyList(myProperties, offered, setOffered, target.completedFirstLap)}
                <label className="trade-modal__cash">
                  Cash you offer
                  <input
                    type="number"
                    min="0"
                    max={me.accountBalance}
                    value={offeredCash || ''}
                    onChange={event => setOfferedCash(Math.max(0, Number.parseInt(event.target.value, 10) || 0))}
                  />
                </label>
              </section>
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
            </motion.section>
          </motion.div>
        )
        : null}
    </AnimatePresence>
  );
}
