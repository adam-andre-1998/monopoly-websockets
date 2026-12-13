import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useModalMotion } from './dashboard/useModalMotion';

const controls = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]';

interface GameDialogProps {
  titleId: string;
  children: ReactNode;
  className?: string;
  overlayClassName?: string;
  style?: CSSProperties;
  onDismiss?: () => void;
  reveal?: boolean;
}

export default function GameDialog({
  titleId, children, className = '', overlayClassName = '', style, onDismiss, reveal,
}: GameDialogProps) {
  const content = useRef<HTMLElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const { backdropMotion, modalMotion } = useModalMotion();
  const reduced = useReducedMotion() ?? false;

  useEffect(() => {
    const dialog = content.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismiss.current) {
        event.preventDefault();
        dismiss.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(controls))
        .filter(element => element.getClientRects().length > 0 && element.tabIndex >= 0);
      const first = focusable[0];
      const last = focusable.at(-1);
      const active = document.activeElement;
      if (!first || !dialog.contains(active) || active === dialog || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last ?? dialog : first ?? dialog).focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (previous instanceof HTMLElement && previous.isConnected && !previous.closest('[inert]')) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <motion.div className={`modal__overlay ${overlayClassName}`.trimEnd()} {...backdropMotion}
      onClick={event => {
        if (event.target === event.currentTarget) onDismiss?.();
      }}>
      <motion.section
        ref={content}
        className={`modal__card ${className}`.trimEnd()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={style}
        {...(reveal && !reduced
          ? { initial: { opacity: 0, scale: 0.8, rotateY: 55 }, animate: { opacity: 1, scale: 1, rotateY: 0 } }
          : modalMotion)}
      >
        {children}
      </motion.section>
    </motion.div>
  );
}
