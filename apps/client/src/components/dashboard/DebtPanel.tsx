import { useContext } from 'react';
import { colorGroups, hasBuildingsInPropertyGroup, mortgageAmount, mortgageFee, tileState, unmortgageAmount } from '@monopoly/shared';
import stateContext from '../../internal';
import GameDialog from '../GameDialog';
import { formatMoney } from './format';
import propertyColors from '../propertyColors';

export default function DebtPanel() {
  const { state, socket, playerId } = useContext(stateContext);
  const { pendingDebt: debt, bankruptcyOffer: offer, ownedProps, housesAvailable } = state.boardState;
  if (!debt && !offer) return null;

  const debtor = debt ? state.players[debt.debtorId] : undefined;
  const creditor = offer ? state.players[offer.creditorId] : undefined;

  return (
    <GameDialog titleId="debt-title" className="modal__card--offers debt-panel">
      {debt && debtor ? (
        <>
          <h3 id="debt-title">{debt.debtorId === playerId ? 'Raise cash to pay your debt' : `${debtor.name} needs to raise cash`}</h3>
          <p aria-live="polite">
            {formatMoney(debt.amount)} owed for {debt.reason}
            {debt.creditorId ? ` to ${state.players[debt.creditorId]?.name ?? 'a player'}` : ' to the board'}.
            {' '}{formatMoney(debt.amount - debtor.accountBalance)} still needed.
          </p>
          {debt.debtorId === playerId && (
            <ul className="debt-panel__deeds">
              {Object.entries(ownedProps).filter(([, deed]) => deed.id === playerId).map(([key, deed]) => {
                const id = Number(key);
                const tile = tileState[id];
                const group = (colorGroups[tile.color ?? ''] ?? []).filter(
                  member => ownedProps[member]?.id === playerId && ownedProps[member].houses > 0,
                );
                const canSell = deed.houses > 0
                  && group.every(member => ownedProps[member].houses <= deed.houses)
                  && (deed.houses < 5 || housesAvailable >= 4);
                const canMortgage = !deed.mortgaged && !hasBuildingsInPropertyGroup(ownedProps, id);
                const groupSale = group[0] === id && housesAvailable < 4
                  && group.some(member => ownedProps[member].houses === 5)
                  ? group.reduce((sum, member) => sum
                    + Math.floor((tileState[member].houseCost ?? 0) / 2) * ownedProps[member].houses, 0)
                  : 0;
                if (!canSell && !canMortgage && !groupSale) return null;
                return (
                  <li key={id}>
                    <strong className="debt-panel__property"><span className="debt-panel__property-color" style={{ backgroundColor: propertyColors[tile.color ?? ''] ?? '#777' }} aria-hidden="true" />{tile.streetName}</strong>
                    <div className="debt-panel__actions">
                      {canSell && <button type="button" onClick={() => socket.emit('raise debt cash', id, 'sell')}>
                        Sell {deed.houses === 5 ? 'hotel' : 'house'} for {formatMoney(Math.floor((tile.houseCost ?? 0) / 2))}
                      </button>}
                      {groupSale > 0 && <button type="button" onClick={() => socket.emit('raise debt cash', id, 'sell group')}>
                        Sell all group buildings for {formatMoney(groupSale)}
                      </button>}
                      {canMortgage && <button type="button" onClick={() => socket.emit('raise debt cash', id, 'mortgage')}>
                        Mortgage for {formatMoney(mortgageAmount(tile.price ?? 0))}
                      </button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : offer && creditor ? (
        <>
          <h3 id="debt-title">Bankruptcy deeds</h3>
          {offer.creditorId === playerId ? (
            <>
              <p aria-live="polite">Your cash: {formatMoney(creditor.accountBalance)}. Passed deeds return to the board.</p>
              <ul className="debt-panel__deeds">
                {offer.tileIds.map(id => {
                  const tile = tileState[id];
                  const price = tile.price ?? 0;
                  const fee = mortgageFee(price);
                  const immediateCost = unmortgageAmount(price);
                  return (
                    <li key={id}>
                      <strong className="debt-panel__property"><span className="debt-panel__property-color" style={{ backgroundColor: propertyColors[tile.color ?? ''] ?? '#777' }} aria-hidden="true" />{tile.streetName}</strong>
                      <div className="debt-panel__actions">
                        <button type="button" disabled={creditor.accountBalance < fee} onClick={() => socket.emit('bankruptcy deed', id, 'mortgaged')}>
                          Buy mortgaged for {formatMoney(fee)}
                        </button>
                        <button type="button" disabled={creditor.accountBalance < immediateCost} onClick={() => socket.emit('bankruptcy deed', id, 'unmortgaged')}>
                          Unmortgage now for {formatMoney(immediateCost)}
                        </button>
                        <button type="button" onClick={() => socket.emit('bankruptcy deed', id, 'decline')}>Pass</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <button type="button" onClick={() => socket.emit('decline bankruptcy deeds')}>Pass on remaining deeds</button>
            </>
          ) : <p>{creditor.name} is choosing which deeds to buy.</p>}
        </>
      ) : null}
    </GameDialog>
  );
}
