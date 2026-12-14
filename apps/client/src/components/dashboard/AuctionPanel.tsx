import { useContext, useState } from 'react';
import { tileState, type Auction, type DrawnCard } from '@monopoly/shared';
import stateContext from '../../internal';
import GameDialog from '../GameDialog';
import { cardDeckLabel } from './CardAnnouncement';
import { formatMoney } from './format';
import propertyColors from '../propertyColors';

interface AuctionPanelProps {
  auction: Auction;
  card?: DrawnCard;
  cardPlayer?: { name: string; color: string };
  onDismissCard: () => void;
}

export default function AuctionPanel({ auction, card, cardPlayer, onDismissCard }: AuctionPanelProps) {
  const { state, socketFunctions, playerId } = useContext(stateContext);
  const [bidInput, setBidInput] = useState('');
  const [tileInput, setTileInput] = useState<number>();
  const bidder = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const eligible = typeof playerId === 'string' && auction.active.includes(playerId);
  const building = auction.building;
  const targets = building && typeof playerId === 'string' ? building.eligibleTiles[playerId] ?? [] : [];
  const buildingTile = tileInput !== undefined && targets.includes(tileInput) ? tileInput : targets[0];
  const awaitingBid = !!building && building.requestedBy === playerId && auction.highestBid === 0;
  const leadingTile = building?.highestBidTile !== undefined ? tileState[building.highestBidTile] : undefined;
  const minimumBid = auction.highestBid > 0 ? auction.highestBid + 10 : Math.ceil(auction.price / 2);
  const bid = bidInput.trim() === '' ? minimumBid : Number(bidInput);
  const validAmount = Number.isSafeInteger(bid) && bid >= minimumBid;
  const canAfford = !!bidder && bid <= bidder.accountBalance;
  const canBid = eligible && !awaitingBid && validAmount && canAfford && (!building || buildingTile !== undefined);
  const isLeading = auction.highestBidder === playerId;
  const hasPassed = typeof playerId === 'string' && auction.passed.includes(playerId);

  return (
    <GameDialog titleId="auction-title" className="modal__card--offers auction-dialog">
      <header className="game-dialog__heading auction-dialog__header">
        <div>
          <p className="game-eyebrow">{building ? 'Building auction' : 'Property auction'}</p>
          <h2 id="auction-title" className="debt-panel__property">{!building && <span className="debt-panel__property-color" style={{ backgroundColor: propertyColors[tileState[auction.tileID]?.color ?? ''] ?? '#777' }} aria-hidden="true" />}{building ? `Last ${building.kind}` : auction.tileName}</h2>
        </div>
        <span className={`auction-clock${auction.timer <= 5 ? ' auction-clock--short' : ''}`}
          role="timer" aria-label={`${auction.timer} seconds remaining`}>{auction.timer}s</span>
      </header>
      <div className="auction-clock__track" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (auction.timer / 15) * 100)}%` }} />
      </div>
      {card && (
        <aside className="auction-card-note" aria-label="Card drawn">
          <div><b>{cardDeckLabel(card)}</b>{cardPlayer && <p className="auction-card-note__player"><span className="card-announcement__player-icon" style={{ backgroundColor: cardPlayer.color }} aria-hidden="true">{cardPlayer.name.slice(0, 1).toUpperCase()}</span>{cardPlayer.name} drew this card</p>}<p>{card.message}</p></div>
          <button type="button" aria-label="Close card" onClick={onDismissCard}>×</button>
        </aside>
      )}
      <div className="game-dialog__metrics">
        <div><span>List price</span><strong>{formatMoney(auction.price)}</strong></div>
        <div><span>Next bid</span><strong>{formatMoney(minimumBid)}</strong></div>
        {bidder && eligible && <div><span>Your cash</span><strong>{formatMoney(bidder.accountBalance)}</strong></div>}
      </div>
      <p className="auction-dialog__leader" aria-live="polite">
        {auction.highestBidder
          ? isLeading
            ? `You’re leading at ${formatMoney(auction.highestBid)}${leadingTile ? ` for ${leadingTile.streetName}` : ''}.`
            : `${auction.highestBidderName} leads at ${formatMoney(auction.highestBid)}${leadingTile ? ` for ${leadingTile.streetName}` : ''}.`
          : building ? `Requested for ${auction.tileName}. No bids yet.` : 'No bids yet.'}
      </p>
      {awaitingBid ? (
        <p className="game-dialog__hint">If nobody bids, you’ll buy it for {formatMoney(auction.price)}.</p>
      ) : bidder && eligible ? (
        <form className="auction-dialog__form" onSubmit={event => {
          event.preventDefault();
          if (canBid) {
            socketFunctions.placeBid(bid, buildingTile);
            setBidInput('');
          }
        }}>
          {building && (
            <label className="game-field">
              <span>Build on</span>
              <select value={buildingTile} onChange={event => setTileInput(Number(event.target.value))}>
                {targets.map(id => <option key={id} value={id}>{tileState[id].streetName}</option>)}
              </select>
            </label>
          )}
          <label className="game-field">
            <span>Your bid</span>
            <input className="modal__input" type="number" inputMode="numeric" min={minimumBid} max={bidder.accountBalance}
              value={bidInput} onChange={event => setBidInput(event.target.value)} placeholder={String(minimumBid)} />
          </label>
          {!validAmount && <p className="game-dialog__hint">Enter at least {formatMoney(minimumBid)} in whole dollars.</p>}
          {validAmount && !canAfford && <p className="game-dialog__hint">You don’t have enough cash for this bid.</p>}
          {hasPassed && <p className="game-dialog__hint">You passed. You can still bid while the auction is open.</p>}
          <div className="game-dialog__buttons">
            {!isLeading && !hasPassed && <button className="game-button game-button--quiet" type="button" onClick={socketFunctions.passBid}>Pass</button>}
            <button className="game-button game-button--primary" type="submit" disabled={!canBid}>
              {canBid ? `Bid ${formatMoney(bid)}` : 'Place bid'}
            </button>
          </div>
        </form>
      ) : (
        <p className="game-dialog__hint">
          {bidder && auction.initiatorId === playerId ? 'You landed here, so you can’t bid on this deed.'
            : bidder && !bidder.completedFirstLap ? 'Complete your first lap to bid.'
              : 'You’re watching this auction.'}
        </p>
      )}
    </GameDialog>
  );
}
