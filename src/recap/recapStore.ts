export const RECAP_YEAR = 2026;
// midnight in paris (utc+1 in winter)
export const RECAP_OPENS = Date.UTC(2026, 11, 31, 23);
export const RECAP_CLOSES = Date.UTC(2027, 1, 28, 23);

const STORAGE_KEY = 'greLines_recap_2026';
const PREVIEW_KEY = 'greLines_recapPreview';
export const REMOTE_KEY = 'greLines_recap_2026_remote';
const MAX_ENTRIES = 150;
const LOCATION_EVERY_MS = 15 * 60 * 1000;
const LOCATION_GRID = 0.004;

type Count = { n: number };
export type RecapLine = Count & { short: string; long?: string; color?: string; text?: string };
export type RecapStop = Count & { name: string; city?: string };
export type RecapJourney = Count & { from: string; to: string };
export type RecapPlace = Count & { lat: number; lon: number; night: number };

export type RecapData = {
  v: 1;
  startedAt: number;
  opens: number;
  days: string[];
  dayCounts?: Record<string, number>;
  hours: number[];
  weekdays: number[];
  stops: Record<string, RecapStop>;
  lines: Record<string, RecapLine>;
  journeys: Record<string, RecapJourney>;
  rides: Record<string, number>;
  places: Record<string, RecapPlace>;
  guidance: number;
  lastLocationAt: number;
};

function empty(): RecapData {
  return {
    v: 1,
    startedAt: Date.now(),
    opens: 0,
    days: [],
    dayCounts: {},
    hours: Array(24).fill(0),
    weekdays: Array(7).fill(0),
    stops: {},
    lines: {},
    journeys: {},
    rides: {},
    places: {},
    guidance: 0,
    lastLocationAt: 0,
  };
}

export function recapPreview(): boolean {
  try {
    return window.localStorage.getItem(PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
}

export function setRecapPreview(on: boolean) {
  try {
    if (on) window.localStorage.setItem(PREVIEW_KEY, '1');
    else window.localStorage.removeItem(PREVIEW_KEY);
  } catch {
    // storage blocked
  }
}

export type RecapPhase = 'collecting' | 'open' | 'over';

export function recapPhase(now = Date.now()): RecapPhase {
  if (now >= RECAP_CLOSES) return 'over';
  if (now >= RECAP_OPENS) return 'open';
  return 'collecting';
}

export function readRecap(): RecapData | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RecapData;
    return parsed?.v === 1 ? parsed : null;
  } catch {
    return null;
  }
}

export function clearExpiredRecap() {
  if (recapPhase() !== 'over') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(PREVIEW_KEY);
    window.localStorage.removeItem(REMOTE_KEY);
    window.localStorage.removeItem('greLines_recapAnnounced');
  } catch {
  }
}

export function isRecapData(value: unknown): value is RecapData {
  const data = value as RecapData | null;
  return !!data && data.v === 1 && Array.isArray(data.hours) && Array.isArray(data.days) && typeof data.opens === 'number';
}

export function readRemoteRecaps(): RecapData[] {
  try {
    const raw = window.localStorage.getItem(REMOTE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown[]) : [];
    return Array.isArray(parsed) ? parsed.filter(isRecapData) : [];
  } catch {
    return [];
  }
}

function addCounts<T extends Count>(target: Record<string, T>, source: Record<string, T> | undefined) {
  for (const [key, entry] of Object.entries(source ?? {})) {
    const current = target[key];
    if (current) {
      current.n += entry.n;
      if ('night' in entry && 'night' in current) (current as unknown as RecapPlace).night += (entry as unknown as RecapPlace).night;
    } else {
      target[key] = { ...entry };
    }
  }
}

