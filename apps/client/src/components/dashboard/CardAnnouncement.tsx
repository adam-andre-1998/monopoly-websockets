import { useContext } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import stateContext from '../../internal';

export default function CardAnnouncement() {
  const { state, playerId, socketFunctions } = useContext(stateContext);
  const card = state.boardState.drawnCards[0];

  return (
    <AnimatePresence>
      {card
        ? (
          <motion.div
            key={card.id}
            className="card-announcement__backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.article
              className={`card-announcement card-announcement--${card.deck}`}
              role="dialog"
              aria-modal="true"
              aria-label={`${card.deck === 'chance' ? 'Chance' : 'Community Chest'} card`}
              initial={{ opacity: 0, scale: 0.65, rotateY: 75, y: 30 }}
              animate={{ opacity: 1, scale: 1, rotateY: 0, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -10 }}
              transition={{ type: 'spring', stiffness: 220, damping: 20 }}
            >
              {state.boardState.currentPlayer.id === playerId && <button
                className="card-announcement__close"
                type="button"
                aria-label="Close card"
                onClick={() => socketFunctions.dismissDrawnCard(card.id)}
              >
                ×
              </button>}
              <p className="card-announcement__deck">
                {card.deck === 'chance' ? 'Chance' : 'Community Chest'}
              </p>
              <div className="card-announcement__illustration" aria-hidden="true">
                {card.deck === 'chance' ? '✦' : '▣'}
              </div>
              <p className="card-announcement__message">{card.message}</p>
            </motion.article>
          </motion.div>
        )
        : null}
    </AnimatePresence>
  );
}
