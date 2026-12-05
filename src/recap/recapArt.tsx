import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';

const EASE = [0.22, 1, 0.36, 1] as const;

export function CountUp({ to, duration = 1.8, delay = 0.2 }: { to: number; duration?: number; delay?: number }) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let frame = 0;
    const start = performance.now() + delay * 1000;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / (duration * 1000)));
      setValue(Math.round(to * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, duration, delay]);
  return <>{value}</>;
}

function parseDay(key: string): Date | null {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function dayIndexes(days: string[], year: number): Set<number> {
  const set = new Set<number>();
  for (const key of days) {
    const date = parseDay(key);
    if (date && date.getFullYear() === year) set.add(Math.round((date.getTime() - new Date(year, 0, 1).getTime()) / 86400000));
  }
  return set;
}

export function YearDots({ days, estimated = [], year, ink }: { days: string[]; estimated?: string[]; year: number; ink: string }) {
  const active = useMemo(() => dayIndexes(days, year), [days, year]);
  const guessed = useMemo(() => dayIndexes(estimated, year), [estimated, year]);
  const offset = (new Date(year, 0, 1).getDay() + 6) % 7;
  const weeks = 53;
  return (
    <div className="grid grid-flow-col gap-[3px]" style={{ gridTemplateRows: 'repeat(7, minmax(0, 1fr))', gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
      {Array.from({ length: weeks * 7 }, (_, cell) => {
        const day = cell - offset;
        const on = active.has(day);
        const week = Math.floor(cell / 7);
        return (
          <motion.span
            key={cell}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: day < 0 || day > 365 ? 0 : 1, scale: 1 }}
            transition={{ duration: 0.35, delay: 0.5 + week * 0.035 }}
            className="aspect-square rounded-[2px]"
            style={{ backgroundColor: on ? (guessed.has(day) ? `${ink}80` : ink) : `${ink}1f` }}
          />
        );
      })}
    </div>
  );
}

const ROUTE: Array<[number, number]> = [
  [-10, 150], [40, 150], [70, 120], [120, 120], [150, 80], [210, 80], [240, 110], [300, 110], [330, 60], [380, 60],
];

export function TramRoute({ ink }: { ink: string }) {
  const path = ROUTE.map(([x, y], index) => `${index ? 'L' : 'M'}${x} ${y}`).join(' ');
  const stations = [ROUTE[1], ROUTE[3], ROUTE[5], ROUTE[7], ROUTE[9]];
  return (
    <svg viewBox="0 0 370 190" className="w-full overflow-visible" aria-hidden>
      <motion.path
        d={path}
        fill="none"
        stroke={ink}
        strokeOpacity={0.35}
        strokeWidth={10}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 2.4, ease: EASE, delay: 0.3 }}
      />
      {stations.map(([x, y], index) => (
        <motion.circle
          key={index}
          cx={x}
          cy={y}
          r={9}
          fill="#ffffff"
          stroke={ink}
          strokeWidth={4}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 380, damping: 16, delay: 0.5 + index * 0.4 }}
          style={{ transformOrigin: `${x}px ${y}px` }}
        />
      ))}
      <motion.g
        initial={{ x: ROUTE[0][0], y: ROUTE[0][1] }}
        animate={{ x: ROUTE.map(point => point[0]), y: ROUTE.map(point => point[1]) }}
        transition={{ duration: 5.5, ease: 'easeInOut', delay: 1, repeat: Infinity, repeatDelay: 1.2 }}
      >
        <rect x={-18} y={-11} width={36} height={22} rx={8} fill={ink} />
        <rect x={-12} y={-6} width={9} height={7} rx={2} fill="#ffffff" opacity={0.85} />
        <rect x={3} y={-6} width={9} height={7} rx={2} fill="#ffffff" opacity={0.85} />
      </motion.g>
    </svg>
  );
}

export function GrowBar({ ratio, color, delay }: { ratio: number; color: string; delay: number }) {
  return (
    <span className="block h-2 w-full overflow-hidden rounded-full bg-white/10">
      <motion.span
        className="block h-full origin-left rounded-full"
        style={{ backgroundColor: color }}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: Math.max(0.04, ratio) }}
        transition={{ duration: 1.4, ease: EASE, delay }}
      />
    </span>
  );
}

export function StopPulse({ ink }: { ink: string }) {
  return (
    <div className="relative h-40 w-40" aria-hidden>
      {[0, 1, 2].map(index => (
        <motion.span
          key={index}
          className="absolute inset-0 rounded-full border-2"
          style={{ borderColor: ink }}
          initial={{ scale: 0.25, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 0 }}
          transition={{ duration: 2.6, repeat: Infinity, delay: index * 0.85, ease: 'easeOut' }}
        />
      ))}
      <motion.span
        className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-[6px] bg-white"
        style={{ borderColor: ink }}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 14, delay: 0.2 }}
      />
    </div>
  );
}