export function mergeRecaps(list: RecapData[]): RecapData | null {
  if (!list.length) return null;
  const total = empty();
  total.startedAt = Math.min(...list.map(data => data.startedAt || Date.now()));
  const days = new Set<string>();
  const dayCounts: Record<string, number> = {};
  for (const data of list) {
    total.opens += data.opens;
    data.days.forEach(day => days.add(day));
    for (const day of data.days) dayCounts[day] = (dayCounts[day] ?? 0) + (data.dayCounts?.[day] ?? 1);
    data.hours.forEach((value, hour) => (total.hours[hour] += value || 0));
    (data.weekdays ?? []).forEach((value, day) => (total.weekdays[day] += value || 0));
    addCounts(total.stops, data.stops);
    addCounts(total.lines, data.lines);
    addCounts(total.journeys, data.journeys);
    addCounts(total.places, data.places);
    for (const [line, count] of Object.entries(data.rides ?? {})) total.rides[line] = (total.rides[line] ?? 0) + count;
    total.guidance += data.guidance || 0;
    total.lastLocationAt = Math.max(total.lastLocationAt, data.lastLocationAt || 0);
  }
  total.days = [...days];
  total.dayCounts = dayCounts;
  return total;
}

function trim<T extends Count>(entries: Record<string, T>) {
  const keys = Object.keys(entries);
  if (keys.length <= MAX_ENTRIES) return;
  keys
    .sort((a, b) => entries[a].n - entries[b].n)
    .slice(0, keys.length - MAX_ENTRIES)
    .forEach(key => delete entries[key]);
}

function update(change: (data: RecapData) => void) {
  if (recapPhase() !== 'collecting') return;
  try {
    const data = readRecap() ?? empty();
    change(data);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
  }
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

let opened = false;

export function recordAppOpen() {
  if (opened) return;
  opened = true;
  update(data => {
    const now = new Date();
    data.opens += 1;
    const day = dayKey(now);
    if (!data.days.includes(day)) data.days.push(day);
    data.dayCounts = { ...(data.dayCounts ?? {}), [day]: (data.dayCounts?.[day] ?? 0) + 1 };
    data.hours[now.getHours()] += 1;
    data.weekdays[now.getDay()] += 1;
  });
}

export function recordStop(stop: { id: string; name: string; city?: string }) {
  if (!stop?.id || !stop.name) return;
  update(data => {
    const entry = data.stops[stop.id] ?? { n: 0, name: stop.name, city: stop.city };
    entry.n += 1;
    entry.name = stop.name;
    data.stops[stop.id] = entry;
    trim(data.stops);
  });
}

export function recordLine(line: { id: string; shortName?: string; longName?: string; color?: string; textColor?: string }) {
  if (!line?.id) return;
  update(data => {
    const entry = data.lines[line.id] ?? { n: 0, short: line.shortName ?? line.id };
    entry.n += 1;
    entry.short = line.shortName ?? entry.short;
    entry.long = line.longName ?? entry.long;
    entry.color = line.color ?? entry.color;
    entry.text = line.textColor ?? entry.text;
    data.lines[line.id] = entry;
    trim(data.lines);
  });
}

export function recordJourneyChoice(from: string, to: string, lines: string[]) {
  if (!from || !to) return;
  update(data => {
    const key = `${from}>${to}`;
    const entry = data.journeys[key] ?? { n: 0, from, to };
    entry.n += 1;
    data.journeys[key] = entry;
    trim(data.journeys);
    for (const line of lines) {
      if (!line || line === '?') continue;
      data.rides[line] = (data.rides[line] ?? 0) + 1;
    }
  });
}

export function recordGuidance() {
  update(data => {
    data.guidance += 1;
  });
}

export function recordLocation(lat: number, lon: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const stored = readRecap();
  if (stored && Date.now() - stored.lastLocationAt < LOCATION_EVERY_MS) return;
  update(data => {
    data.lastLocationAt = Date.now();
    const cellLat = Math.round(lat / LOCATION_GRID) * LOCATION_GRID;
    const cellLon = Math.round(lon / LOCATION_GRID) * LOCATION_GRID;
    const key = `${cellLat.toFixed(3)},${cellLon.toFixed(3)}`;
    const hour = new Date().getHours();
    const entry = data.places[key] ?? { n: 0, lat: cellLat, lon: cellLon, night: 0 };
    entry.n += 1;
    if (hour >= 20 || hour < 8) entry.night += 1;
    data.places[key] = entry;
    trim(data.places);
  });
}
