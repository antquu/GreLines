import { useEffect, useState } from 'react';
import { RECAP_CLOSES, RECAP_OPENS, recapPhase, type RecapPhase } from './recapStore';

const MAX_TIMER_MS = 2 ** 31 - 1;

export function useRecapPhase(): RecapPhase {
  const [phase, setPhase] = useState(recapPhase);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const next = phase === 'collecting' ? RECAP_OPENS : phase === 'open' ? RECAP_CLOSES : null;
    if (next === null) return;
    const check = () => {
      setPhase(recapPhase());
      setTick(value => value + 1);
    };
    const timer = window.setTimeout(check, Math.min(Math.max(next - Date.now(), 0) + 250, MAX_TIMER_MS));
    const onVisible = () => {
      if (document.visibilityState === 'visible') setPhase(recapPhase());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [phase, tick]);

  return phase;
}