export function JourneyArc({ ink, accent }: { ink: string; accent: string }) {
  const d = 'M24 150 C 90 150, 80 40, 180 40 S 290 120, 336 30';
  return (
    <svg viewBox="0 0 360 180" className="w-full overflow-visible" aria-hidden>
      <motion.path
        d={d}
        fill="none"
        stroke={ink}
        strokeOpacity={0.25}
        strokeWidth={4}
        strokeDasharray="2 10"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.6, ease: EASE, delay: 0.2 }}
      />
      <motion.path
        d={d}
        fill="none"
        stroke={accent}
        strokeWidth={6}
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 3.2, ease: 'easeInOut', delay: 1 }}
      />
      <circle cx={24} cy={150} r={9} fill="none" stroke={ink} strokeWidth={4} />
      <motion.circle
        cx={336}
        cy={30}
        r={10}
        fill={ink}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 12, delay: 4.1 }}
        style={{ transformOrigin: '336px 30px' }}
      />
    </svg>
  );
}

export function SkyArc({ hour, ink }: { hour: number; ink: string }) {
  const day = hour >= 6 && hour < 20;
  const t = day ? (hour - 6) / 14 : ((hour + 4) % 24) / 10;
  const angle = Math.PI * (1 - t);
  const x = 180 + Math.cos(angle) * 150;
  const y = 170 - Math.sin(angle) * 140;
  return (
    <svg viewBox="0 0 360 190" className="w-full overflow-visible" aria-hidden>
      <path d="M30 170 A150 140 0 0 1 330 170" fill="none" stroke={ink} strokeOpacity={0.2} strokeWidth={3} strokeDasharray="4 8" />
      <line x1={10} y1={170} x2={350} y2={170} stroke={ink} strokeOpacity={0.25} strokeWidth={2} />
      <motion.g
        initial={{ x: 30, y: 170, opacity: 0 }}
        animate={{ x, y, opacity: 1 }}
        transition={{ duration: 2.4, ease: EASE, delay: 0.4 }}
      >
        {day ? (
          <>
            <motion.circle r={30} fill="#FFD400" opacity={0.25} animate={{ scale: [1, 1.25, 1] }} transition={{ duration: 2.8, repeat: Infinity }} />
            <circle r={18} fill="#FFD400" />
          </>
        ) : (
          <>
            <circle r={18} fill="#f5f5f5" />
            <circle r={18} cx={8} cy={-6} fill="#1b1f3b" />
          </>
        )}
      </motion.g>
    </svg>
  );
}

export function PinDrop({ ink, accent }: { ink: string; accent: string }) {
  return (
    <div className="relative h-44 w-full overflow-hidden rounded-3xl" style={{ backgroundColor: `${ink}0d` }} aria-hidden>
      <motion.svg
        viewBox="0 0 400 200"
        className="absolute inset-0 h-full w-full"
        initial={{ x: -20 }}
        animate={{ x: 20 }}
        transition={{ duration: 9, ease: 'linear' }}
      >
        {[30, 85, 140, 175].map(y => (
          <line key={`h${y}`} x1={-40} y1={y} x2={440} y2={y + 12} stroke={ink} strokeOpacity={0.18} strokeWidth={6} strokeLinecap="round" />
        ))}
        {[40, 120, 210, 300, 370].map(x => (
          <line key={`v${x}`} x1={x} y1={-20} x2={x - 30} y2={220} stroke={ink} strokeOpacity={0.12} strokeWidth={4} strokeLinecap="round" />
        ))}
      </motion.svg>
      <motion.div
        className="absolute left-1/2 top-1/2 -translate-x-1/2"
        initial={{ y: -160, opacity: 0 }}
        animate={{ y: -34, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 13, delay: 0.5 }}
      >
        <svg width="44" height="56" viewBox="0 0 44 56">
          <path d="M22 54s20-18.6 20-32A20 20 0 0 0 2 22c0 13.4 20 32 20 32z" fill={accent} />
          <circle cx="22" cy="22" r="8" fill="#ffffff" />
        </svg>
      </motion.div>
    </div>
  );
}

export function Confetti({ colors }: { colors: string[] }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 34 }, (_, index) => ({
        left: (index * 37) % 100,
        delay: (index % 9) * 0.35,
        duration: 3.6 + (index % 5) * 0.5,
        rotate: (index % 2 ? 1 : -1) * (180 + index * 20),
        color: colors[index % colors.length],
        wide: index % 3 === 0,
      })),
    [colors],
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {pieces.map((piece, index) => (
        <motion.span
          key={index}
          className={`absolute top-0 block rounded-[2px] ${piece.wide ? 'h-2 w-4' : 'h-3 w-2'}`}
          style={{ left: `${piece.left}%`, backgroundColor: piece.color }}
          initial={{ y: -30, rotate: 0, opacity: 0 }}
          animate={{ y: 900, rotate: piece.rotate, opacity: [0, 1, 1, 0] }}
          transition={{ duration: piece.duration, delay: piece.delay, repeat: Infinity, ease: 'linear' }}
        />
      ))}
    </div>
  );
}
