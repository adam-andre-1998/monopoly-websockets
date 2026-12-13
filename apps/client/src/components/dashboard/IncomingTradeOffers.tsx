import { useContext, useEffect, useRef, useState } from 'react';
import { hasBuildingsInPropertyGroup, tileState, type TradeOffer } from '@monopoly/shared';
import stateContext from '../../internal';
import { useToast } from '../Toast';
import propertyColors from '../propertyColors';
import GameDialog from '../GameDialog';
import { formatMoney } from './format';

export default function IncomingTradeOffers({ visible }: { visible: boolean }) {
  const { state, socket, socketFunctions } = useContext(stateContext);
  const [offers, setOffers] = useState<TradeOffer[]>([]);
  const toast = useToast();
  const canShow = useRef(visible);
  canShow.current = visible;

  useEffect(() => {
    const onOffer = (offer: TradeOffer) => {
      setOffers(previous => [...previous, offer]);
      if (!canShow.current) toast.show(`Trade offer from ${offer.fromPlayerName}. You can review it after this decision.`);
    };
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
  if (!state.loaded || !visible || !current) return null;

  const sender = state.players[current.fromPlayerId];
  const recipient = state.players[current.toPlayerId];
  const deeds = state.boardState.ownedProps;
  let unavailable = '';
  if (!sender || !recipient) unavailable = 'One of the players is no longer in the game.';
  else if (!sender.completedFirstLap || !recipient.completedFirstLap) unavailable = 'Both players must complete their first lap to trade.';
  else if (sender.accountBalance < current.offeredCash || recipient.accountBalance < current.requestedCash) {
    unavailable = 'The available cash changed. Ask for a new offer.';
  } else if (current.offeredPropertyIds.some(id => deeds[id]?.id !== current.fromPlayerId)
    || current.requestedPropertyIds.some(id => deeds[id]?.id !== current.toPlayerId)) {
    unavailable = 'One of these deeds changed owners. Ask for a new offer.';
  } else if ([...current.offeredPropertyIds, ...current.requestedPropertyIds]
    .some(id => hasBuildingsInPropertyGroup(deeds, id))) {
    unavailable = 'Sell all buildings in the affected color groups before accepting.';
  }
  const respond = (accept: boolean) => {
    if (accept && unavailable) return;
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
    <GameDialog key={current.offerId} titleId="incoming-trade-title" className="trade-response">
      <h2 id="incoming-trade-title">{`Trade offer from ${current.fromPlayerName}`}</h2>
      <section className="trade-response__side">
        <h3>You receive</h3>
        {propertyList(current.offeredPropertyIds)}
        <p>Cash: {formatMoney(current.offeredCash)}</p>
      </section>
      <section className="trade-response__side">
        <h3>You give</h3>
        {propertyList(current.requestedPropertyIds)}
        <p>Cash: {formatMoney(current.requestedCash)}</p>
      </section>
      {unavailable && <p className="game-dialog__hint">{unavailable}</p>}
      <div className="game-dialog__buttons">
        <button type="button" className="modal__button--no" onClick={() => respond(false)}>Decline</button>
        <button type="button" className="modal__button--yes" disabled={!!unavailable} onClick={() => respond(true)}>Accept trade</button>
      </div>
    </GameDialog>
  );
}
