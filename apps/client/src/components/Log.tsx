import {
  memo, useRef, useLayoutEffect,
} from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import './style/Log.css';

const LogEntry = memo(function LogEntry({ html, reduced }: { html: string; reduced: boolean }) {
  return (
    <motion.p
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

export default memo(function Log({ entries, loaded, activitySelected }: {
  entries: string[]; loaded: boolean; activitySelected: boolean;
}) {
  const reduced = useReducedMotion() ?? false;
  const scrollRef = useRef<HTMLElement>(null);

  // On mobile the log has no scroll height until its tab becomes visible.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [activitySelected, entries]);

  return (
    <section className="center__room" aria-label="Game activity">
      <h2 className="game-activity__title">Activity</h2>
      <section ref={scrollRef} className="center__log">
        {loaded
          ? entries.map((html, i) => <LogEntry key={i} html={html} reduced={reduced} />)
          : <p>Loading...</p>}
      </section>
    </section>
  );
});
