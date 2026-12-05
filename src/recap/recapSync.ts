import { supabase, isSupabaseConfigured } from '../services/supabase';
import { linkedCardCode } from '../services/account';
import { getDeviceId } from '../services/ouraCard';
import { RECAP_YEAR, REMOTE_KEY, isRecapData, readRecap, recapPhase } from './recapStore';

const SYNCED_AT_KEY = 'greLines_recap_2026_syncedAt';
const SYNC_EVERY_MS = 20 * 60 * 1000;

let running: Promise<boolean> | null = null;

function forgetRemote() {
  try {
    window.localStorage.removeItem(REMOTE_KEY);
    window.localStorage.removeItem(SYNCED_AT_KEY);
  } catch {
    // storage blocked
  }
}

export function recapIsLinked(): boolean {
  return !!linkedCardCode();
}

export function syncRecap(force = false): Promise<boolean> {
  if (running) return running;
  running = (async () => {
    if (recapPhase() === 'over') {
      forgetRemote();
      return false;
    }
    const code = linkedCardCode();
    if (!code) {
      forgetRemote();
      return false;
    }
    if (!isSupabaseConfigured || !supabase) return false;
    try {
      const last = Number(window.localStorage.getItem(SYNCED_AT_KEY) ?? 0);
      if (!force && Date.now() - last < SYNC_EVERY_MS) return false;
      const { data, error } = await supabase.rpc('oura_recap_sync', {
        p_code: code,
        p_device: getDeviceId(),
        p_year: RECAP_YEAR,
        p_data: readRecap(),
      });
      if (error || !data || typeof data !== 'object') return false;
      const others = Object.values(data as Record<string, unknown>).filter(isRecapData);
      window.localStorage.setItem(REMOTE_KEY, JSON.stringify(others));
      window.localStorage.setItem(SYNCED_AT_KEY, String(Date.now()));
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}
