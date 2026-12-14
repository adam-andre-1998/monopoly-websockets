import type { DrawnCard } from '@monopoly/shared';
import GameDialog from '../GameDialog';

export const cardDeckLabel = (card: DrawnCard): string => card.deck === 'chance' ? 'Chance' : 'Community Chest';

export default function CardAnnouncement({ card, player, onDismiss }: {
  card: DrawnCard;
  player?: { name: string; color: string };
  onDismiss: () => void;
}) {
  return (
    <GameDialog titleId="drawn-card-title" className={`card-announcement card-announcement--${card.deck}`}
      overlayClassName="card-announcement__backdrop" onDismiss={onDismiss} reveal>
      <button className="card-announcement__close" type="button" aria-label="Close card" onClick={onDismiss}>×</button>
      <p className="card-announcement__deck" id="drawn-card-title">{cardDeckLabel(card)}</p>
      {player && <p className="card-announcement__player"><span className="card-announcement__player-icon" style={{ backgroundColor: player.color }} aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>{player.name} drew this card</p>}
      <div className="card-announcement__illustration" aria-hidden="true">{card.deck === 'chance' ? '✦' : '▣'}</div>
      <p className="card-announcement__message">{card.message}</p>
    </GameDialog>
  );
}
