import { useContext, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { tileState, type TradeOffer } from '@monopoly/shared';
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
    socket.on('trade offer received', onOffer);
    socket.on('trade offer result', onResult);
    return () => {
      socket.off('trade offer received', onOffer);
      socket.off('trade offer result', onResult);
    };
  }, [socket, toast]);

  const current = offers[0];
  const respond = (accept: boolean) => {
    if (!current) return;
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
              <div className="trade-modal__actions">
                <button type="button" className="modal__button--no" onClick={() => respond(false)}>Decline</button>
                <button type="button" className="modal__button--yes" onClick={() => respond(true)}>Accept</button>
              </div>
            </motion.section>
          </motion.div>
        )
        : null}
    </AnimatePresence>
  );
}
