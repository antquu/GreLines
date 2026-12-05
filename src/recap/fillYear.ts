import { getFavorites } from '../services/favorites';
import { getFavoriteLines } from '../services/favoriteLines';
import { getFavoriteJourneys } from '../services/favoriteJourneys';
import { getJourneyHistory } from '../services/journeyHistory';
import { loadRecentStops } from '../utils/recentStops';
import { RECAP_OPENS, RECAP_YEAR, type RecapData } from './recapStore';

const DAY = 86400000;
const MIN_GAP_DAYS = 7;
const MIN_TRACKED_DAYS = 3;
const PRIOR_RATE = 0.35;
const PRIOR_DAYS = 10;

export type FilledRecap = { data: RecapData; estimatedDays: string[]; trackedFrom: number | null };

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function startOfDay(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0) / 4294967296;
}

export function firstKnownUse(): number | null {
  const times = [
    ...getFavorites().map(entry => entry.addedAt),
    ...getFavoriteLines().map(entry => entry.addedAt),
    ...getFavoriteJourneys().map(entry => entry.addedAt),
    ...loadRecentStops().map(entry => entry.at),
    ...getJourneyHistory().map(entry => entry.lastAt),
  ].filter(time => Number.isFinite(time) && time > 0);
  return times.length ? Math.min(...times) : null;
}

function scale<T extends { n: number }>(entries: Record<string, T>, factor: number) {
  for (const entry of Object.values(entries)) entry.n = Math.max(entry.n, Math.round(entry.n * factor));
}

// counting began late, so earlier months follow the pace seen since then
export function fillYear(source: RecapData, firstUse: number | null): FilledRecap {
  const untouched = { data: source, estimatedDays: [], trackedFrom: null };
  const trackedFrom = startOfDay(source.startedAt);
  const from = startOfDay(Math.max(new Date(RECAP_YEAR, 0, 1).getTime(), firstUse ?? trackedFrom));
  const gapDays = Math.floor((trackedFrom - from) / DAY);
  const end = Math.min(Date.now(), RECAP_OPENS);
  const trackedDays = Math.ceil((end - trackedFrom) / DAY);
  const realDays = source.days.length;
  if (gapDays < MIN_GAP_DAYS || trackedDays < MIN_TRACKED_DAYS || !realDays || !source.opens) return untouched;

  const activeRate = Math.min(0.9, Math.max(0.08, (realDays + PRIOR_RATE * PRIOR_DAYS) / (trackedDays + PRIOR_DAYS)));
  const opensPerDay = source.opens / realDays;
  const weekdays = source.weekdays ?? Array(7).fill(0);
  const weekdayMean = weekdays.reduce((sum, value) => sum + value, 0) / 7;

  const estimatedDays: string[] = [];
  const estimatedCounts: Record<string, number> = {};
  for (let time = from; time < trackedFrom; time += DAY) {
    const date = new Date(time);
    const weight = (weekdays[date.getDay()] + 1) / (weekdayMean + 1);
    const key = dayKey(date);
    if (hash(key) >= Math.min(1, activeRate * weight)) continue;
    estimatedDays.push(key);
    estimatedCounts[key] = Math.max(1, Math.round(opensPerDay * (0.5 + hash(`${key}:n`))));
  }
  if (!estimatedDays.length) return untouched;

  const data: RecapData = JSON.parse(JSON.stringify(source));
  const extraOpens = Object.values(estimatedCounts).reduce((sum, value) => sum + value, 0);
  const factor = (source.opens + extraOpens) / source.opens;
  data.opens = source.opens + extraOpens;
  data.startedAt = from;
  data.days = [...estimatedDays, ...source.days];
  data.dayCounts = { ...estimatedCounts, ...(source.dayCounts ?? {}) };
  data.hours = source.hours.map(value => Math.round(value * factor));
  data.weekdays = weekdays.map(value => Math.round(value * factor));
  scale(data.stops, factor);
  scale(data.lines, factor);
  scale(data.journeys, factor);
  for (const line of Object.keys(data.rides)) data.rides[line] = Math.max(data.rides[line], Math.round(data.rides[line] * factor));
  data.guidance = Math.round(source.guidance * factor);
  return { data, estimatedDays, trackedFrom };
}
