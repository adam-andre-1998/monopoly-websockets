import { useContext, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { hasBuildingsInPropertyGroup, tileState, type TradeOffer } from '@monopoly/shared';
import stateContext from '../../internal';
import { useToast } from '../Toast';
import propertyColors from '../propertyColors';
import { useModalMotion } from './useModalMotion';
import { formatMoney } from './format';

export default function IncomingTradeOffers() {
  const { state, socket, socketFunctions } = useContext(stateContext);
  const { backdropMotion, modalMotion } = useModalMotion();
  const [offers, setOffers] = useState<TradeOffer[]>([]);
  const toast = useToast();

  useEffect(() => {
    const onOffer = (offer: TradeOffer) => setOffers(previous => [...previous, offer]);
    const onResult = (result: { accepted: boolean; responderName: string }) => {
      toast.show(result.accepted
        ? `${result.responderName} accepted your trade offer.`
        : `${result.responderName} declined your trade offer.`);
    };
    const onCancelled = (offerId: string, disconnectedName: string) => {
      setOffers(previous => previous.filter(offer => offer.offerId !== offerId));
      toast.show(`Trade canceled because ${disconnectedName} disconnected.`);
    };
    const onDisconnect = () => setOffers([]);
    socket.on('trade offer received', onOffer);
    socket.on('trade offer result', onResult);
    socket.on('trade offer cancelled', onCancelled);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('trade offer received', onOffer);
      socket.off('trade offer result', onResult);
      socket.off('trade offer cancelled', onCancelled);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket, toast]);

  const current = offers[0];
  const hasBlockedProperty = current && [...current.offeredPropertyIds, ...current.requestedPropertyIds]
    .some(id => hasBuildingsInPropertyGroup(state.boardState.ownedProps, id));
  const respond = (accept: boolean) => {
    if (!current || (accept && hasBlockedProperty)) return;
    setOffers(previous => previous.filter(offer => offer.offerId !== current.offerId));
    if (accept) socketFunctions.acceptTradeOffer(current.offerId);
    else socketFunctions.declineTradeOffer(current.offerId);
  };

  const propertyList = (ids: number[]) => ids.length
    ? (
      <ul className="trade-response__properties">
        {ids.map(id => {
          const tile = tileState[id];
          return (
            <li key={id}>
              <span
                className="trade-response__property-color"
                style={{ backgroundColor: propertyColors[tile?.color ?? ''] ?? '#777' }}
              />
              {tile?.streetName ?? 'Property'}
              {state.boardState.ownedProps[id]?.mortgaged ? <small> (Mortgaged)</small> : null}
            </li>
          );
        })}
      </ul>
    )
    : <p className="trade-response__none">None</p>;

  return (
    <AnimatePresence>
      {state.loaded && current
        ? (
          <motion.div key={current.offerId} className="modal__overlay" {...backdropMotion}>
            <motion.section className="modal__card trade-response" role="dialog" aria-modal="true" {...modalMotion}>
              <h2>{`Trade offer from ${current.fromPlayerName}`}</h2>
              <section className="trade-response__side">
                <h3>They offer</h3>
                {propertyList(current.offeredPropertyIds)}
                <p>Cash: {formatMoney(current.offeredCash)}</p>
              </section>
              <section className="trade-response__side">
                <h3>They request from you</h3>
                {propertyList(current.requestedPropertyIds)}
                <p>Cash: {formatMoney(current.requestedCash)}</p>
              </section>
              {hasBlockedProperty && <p>Sell all buildings in the affected color groups before accepting.</p>}
              <div className="trade-modal__actions">
                <button type="button" className="modal__button--no" onClick={() => respond(false)}>Decline</button>
                <button type="button" className="modal__button--yes" disabled={hasBlockedProperty} onClick={() => respond(true)}>Accept</button>
              </div>
            </motion.section>
          </motion.div>
        )
        : null}
    </AnimatePresence>
  );
}
