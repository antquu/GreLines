import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  ArrowUpOnSquareIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SpeakerWaveIcon,
  SpeakerXMarkIcon,
  XMarkIcon,
} from '@heroicons/react/24/solid';
import { LineBadge } from '../components/LineBadge';
import { linkedCardCode, listTrips } from '../services/account';
import { RECAP_YEAR } from './recapStore';
import type { RecapLineView, RecapSummary } from './buildRecap';
import { RecapGlobe } from './RecapGlobe';
import { Confetti, CountUp, GrowBar, JourneyArc, PinDrop, SkyArc, StopPulse, TramRoute, YearDots } from './recapArt';
import { shareRecap } from './shareCard';
import { RecapMusic, recapMusicMuted, rememberRecapMuted } from './recapMusic';

const PHONE_WIDTH = 412;
const PHONE_HEIGHT = 892;
const SLIDE_MS = 9000;
const MIN_VIEW_MS = 3500;
const INTRO_MS = 10500;
const LINE_COLORS = ['#3376B8', '#479A45', '#C20078', '#FFD400', '#F28E1C'];

const TEXT = {
  fr: {
    recap: `Récap ${RECAP_YEAR}`,
    yourYear: `Ton année ${RECAP_YEAR}`,
    introHint: 'Tes lignes, tes arrêts, tes trajets. Voilà ce que tu as fait avec GreLines.',
    opens: (n: number) => (n > 1 ? 'ouvertures de GreLines' : 'ouverture de GreLines'),
    days: (n: number) => `sur ${n} ${n > 1 ? 'jours différents' : 'jour'}.`,
    since: (date: string, tracked: string | null) =>
      tracked ? `Depuis le ${date}. Avant le ${tracked}, estimé d’après ton rythme.` : `Compté depuis le ${date}.`,
    yourLine: 'Ta ligne',
    lineCount: (n: number) => `Ouverte ${n} fois.`,
    topLines: 'Tes lignes les plus vues',
    yourStop: 'Ton arrêt',
    stopCount: (n: number) => `Consulté ${n} fois.`,
    favorite: (name: string) => `Et en favori : ${name}.`,
    yourJourney: 'Ton trajet',
    journeyCount: (n: number) => `Cherché ${n} fois.`,
    mostlyWith: 'Surtout avec la',
    youAre: 'Tu voyages surtout',
    moments: ['la nuit', 'le matin', 'le midi', "l'après-midi", 'le soir'],
    peak: (hour: number) => `Ton heure de pointe : ${hour} h.`,
    yourCorner: 'Ton coin',
    cornerLocal: 'Calculé sur ton téléphone. Rien n’est envoyé.',
    cornerLinked: 'Réuni depuis tes appareils grâce à ta carte OùRA.',
    withCard: 'Avec ta carte OùRA',
    trips: (n: number) => (n > 1 ? 'trajets validés' : 'trajet validé'),
    points: (n: number) => `${n} points gagnés.`,
    guidance: (n: number) => `Et ${n} fois guidé pas à pas.`,
    thanks: `Merci d'avoir voyagé avec GreLines en ${RECAP_YEAR}.`,
    seeYou: `On se retrouve en ${RECAP_YEAR + 1}.`,
    close: 'Fermer',
    previous: 'Précédent',
    next: 'Suivant',
    soundOn: 'Activer le son',
    soundOff: 'Couper le son',
    share: 'Partager',
    sharing: 'Préparation…',
    saved: 'Image enregistrée',
  },
  en: {
    recap: `${RECAP_YEAR} Recap`,
    yourYear: `Your ${RECAP_YEAR}`,
    introHint: 'Your lines, your stops, your trips. Here is what you did with GreLines.',
    opens: (n: number) => (n > 1 ? 'times you opened GreLines' : 'time you opened GreLines'),
    days: (n: number) => `over ${n} ${n > 1 ? 'different days' : 'day'}.`,
    since: (date: string, tracked: string | null) =>
      tracked ? `Since ${date}. Before ${tracked}, estimated from your pace.` : `Counted since ${date}.`,
    yourLine: 'Your line',
    lineCount: (n: number) => `Opened ${n} times.`,
    topLines: 'Your most viewed lines',
    yourStop: 'Your stop',
    stopCount: (n: number) => `Checked ${n} times.`,
    favorite: (name: string) => `And in your favourites: ${name}.`,
    yourJourney: 'Your trip',
    journeyCount: (n: number) => `Searched ${n} times.`,
    mostlyWith: 'Mostly on',
    youAre: 'You mostly travel',
    moments: ['at night', 'in the morning', 'at lunchtime', 'in the afternoon', 'in the evening'],
    peak: (hour: number) => `Your rush hour: ${hour}:00.`,
    yourCorner: 'Your corner',
    cornerLocal: 'Worked out on your phone. Nothing is sent.',
    cornerLinked: 'Gathered from your devices with your OùRA card.',
    withCard: 'With your OùRA card',
    trips: (n: number) => (n > 1 ? 'trips validated' : 'trip validated'),
    points: (n: number) => `${n} points earned.`,
    guidance: (n: number) => `And guided step by step ${n} times.`,
    thanks: `Thanks for travelling with GreLines in ${RECAP_YEAR}.`,
    seeYou: `See you in ${RECAP_YEAR + 1}.`,
    close: 'Close',
    previous: 'Previous',
    next: 'Next',
    soundOn: 'Turn sound on',
    soundOff: 'Turn sound off',
    share: 'Share',
    sharing: 'Preparing…',
    saved: 'Image saved',
  },
};

