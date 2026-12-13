import { useContext, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { tileState } from '@monopoly/shared';
import stateContext from '../../internal';
import { useModalMotion } from './useModalMotion';
import { formatMoney } from './format';

// Live auction modal: shows the tile, list price, leading bid and countdown.
// Eligible players get a bid form (and a "No bid" pass); everyone else watches.
export default function AuctionPanel() {
  const { state, socketFunctions, playerId } = useContext(stateContext);
  const { backdropMotion, modalMotion } = useModalMotion();
  const [bidInput, setBidInput] = useState(0);
  const [tileInput, setTileInput] = useState<number>();

  const { auction } = state.boardState;
  const bidder = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const eligible = typeof playerId === 'string' && auction?.active.includes(playerId);
  const building = auction?.building;
  const targets = building && typeof playerId === 'string' ? building.eligibleTiles[playerId] ?? [] : [];
  const buildingTile = tileInput !== undefined && targets.includes(tileInput) ? tileInput : targets[0];
  const awaitingBid = !!building && building.requestedBy === playerId && auction?.highestBid === 0;
  const leadingTile = building?.highestBidTile !== undefined ? tileState[building.highestBidTile] : undefined;
  const minimumBid = auction
    ? auction.highestBid > 0
      ? auction.highestBid + 10
      : Math.ceil(auction.price / 2)
    : 0;
  const canBid = !!bidder
    && !awaitingBid
    && (!building || buildingTile !== undefined)
    && bidInput >= minimumBid
    && bidInput <= bidder.accountBalance;

  return (
    <AnimatePresence>
      {state.loaded && auction
        ? (
          <motion.div key="auction-modal" className="modal__overlay" {...backdropMotion}>
            <motion.div className="modal__card modal__card--offers" {...modalMotion}>
              <h3 className="modal__section-title">
                {building ? `Last ${building.kind}` : `Auction: ${auction.tileName}`}
              </h3>
              <p>{building
                ? `Requested for ${auction.tileName} at ${formatMoney(auction.price)}`
                : `List price: ${formatMoney(auction.price)}`}</p>
              <p>{`Minimum bid: ${formatMoney(minimumBid)}`}</p>
              <p>
                {auction.highestBidder
                  ? `Highest bid: ${formatMoney(auction.highestBid)} by ${auction.highestBidderName}${leadingTile ? ` for ${leadingTile.streetName}` : ''}`
                  : 'No bids yet'}
              </p>
              <p>{`Closes in: ${auction.timer}s`}</p>
              {awaitingBid
                ? <p>If nobody bids, you’ll buy it for {formatMoney(auction.price)}.</p>
                : bidder && eligible
                ? (
                  <>
                    <p>{`Your balance: ${formatMoney(bidder.accountBalance)}`}</p>
                    {building && (
                      <label>
                        Build on{' '}
                        <select value={buildingTile} onChange={e => setTileInput(Number(e.target.value))}>
                          {targets.map(id => <option key={id} value={id}>{tileState[id].streetName}</option>)}
                        </select>
                      </label>
                    )}
                    <form
                      className="modal__actions"
                      onSubmit={e => {
                        e.preventDefault();
                        if (!canBid) return;
                        socketFunctions.placeBid(bidInput, buildingTile);
                        setBidInput(0);
                      }}
                    >
                      <input
                        className="modal__input"
                        type="number"
                        min={minimumBid}
                        max={bidder.accountBalance}
                        value={bidInput || ''}
                        onChange={e => setBidInput(parseInt(e.target.value, 10) || 0)}
                        placeholder="Your bid"
                      />
                      <button
                        className="modal__button--yes"
                        type="submit"
                        disabled={!canBid}
                      >
                        Bid
                      </button>
                    </form>
                    {auction.highestBidder === playerId
                      ? <p>You have the leading bid.</p>
                      : auction.passed.includes(playerId as string)
                        ? <p>You declined — place a bid to rejoin.</p>
                        : (
                          <button
                            className="modal__button--no"
                            type="button"
                            title="Decline to bid for now (a new bid re-opens the floor)"
                            onClick={() => socketFunctions.passBid()}
                          >
                            No bid
                          </button>
                        )}
                  </>
                )
                : bidder && auction.initiatorId === playerId
                  ? <p>You started this auction and can&apos;t bid on it.</p>
                  : bidder && !bidder.completedFirstLap
                    ? <p>Complete your first lap to bid.</p>
                    : <p>You&apos;re watching this auction.</p>}
            </motion.div>
          </motion.div>
        )
        : null}
    </AnimatePresence>
  );
}
