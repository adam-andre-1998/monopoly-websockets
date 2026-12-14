import type { DrawnCard } from '@monopoly/shared';
import GameDialog from '../GameDialog';

export const cardDeckLabel = (card: DrawnCard): string => card.deck === 'chance' ? 'Chance' : 'Community Chest';

function DeckArt({ deck }: { deck: DrawnCard['deck'] }) {
  return (
    <svg className="draw-art" viewBox="0 0 160 100" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 48h18M20 31l15 7M20 65l15-7M146 48h-18M140 31l-15 7M140 65l-15-7" />
        <path fill="var(--stock)" d="m39 9 2 7 7 2-7 2-2 7-2-7-7-2 7-2Zm85 65 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" />
        {deck === 'chance' ? (
          <g transform="rotate(10 80 50)">
            <path fill="var(--stock)" d="M49 32C50-5 113-5 113 30c0 22-23 20-23 36H70c0-24 22-22 22-36 0-12-21-13-22 2Z" />
            <circle cx="80" cy="84" r="11" fill="var(--stock)" />
            <path d="M57 24q6-14 23-14M75 82l2-3" />
          </g>
        ) : (
          <g transform="rotate(-6 80 50)">
            <path fill="var(--stock)" d="M42 43Q42 17 65 17h35q18 0 18 26v41H42Z" />
            <path fill="var(--accent)" d="M42 43h76v9H42zM51 43V84h9V43q0-18 11-26H60q-9 7-9 26ZM98 43V84h9V43q0-18-13-26H83q15 8 15 26Z" />
            <path d="M67 32h25M66 66h28M66 75h28" />
            <rect x="72" y="40" width="16" height="20" rx="3" fill="var(--stock)" />
            <path strokeWidth="5" d="M80 48v5" />
          </g>
        )}
      </g>
    </svg>
  );
}

export default function CardAnnouncement({ card, player, onDismiss, onFlip }: {
  card: DrawnCard;
  player?: { name: string; color: string };
  onDismiss: () => void;
  onFlip?: () => void;
}) {
  const hidden = !!card.faceDown;
  const label = cardDeckLabel(card);
  return (
    <GameDialog titleId="drawn-card-title" className={`card-announcement card-announcement--${card.deck}`}
      overlayClassName="card-announcement__backdrop" onDismiss={hidden ? undefined : onDismiss}>
      <p className="card-announcement__player" id="drawn-card-title">
        {player && <span className="card-announcement__player-icon" style={{ backgroundColor: player.color }}
          aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>}
        {player?.name ?? 'A player'} drew {label}
      </p>
      <div className="draw-card" data-revealed={!hidden}>
        <div className="draw-face draw-back" inert={!hidden}>
          <h2>{label}</h2>
          <DeckArt deck={card.deck} />
          {onFlip
            ? <button className="draw-flip" type="button" onClick={onFlip}>Flip</button>
            : <p className="draw-wait">Waiting for {player?.name} to flip</p>}
        </div>
        <div className="draw-face draw-front" inert={hidden}>
          {!hidden && <button className="card-announcement__close" type="button" aria-label="Close card" onClick={onDismiss}>×</button>}
          <h2>{label}</h2>
          <DeckArt deck={card.deck} />
          <p className="draw-message" aria-live="polite">{card.message}</p>
        </div>
      </div>
    </GameDialog>
  );
}
