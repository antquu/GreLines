import { useEffect, useRef, useSyncExternalStore } from 'react';
import { motion, type MotionValue } from 'framer-motion';
import { EllipsisHorizontalIcon, XMarkIcon } from '@heroicons/react/24/solid';
import { CgTrack } from 'react-icons/cg';
import { LineBadge } from './LineBadge';
import type { AllLinesLine } from '../services/allLines';
import { followLine, getFollowedLine, subscribeFollowedLine } from '../services/busTracker';
import type { NearbyLines } from '../hooks/useNearbyLines';
import { isRoundBadge } from '../utils/badgeShape';
import { tx } from '../i18n';

const WIDTH = 48;
const SLOT_WIDTH = 44;
const MAX_LINES = 4;
const OPEN_PADDING = 6;
const ROUND_RADIUS = 24;
// arrondi de la pastille carrée (8) + marge (4) + bordure (2)
const SQUARE_RADIUS = 14;

interface FollowLineButtonProps {
  language: 'fr' | 'en';
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onOpenSheet: () => void;
  nearby: NearbyLines;
  bottom: MotionValue<string>;
  opacity: MotionValue<number>;
  scale: MotionValue<number>;
  pointerEvents?: MotionValue<string>;
}

export function FollowLineButton({
  language,
  isOpen,
  onToggle,
  onClose,
  onOpenSheet,
  nearby,
  bottom,
  opacity,
  scale,
  pointerEvents,
}: FollowLineButtonProps) {
  const text = tx(language === 'fr').followLine;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const { line: followed, vehicles, status } = useSyncExternalStore(subscribeFollowedLine, getFollowedLine);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [isOpen, onClose]);

  const isLoading = nearby.lines === null;
  const around = (nearby.lines ?? []).filter(
    line => !nearby.running || nearby.running.has(line.id.toUpperCase()),
  );
  const shown = around.slice(0, MAX_LINES);
  const overflow = around.length - shown.length;

  const pick = (line: AllLinesLine) => {
    followLine(line);
    onClose();
  };

  const notice = !followed || isOpen ? null
    : status === 'error' ? text.unavailable
    : status === 'ready' && vehicles.length === 0 ? text.noVehicle
    : null;

  return (
    <motion.div
      ref={rootRef}
      style={{ zIndex: 5, bottom, opacity, scale, pointerEvents, transformOrigin: 'right center' }}
      initial={false}
      className="fixed right-4 flex items-center gap-2"
    >
      {notice && (
        <span role="status" className="rounded-full border-2 border-gray-700 bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur">
          {notice}
        </span>
      )}

      <motion.div
        animate={{
          width: isOpen ? WIDTH + SLOT_WIDTH * (shown.length + 1) + OPEN_PADDING : WIDTH,
          borderRadius: followed && !isOpen && !isRoundBadge(followed) ? SQUARE_RADIUS : ROUND_RADIUS,
        }}
        transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
        initial={false}
        className="flex items-center justify-end overflow-hidden border-2 border-gray-700 bg-slate-900/85 shadow-lg backdrop-blur"
        style={{ height: WIDTH }}
      >
        {isOpen && (
          <>
            {shown.map(line => (
              <button
                key={line.id}
                type="button"
                onClick={() => pick(line)}
                aria-label={text.follow(line.shortName)}
                className="flex h-11 flex-shrink-0 items-center justify-center transition active:scale-90"
                style={{ width: SLOT_WIDTH }}
              >
                <LineBadge line={line} size="sm" />
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenSheet}
              aria-label={overflow > 0 ? text.moreLines(overflow) : text.allLines}
              className="flex h-11 flex-shrink-0 items-center justify-center transition active:scale-90"
              style={{ width: SLOT_WIDTH }}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-700 text-sm font-bold text-white">
                {isLoading
                  ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" />
                  : overflow > 0 ? `${overflow}+` : <EllipsisHorizontalIcon className="h-5 w-5" />}
              </span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={followed ? () => followLine(null) : onToggle}
          aria-expanded={followed ? undefined : isOpen}
          aria-label={followed ? text.stopFollowing(followed.shortName) : text.button}
          className="flex flex-shrink-0 items-center justify-center transition active:scale-90"
          style={{ width: WIDTH - 4, height: WIDTH - 4 }}
        >
          {isOpen ? <XMarkIcon className="h-5 w-5 text-white" />
            : followed ? <LineBadge line={followed} size="sm" />
            : <CgTrack className="h-6 w-6 text-white" />}
        </button>
      </motion.div>
    </motion.div>
  );
}
