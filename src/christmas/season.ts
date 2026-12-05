import { usePerfSettings } from '../hooks/usePerfSettings';

const FORCE_KEY = 'greLines_christmasPreview';

export function isChristmasSeason(date = new Date()): boolean {
  try {
    if (window.localStorage.getItem(FORCE_KEY) === '1') return true;
  } catch {
  }
  const month = date.getMonth();
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 6);
}

export function useChristmas(): { active: boolean; animated: boolean } {
  const { settings } = usePerfSettings();
  const active = settings.christmasTheme && isChristmasSeason();
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return { active, animated: active && settings.animations && !reduced };
}
