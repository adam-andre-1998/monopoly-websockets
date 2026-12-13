import { useContext } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import stateContext from '../../internal';
import { useModalMotion } from './useModalMotion';

const ordinalSuffixes: Partial<Record<number, string>> = { 1: 'st', 2: 'nd', 3: 'rd' };

const ordinal = (place: number): string => {
  const lastTwo = place % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : ordinalSuffixes[place % 10] ?? 'th';
  return `${place}${suffix}`;
};

export default function WinnerBanner() {
  const { state } = useContext(stateContext);
  const { backdropMotion, modalMotion } = useModalMotion();
  const { winner, finishedPlayers } = state.boardState;
  const standings = winner
    ? [winner, ...Object.values(finishedPlayers).reverse()
      .sort((a, b) => (a.place ?? Infinity) - (b.place ?? Infinity))]
    : [];

  return (
    <AnimatePresence>
      {state.loaded && winner
        ? (
          <motion.div key="winner-modal" className="modal__overlay winner-overlay" {...backdropMotion}>
            <motion.div className="modal__card opening-roll" role="dialog" aria-modal="true" aria-labelledby="standings-title" {...modalMotion}>
              <h2 id="standings-title">Final standings</h2>
              <ol className="opening-roll__results winner-standings">
                {standings.map((player, index) => (
                  <li key={index}>
                    <span>{ordinal(player.place ?? index + 1)}{index === 0 && ' · Winner'}</span>
                    <strong>{player.name}</strong>
                  </li>
                ))}
              </ol>
            </motion.div>
          </motion.div>
        )
        : null}
    </AnimatePresence>
  );
}
