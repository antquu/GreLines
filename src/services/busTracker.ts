// Véhicules en direct : données de Bus Tracker, un projet libre de Kevin Biojout (GPL-3.0).
// https://github.com/kevinbioj/bus-tracker-2, à travers le relais api/bustracker.js
import type { AllLinesLine } from './allLines';

export const BUS_TRACKER_URL = 'https://bus-tracker.fr';
export const BUS_TRACKER_REPO_URL = 'https://github.com/kevinbioj/bus-tracker-2';

export const POLL_MS = 10_000;

export interface LiveVehicle {
  id: string;
  line: string;
  lat: number;
  lon: number;
  bearing: number | null;
  gps: boolean;
  number: string | null;
}

export interface LiveJourney {
  destination: string | null;
  nextStop: { name: string; time: string | null } | null;
}

export interface FollowedLine {
  line: AllLinesLine | null;
  vehicles: LiveVehicle[];
  status: 'idle' | 'loading' | 'ready' | 'error';
}

const MRESO_NETWORKS = new Set(['SEM', 'SE2', 'TPV', 'GSV']);

export function isMresoId(id: string): boolean {
  return MRESO_NETWORKS.has(id.slice(0, 3).toUpperCase()) && /^[:_]/.test(id.slice(3));
}

async function request<T>(params: Record<string, string>): Promise<T> {
  const response = await fetch(`/api/bustracker?${new URLSearchParams(params)}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

export const getRunningLines = (): Promise<Set<string>> =>
  request<string[]>({ ressource: 'lignes' }).then(ids => new Set(ids));

export const getLiveJourney = (id: string): Promise<LiveJourney> =>
  request<LiveJourney>({ ressource: 'course', id });

const IDLE: FollowedLine = { line: null, vehicles: [], status: 'idle' };

let state: FollowedLine = IDLE;
let timer: ReturnType<typeof setTimeout> | undefined;
let run = 0;
const listeners = new Set<() => void>();

function publish(next: FollowedLine) {
  state = next;
  for (const listener of listeners) listener();
}

async function poll(current: number) {
  const { line } = state;
  if (!line) return;
  if (document.visibilityState === 'visible') {
    try {
      const vehicles = await request<LiveVehicle[]>({ ressource: 'vehicules', ligne: line.id });
      if (current !== run) return;
      publish({ line, vehicles, status: 'ready' });
    } catch {
      if (current !== run) return;
      publish({ line, vehicles: [], status: 'error' });
    }
  }
  timer = setTimeout(() => void poll(current), POLL_MS);
}

function restart() {
  clearTimeout(timer);
  run += 1;
  void poll(run);
}

export function followLine(line: AllLinesLine | null) {
  publish(line ? { line, vehicles: [], status: 'loading' } : IDLE);
  restart();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (state.line && document.visibilityState === 'visible') restart();
  });
}

export function subscribeFollowedLine(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getFollowedLine = () => state;

// La ligne seule : ne change pas à chaque relevé de positions
export const getFollowed = () => state.line;