type Slide = { key: string; background: string; color: string; duration?: number; body: ReactNode };

const SKIES = [
  { background: '#0b1026', color: '#ffffff' },
  { background: '#ffe2c2', color: '#0a0a0a' },
  { background: '#cfe8ff', color: '#0a0a0a' },
  { background: '#ffeaa8', color: '#0a0a0a' },
  { background: '#1d1a3a', color: '#ffffff' },
];

function moment(hour: number): number {
  if (hour >= 5 && hour < 11) return 1;
  if (hour >= 11 && hour < 14) return 2;
  if (hour >= 14 && hour < 18) return 3;
  if (hour >= 18 && hour < 23) return 4;
  return 0;
}

function phoneScale(): number | null {
  if (typeof window === 'undefined' || window.innerWidth < 768) return null;
  return Math.min(1.15, (window.innerHeight * 0.94) / PHONE_HEIGHT, (window.innerWidth - 160) / PHONE_WIDTH);
}

function usePhoneScale(): number | null {
  const [scale, setScale] = useState(phoneScale);
  useEffect(() => {
    const update = () => setScale(phoneScale());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return scale;
}

function hex(color: string | undefined, fallback: string): string {
  return color ? `#${color.replace('#', '')}` : fallback;
}

function Rise({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function GlMark() {
  const mask = 'url(/assets/recap/gl-mark.png) center / contain no-repeat';
  return (
    <span
      role="img"
      aria-label="GreLines"
      className="mb-5 block h-11 w-11"
      style={{ backgroundColor: 'currentColor', mask, WebkitMask: mask }}
    />
  );
}

function badge(line: RecapLineView) {
  return { id: line.id, shortName: line.shortName, color: line.color, textColor: line.textColor };
}

export function RecapStories({
  summary,
  language,
  onClose,
}: {
  summary: RecapSummary;
  language: 'fr' | 'en';
  onClose: () => void;
}) {
  const text = TEXT[language];
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [trips, setTrips] = useState<{ count: number; points: number } | null>(null);
  const [soundOn, setSoundOn] = useState(() => !recapMusicMuted());
  const [shareState, setShareState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const musicRef = useRef<RecapMusic | null>(null);
  const pressRef = useRef(0);
  const linked = summary.synced || !!linkedCardCode();
  const fit = usePhoneScale();

  useEffect(() => {
    const code = linkedCardCode();
    if (!code) return;
    let cancelled = false;
    listTrips(code, 200).then(list => {
      if (cancelled) return;
      const year = list.filter(trip => new Date(trip.startedAt ?? trip.createdAt).getFullYear() === RECAP_YEAR);
      if (year.length) setTrips({ count: year.length, points: year.reduce((sum, trip) => sum + (trip.points || 0), 0) });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const music = () => {
    if (!musicRef.current) musicRef.current = new RecapMusic();
    return musicRef.current;
  };

  useEffect(() => {
    if (soundOn) {
      music()
        .start()
        .then(ok => {
          if (!ok) setSoundOn(false);
        });
    }
    const onVisibility = () => {
      const current = musicRef.current;
      if (!current) return;
      if (document.hidden) current.stop(0.2);
      else if (!recapMusicMuted()) current.start();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      musicRef.current?.dispose();
      musicRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSound = () => {
    if (soundOn) {
      musicRef.current?.stop();
      setSoundOn(false);
      rememberRecapMuted(true);
      return;
    }
    setSoundOn(true);
    rememberRecapMuted(false);
    music()
      .start()
      .then(ok => {
        if (!ok) setSoundOn(false);
      });
  };

  const share = async () => {
    if (shareState === 'busy') return;
    setPaused(true);
    setShareState('busy');
    const result = await shareRecap(summary, language);
    setPaused(false);
    setShareState(result === 'downloaded' ? 'saved' : 'idle');
    if (result === 'downloaded') window.setTimeout(() => setShareState('idle'), 2400);
  };

  const slides = useMemo<Slide[]>(() => {
    const list: Slide[] = [];
    const dateLabel = (time: number) => new Date(time).toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long' });
    const since = dateLabel(summary.startedAt);
    const tracked = summary.trackedFrom && summary.estimatedDays.length ? dateLabel(summary.trackedFrom) : null;
    const mark = (delay = 0) => (
      <Rise delay={delay}>
        <GlMark />
      </Rise>
    );
    const overline = (soft: string) => (
      <Rise>
        <p className="text-[0.9375rem] font-medium" style={{ color: soft }}>{text.recap}</p>
      </Rise>
    );
    const colors = summary.topLines.map(line => hex(line.color, '#ffffff'));

    list.push({
      key: 'intro',
      background: '#000000',
      color: '#ffffff',
      duration: INTRO_MS,
      body: (
        <div className="flex h-full flex-col justify-between">
          <span />
          <div>
            {mark(3.4)}
            <Rise delay={3.6}>
              <p role="heading" aria-level={2} className="text-[2.75rem] font-semibold leading-[1.05] tracking-[-0.02em]">{text.yourYear}</p>
            </Rise>
            <Rise delay={4.2}>
              <p className="mt-4 text-[1.0625rem] leading-relaxed" style={{ color: '#a3a3a3' }}>{text.introHint}</p>
            </Rise>
          </div>
        </div>
      ),
    });

    list.push({
      key: 'usage',
      background: '#f5f5f5',
      color: '#0a0a0a',
      body: (
        <div className="flex h-full flex-col justify-between">
          {overline('#525252')}
          <div>
            {mark()}
            <Rise delay={0.1}>
              <p className="text-[6rem] font-semibold leading-none tracking-[-0.04em] tabular-nums">
                <CountUp to={summary.opens} duration={2.2} delay={0.3} />
              </p>
            </Rise>
            <Rise delay={0.4}>
              <p className="mt-3 text-[1.75rem] font-semibold leading-tight tracking-[-0.01em]">{text.opens(summary.opens)}</p>
              <p className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-[-0.01em]" style={{ color: '#737373' }}>{text.days(summary.days)}</p>
            </Rise>
            <div className="mt-8">
              <YearDots days={summary.activeDays} estimated={summary.estimatedDays} year={RECAP_YEAR} ink="#0a0a0a" />
            </div>
          </div>
          <Rise delay={0.9}>
            <p className="text-[0.9375rem]" style={{ color: '#525252' }}>{text.since(since, tracked)}</p>
          </Rise>
        </div>
      ),
    });

    const top = summary.topLines[0];
    if (top) {
      const ink = hex(top.textColor, '#ffffff');
      list.push({
        key: 'line',
        background: hex(top.color, '#0a0a0a'),
        color: ink,
        body: (
          <div className="flex h-full flex-col justify-between">
            <Rise>
              <p className="text-[0.9375rem] font-medium opacity-75">{text.recap}</p>
            </Rise>
            <div>
              {mark()}
              <Rise delay={0.1}>
                <p className="text-[2rem] font-semibold tracking-[-0.01em]">{text.yourLine}</p>
              </Rise>
              <motion.div
                initial={{ scale: 0.4, opacity: 0, rotate: -8 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 200, damping: 14, delay: 0.5 }}
                className="my-6 h-[146px] origin-left"
              >
                <div className="inline-block origin-top-left scale-[2.6] rounded-[14px] bg-white/95 p-1 shadow-xl">
                  <LineBadge line={badge(top)} size="lg" />
                </div>
              </motion.div>
              <Rise delay={0.9}>
                {top.longName && <p className="text-[1.375rem] font-semibold leading-snug">{top.longName}</p>}
                <p className="mt-2 text-[1.0625rem] opacity-80">{text.lineCount(top.count)}</p>
              </Rise>
            </div>
            <TramRoute ink={ink} />
          </div>
        ),
      });
    }

    if (summary.topLines.length >= 3) {
      const max = Math.max(...summary.topLines.map(line => line.count), 1);
      list.push({
        key: 'lines',
        background: '#0a0a0a',
        color: '#ffffff',
        body: (
          <div className="flex h-full flex-col">
            {overline('#a3a3a3')}
            <div className="mt-8">{mark()}</div>
            <Rise delay={0.1}>
              <p role="heading" aria-level={2} className="text-[2rem] font-semibold leading-tight tracking-[-0.01em]">{text.topLines}</p>
            </Rise>
            <div className="mt-8 space-y-5">
              {summary.topLines.map((line, rank) => (
                <Rise key={line.id} delay={0.4 + rank * 0.35}>
                  <div className="flex items-center gap-4">
                    <span className="w-5 text-[1.0625rem] font-semibold" style={{ color: '#737373' }}>{rank + 1}</span>
                    <LineBadge line={badge(line)} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-3">
                        <span className="min-w-0 flex-1 truncate text-[1.0625rem] font-semibold">{line.longName ?? line.shortName}</span>
                        <span className="text-[0.9375rem] tabular-nums" style={{ color: '#a3a3a3' }}>{line.count}</span>
                      </span>
                      <span className="mt-2 block">
                        <GrowBar ratio={line.count / max} color={hex(line.color, '#ffffff')} delay={0.6 + rank * 0.35} />
                      </span>
                    </span>
                  </div>
                </Rise>
              ))}
            </div>
          </div>
        ),
      });
    }

    if (summary.topStop) {
      list.push({
        key: 'stop',
        background: '#ffffff',
        color: '#0a0a0a',
        body: (
          <div className="flex h-full flex-col justify-between">
            {overline('#525252')}
            <div className="flex justify-center">
              <StopPulse ink="#0a0a0a" />
            </div>
            <div>
              {mark(0.4)}
              <Rise delay={0.6}>
                <p className="text-[2rem] font-semibold tracking-[-0.01em]" style={{ color: '#737373' }}>{text.yourStop}</p>
              </Rise>
              <Rise delay={0.9}>
                <p className="mt-3 text-[3rem] font-semibold leading-[1.05] tracking-[-0.02em]">{summary.topStop.name}</p>
              </Rise>
              <Rise delay={1.3}>
                <p className="mt-5 text-[1.0625rem]" style={{ color: '#525252' }}>{text.stopCount(summary.topStop.count)}</p>
                {summary.favoriteStop && summary.favoriteStop !== summary.topStop.name && (
                  <p className="mt-1 text-[1.0625rem]" style={{ color: '#525252' }}>{text.favorite(summary.favoriteStop)}</p>
                )}
              </Rise>
            </div>
          </div>
        ),
      });
    }

    if (summary.journey) {
      list.push({
        key: 'journey',
        background: '#0a0a0a',
        color: '#ffffff',
        body: (
          <div className="flex h-full flex-col justify-between">
            {overline('#a3a3a3')}
            <JourneyArc ink="#ffffff" accent={hex(summary.rideLine?.color, colors[0] ?? '#FFD400')} />
            <div>
              {mark()}
              <Rise delay={0.2}>
                <p className="text-[2rem] font-semibold tracking-[-0.01em]" style={{ color: '#a3a3a3' }}>{text.yourJourney}</p>
              </Rise>
              <div className="mt-5">
                <Rise delay={0.6}>
                  <div className="flex gap-4">
                    <span className="mt-[11px] h-3 w-3 shrink-0 rounded-full border-[3px] border-white" />
                    <p className="min-w-0 text-[1.75rem] font-semibold leading-tight tracking-[-0.01em]">{summary.journey.from}</p>
                  </div>
                </Rise>
                <motion.span
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ duration: 0.9, delay: 1 }}
                  className="my-1 ml-[4.5px] block h-8 w-[3px] origin-top rounded-full bg-white/40"
                />
                <Rise delay={1.5}>
                  <div className="flex gap-4">
                    <span className="mt-[11px] h-3 w-3 shrink-0 rounded-full bg-white" />
                    <p className="min-w-0 text-[1.75rem] font-semibold leading-tight tracking-[-0.01em]">{summary.journey.to}</p>
                  </div>
                </Rise>
              </div>
              <Rise delay={2}>
                <p className="mt-6 text-[1.0625rem]" style={{ color: '#a3a3a3' }}>{text.journeyCount(summary.journey.count)}</p>
                {summary.rideLine && (
                  <div className="mt-4 flex items-center gap-3">
                    <span className="text-[1.0625rem]">{text.mostlyWith}</span>
                    <LineBadge line={badge(summary.rideLine)} size="sm" />
                  </div>
                )}
              </Rise>
            </div>
          </div>
        ),
      });
    }

    if (summary.peakHour !== null) {
      const max = Math.max(...summary.hours, 1);
      const sky = SKIES[moment(summary.peakHour)];
      const soft = sky.color === '#ffffff' ? '#a3a3a3' : '#525252';
      list.push({
        key: 'hours',
        background: sky.background,
        color: sky.color,
        body: (
          <div className="flex h-full flex-col justify-between">
            {overline(soft)}
            <SkyArc hour={summary.peakHour} ink={sky.color} />
            <div>
              {mark(0.1)}
              <Rise delay={0.3}>
                <p className="text-[2rem] font-semibold leading-tight tracking-[-0.01em]" style={{ color: soft }}>{text.youAre}</p>
                <p className="text-[3rem] font-semibold leading-[1.05] tracking-[-0.02em]">{text.moments[moment(summary.peakHour)]}</p>
              </Rise>
              <div className="mt-8 flex h-28 items-end gap-[3px]">
                {summary.hours.map((value, hour) => (
                  <motion.span
                    key={hour}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{ duration: 0.8, delay: 0.8 + hour * 0.05, ease: [0.22, 1, 0.36, 1] }}
                    className="flex-1 origin-bottom rounded-t-[3px]"
                    style={{
                      height: `${Math.max(4, (value / max) * 100)}%`,
                      backgroundColor: sky.color,
                      opacity: hour === summary.peakHour ? 1 : 0.25,
                    }}
                  />
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[0.75rem]" style={{ color: soft }}>
                <span>0 h</span>
                <span>6 h</span>
                <span>12 h</span>
                <span>18 h</span>
                <span>23 h</span>
              </div>
              <Rise delay={2.2}>
                <p className="mt-5 text-[1.0625rem]" style={{ color: soft }}>{text.peak(summary.peakHour)}</p>
              </Rise>
            </div>
          </div>
        ),
      });
    }

    if (summary.corner) {
      list.push({
        key: 'corner',
        background: '#0a0a0a',
        color: '#ffffff',
        body: (
          <div className="flex h-full flex-col justify-between">
            {overline('#a3a3a3')}
            <PinDrop ink="#ffffff" accent={colors[0] ?? '#FFD400'} />
            <div>
              {mark(0.7)}
              <Rise delay={0.9}>
                <p className="text-[2rem] font-semibold tracking-[-0.01em]" style={{ color: '#a3a3a3' }}>{text.yourCorner}</p>
              </Rise>
              <Rise delay={1.2}>
                <p className="mt-3 text-[3rem] font-semibold leading-[1.05] tracking-[-0.02em]">{summary.corner}</p>
              </Rise>
            </div>
            <Rise delay={1.6}>
              <p className="text-[0.9375rem]" style={{ color: '#737373' }}>{linked ? text.cornerLinked : text.cornerLocal}</p>
            </Rise>
          </div>
        ),
      });
    }

    if (trips) {
      list.push({
        key: 'oura',
        background: '#f5f5f5',
        color: '#0a0a0a',
        body: (
          <div className="flex h-full flex-col justify-between">
            {overline('#525252')}
            <div>
              {mark()}
              <Rise delay={0.1}>
                <p className="text-[2rem] font-semibold tracking-[-0.01em]" style={{ color: '#737373' }}>{text.withCard}</p>
              </Rise>
              <Rise delay={0.3}>
                <p className="mt-2 text-[6rem] font-semibold leading-none tracking-[-0.04em] tabular-nums">
                  <CountUp to={trips.count} delay={0.4} />
                </p>
                <p className="mt-3 text-[1.75rem] font-semibold leading-tight">{text.trips(trips.count)}</p>
              </Rise>
              <Rise delay={0.9}>
                {trips.points > 0 && <p className="mt-4 text-[1.0625rem]" style={{ color: '#525252' }}>{text.points(trips.points)}</p>}
                {summary.guidance > 0 && <p className="mt-1 text-[1.0625rem]" style={{ color: '#525252' }}>{text.guidance(summary.guidance)}</p>}
              </Rise>
            </div>
            <span />
          </div>
        ),
      });
    }

    list.push({
      key: 'outro',
      background: '#000000',
      color: '#ffffff',
      body: (
        <div className="flex h-full flex-col justify-between">
          <Confetti colors={colors.length ? colors : LINE_COLORS} />
          <span />
          <div className="relative">
            {mark(0.1)}
            <Rise delay={0.3}>
              <p className="text-[2.25rem] font-semibold leading-[1.1] tracking-[-0.02em]">{text.thanks}</p>
            </Rise>
            <Rise delay={0.7}>
              <p className="mt-4 text-[1.0625rem]" style={{ color: '#a3a3a3' }}>{text.seeYou}</p>
            </Rise>
          </div>
          <span />
        </div>
      ),
    });
    return list;
  }, [summary, trips, text, language, linked]);

  const last = slides.length - 1;
  const go = useCallback((step: number) => {
    setIndex(current => Math.max(0, Math.min(last, current + step)));
    setProgress(0);
  }, [last]);

  const progressRef = useRef(0);

  useEffect(() => {
    progressRef.current = 0;
  }, [index]);

  const duration = slides[index]?.duration ?? SLIDE_MS;
  const locked = index !== last && progress * duration < MIN_VIEW_MS;

  const next = useCallback(() => {
    if (progressRef.current * duration < MIN_VIEW_MS) return;
    go(1);
  }, [go, duration]);

  useEffect(() => {
    if (paused || index === last) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      progressRef.current += (now - previous) / duration;
      previous = now;
      if (progressRef.current >= 1) {
        go(1);
        return;
      }
      setProgress(progressRef.current);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [paused, index, last, go, duration]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') next();
      if (event.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, next, onClose]);

  const slide = slides[index];
  const chip = `${slide.color}1f`;

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/85 md:backdrop-blur-sm"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={text.recap}
    >
      <button
        type="button"
        onClick={() => go(-1)}
        disabled={index === 0}
        aria-label={text.previous}
        className="mr-6 hidden h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-25 md:flex"
      >
        <ChevronLeftIcon className="h-5 w-5" />
      </button>

      <div
        className="relative flex-shrink-0"
        style={fit ? { width: PHONE_WIDTH * fit, height: PHONE_HEIGHT * fit } : { width: '100%', height: '100dvh' }}
      >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
        className={`absolute left-0 top-0 select-none overflow-hidden ${fit ? 'rounded-[34px] shadow-2xl' : 'h-full w-full'}`}
        style={{
          backgroundColor: slide.background,
          color: slide.color,
          transition: 'background-color 600ms ease',
          ...(fit ? { width: PHONE_WIDTH, height: PHONE_HEIGHT, scale: fit, transformOrigin: '0 0' } : {}),
        }}
        onPointerDown={event => {
          if ((event.target as HTMLElement).closest('button')) return;
          pressRef.current = performance.now();
          setPaused(true);
        }}
        onPointerUp={event => {
          if ((event.target as HTMLElement).closest('button')) return;
          setPaused(false);
          if (performance.now() - pressRef.current > 250) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX - rect.left < rect.width * 0.33) go(-1);
          else next();
        }}
        onPointerLeave={() => setPaused(false)}
      >
        {slide.key === 'intro' && <RecapGlobe paused={paused} />}

        <div className="absolute inset-x-0 top-0 z-10 px-3 pt-[calc(env(safe-area-inset-top)+12px)]">
          <div className="flex gap-1">
            {slides.map((entry, position) => (
              <span key={entry.key} className="h-[3px] flex-1 overflow-hidden rounded-full" style={{ backgroundColor: `${slide.color}33` }}>
                <span
                  className="block h-full rounded-full"
                  style={{
                    backgroundColor: slide.color,
                    width: `${(position < index ? 1 : position === index ? progress : 0) * 100}%`,
                  }}
                />
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-end">
            <button
              type="button"
              onClick={onClose}
              aria-label={text.close}
              className="flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-black/10"
            >
              <XMarkIcon className="h-6 w-6" />
            </button>
          </div>
        </div>

        <div key={slide.key} className="absolute inset-0 px-7 pb-[calc(env(safe-area-inset-bottom)+104px)] pt-[calc(env(safe-area-inset-top)+80px)]">
          {slide.body}
        </div>

        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-3 px-6 pb-[calc(env(safe-area-inset-bottom)+24px)]">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundOn ? text.soundOff : text.soundOn}
            aria-pressed={soundOn}
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full transition active:scale-95"
            style={{ backgroundColor: chip }}
          >
            {soundOn ? <SpeakerWaveIcon className="h-5 w-5" /> : <SpeakerXMarkIcon className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={share}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-[1.0625rem] font-semibold transition active:scale-[0.98]"
            style={index === last ? { backgroundColor: '#ffffff', color: '#000000' } : { backgroundColor: chip }}
          >
            <ArrowUpOnSquareIcon className="h-5 w-5" />
            {shareState === 'busy' ? text.sharing : shareState === 'saved' ? text.saved : text.share}
          </button>
          {index === last && (
            <button
              type="button"
              onClick={onClose}
              className="h-12 flex-shrink-0 rounded-full px-5 text-[1.0625rem] font-semibold transition active:scale-[0.98]"
              style={{ backgroundColor: chip }}
            >
              {text.close}
            </button>
          )}
        </div>
      </motion.div>
      </div>

      <button
        type="button"
        onClick={next}
        disabled={index === last || locked}
        aria-label={text.next}
        className="ml-6 hidden h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-25 md:flex"
      >
        <ChevronRightIcon className="h-5 w-5" />
      </button>
    </motion.div>,
    document.body,
  );
}
