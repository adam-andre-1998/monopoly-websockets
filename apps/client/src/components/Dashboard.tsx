import { useContext, useState, useEffect } from 'react';
import { canTakeBoardTurn } from '@monopoly/shared';
import './style/Dashboard.css';
import stateContext from '../internal';
import displayPositionsContext from '../displayPositionsContext';
import PlayerList from './dashboard/PlayerList';
import BuyPrompt from './dashboard/BuyPrompt';
import TradeModal from './dashboard/TradeModal';
import IncomingTradeOffers from './dashboard/IncomingTradeOffers';
import AuctionPanel from './dashboard/AuctionPanel';
import WinnerBanner from './dashboard/WinnerBanner';
import CardAnnouncement from './dashboard/CardAnnouncement';
import DebtPanel from './dashboard/DebtPanel';
import OpeningRollPanel from './dashboard/OpeningRollPanel';
import DeedDialog from './DeedDialog';
import { GameOverview } from './GameViews';

export default function Dashboard({ paused, roomCode, deedId, onCloseDeed }: {
  paused: boolean; roomCode?: string; deedId?: number; onCloseDeed: () => void;
}) {
  const { state, playerId } = useContext(stateContext);
  const displayPositions = useContext(displayPositionsContext);

  // The buy prompt is driven by authoritative server state, which updates the
  // instant the move resolves — but the token is still walking there. Hold the
  // prompt until our token has actually reached its destination tile.
  const myPlayer = typeof playerId === 'string' ? state.players[playerId] : undefined;
  const tokenArrived = !myPlayer
    || (displayPositions[playerId as string] ?? myPlayer.currentTile) === myPlayer.currentTile;

  // Every token has finished its stepped walk when each player's displayed tile
  // matches the authoritative server tile.
  const tokensSettled = Object.keys(state.players).every(
    id => (displayPositions[id] ?? state.players[id].currentTile) === state.players[id].currentTile,
  );

  // The server flips `currentPlayer` the instant a move resolves, but a token may
  // still be walking to its landing tile. Hold the "now playing" indicator on the
  // last value until every token has settled, so the turn hand-off doesn't spoil
  // watching the current token finish moving.
  const serverActiveId = state.boardState.currentPlayer.id;
  const [activePlayerId, setActivePlayerId] = useState(serverActiveId);
  const [tradeTargetId, setTradeTargetId] = useState<string | false>(false);
  const [dismissedCardId, setDismissedCardId] = useState<number>();
  const [openingResultClosed, setOpeningResultClosed] = useState(false);
  useEffect(() => {
    if (tokensSettled) setActivePlayerId(serverActiveId);
  }, [tokensSettled, serverActiveId]);

  const board = state.boardState;
  const drawnCard = board.drawnCards[0];
  const card = drawnCard?.id !== dismissedCardId ? drawnCard : undefined;
  const dismissCard = () => setDismissedCardId(card?.id);
  const pendingBuy = serverActiveId === playerId && state.turnInfo.canBuyProp;
  const editTrade = typeof tradeTargetId === 'string' && state.players[tradeTargetId]?.completedFirstLap
    && myPlayer?.completedFirstLap
    && canTakeBoardTurn(board, playerId);
  // Only one dialog owns the controls. A live auction has priority over the
  // card reveal, so show the card inside the auction while bids are open.
  const prompt = (() => {
    if (paused || !state.loaded) return 'paused';
    if (board.winner) return 'winner';
    if (board.openingRoll) return 'opening';
    if (board.auction) return 'auction';
    if (card) return 'card';
    if (board.pendingDebt || board.bankruptcyOffer) return 'debt';
    if (pendingBuy) return tokenArrived ? 'buy' : 'moving';
    if (board.openingRollResult && !openingResultClosed) return 'opening';
    if (board.slowRoll) return 'rolling';
    if (editTrade) return 'trade';
    return deedId !== undefined ? 'deed' : 'incoming';
  })();

  return (
    <section className="center__dashboard--container">
      <section className="center__dashboard">
        <div className="board-summary">
          <GameOverview roomCode={roomCode} activePlayerId={activePlayerId} />
          <aside className="center__building-bank" aria-label={`Bank supply: ${state.boardState.housesAvailable} houses and ${state.boardState.hotelsAvailable} hotels available`}>
            <span className="center__building-bank-title">Bank supply</span>
            <span className="center__building-bank-item"><span className="building-icon building-icon--house" aria-hidden="true" /> {state.boardState.housesAvailable} houses</span>
            <span className="center__building-bank-item"><span className="building-icon building-icon--hotel" aria-hidden="true" /> {state.boardState.hotelsAvailable} hotels</span>
          </aside>
          <aside className="center__deck-counts" aria-label={`Card decks: ${state.boardState.chanceCardsRemaining} Chance cards and ${state.boardState.communityChestCardsRemaining} Community Chest cards remaining`}>
            <span className="center__deck-count center__deck-count--chance"><span className="center__deck-icon center__deck-icon--chance" aria-hidden="true" />Chance <strong>{state.boardState.chanceCardsRemaining}</strong></span>
            <span className="center__deck-count center__deck-count--chest"><span className="center__deck-icon center__deck-icon--chest" aria-hidden="true" />Community Chest <strong>{state.boardState.communityChestCardsRemaining}</strong></span>
          </aside>
        </div>
        <PlayerList activePlayerId={activePlayerId} onTrade={setTradeTargetId} />

        <section className="center__dashboard__block game-dialogs">
          {prompt === 'buy' && <BuyPrompt />}
          {prompt === 'trade' && <TradeModal targetPlayerId={tradeTargetId} onClose={() => setTradeTargetId(false)} />}
          <IncomingTradeOffers visible={prompt === 'incoming'} />
          {prompt === 'auction' && board.auction && (
            <AuctionPanel key={`${board.auction.tileID}-${board.auction.building?.kind ?? 'deed'}`}
              auction={board.auction} card={card} cardPlayer={card ? state.players[card.playerId] : undefined} onDismissCard={dismissCard} />
          )}
          {prompt === 'opening' && <OpeningRollPanel onClose={() => setOpeningResultClosed(true)} />}
          {prompt === 'debt' && <DebtPanel />}
          {prompt === 'winner' && <WinnerBanner />}
          {prompt === 'card' && card && <CardAnnouncement key={card.id} card={card} player={state.players[card.playerId]} onDismiss={dismissCard} />}
          {prompt === 'deed' && deedId !== undefined && <DeedDialog key={deedId} id={deedId} onClose={onCloseDeed} />}
        </section>
      </section>
    </section>
  );
}
