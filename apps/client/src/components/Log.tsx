import {
  useContext, useRef, useEffect,
} from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import './style/Log.css';
import stateContext from '../internal';

export default function Log() {
  const { state } = useContext(stateContext);
  const reduced = useReducedMotion() ?? false;
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [state.boardState.logs]);

  return (
    <section className="center__room" aria-label="Game activity">
      <h2 className="game-activity__title">Activity</h2>
      <section ref={scrollRef} className="center__log">
        {state.loaded
          ? state.boardState.logs.map((e, i) => (
            <motion.p
              key={i}
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              dangerouslySetInnerHTML={{ __html: e }}
            />
          ))
          : <p>Loading...</p>}
      </section>
    </section>
  );
}
