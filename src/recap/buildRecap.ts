import type { AllLinesLine } from '../services/allLines';
import type { Stop } from '../types';
import { getFavorites } from '../services/favorites';
import { getSavedPlaces } from '../services/savedPlaces';
import { linkedCardCode } from '../services/account';
import { fillYear, firstKnownUse } from './fillYear';
import { mergeRecaps, readRecap, readRemoteRecaps, type RecapData, type RecapLine } from './recapStore';

export type RecapLineView = { id: string; shortName: string; longName?: string; color?: string; textColor?: string; count: number };

export type RecapSummary = {
  startedAt: number;
  opens: number;
  days: number;
  activeDays: string[];
  estimatedDays: string[];
  dayCounts: Record<string, number>;
  trackedFrom: number | null;
  topLines: RecapLineView[];
  topStop: { name: string; count: number } | null;
  favoriteStop: string | null;
  journey: { from: string; to: string; count: number } | null;
  journeys: number;
  rideLine: RecapLineView | null;
  peakHour: number | null;
  hours: number[];
  corner: string | null;
  guidance: number;
  synced: boolean;
};

function cleanName(name: string): string {
  return name.includes(', ') ? name.split(', ').slice(1).join(', ') : name;
}

function nearestStop(stops: Stop[], lat: number, lon: number): Stop | null {
  let best: Stop | null = null;
  let bestDistance = Infinity;
  for (const stop of stops) {
    const distance = (stop.lat - lat) ** 2 + ((stop.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = stop;
    }
  }
  return bestDistance < 0.0001 ? best : null;
}

function lineView(id: string, line: RecapLine): RecapLineView {
  return { id, shortName: line.short, longName: line.long, color: line.color, textColor: line.text, count: line.n };
}

export function buildRecap(allLines: AllLinesLine[], stops: Stop[]): RecapSummary | null {
  const local = readRecap();
  const remote = linkedCardCode() ? readRemoteRecaps() : [];
  const merged = mergeRecaps([local, ...remote].filter((entry): entry is RecapData => !!entry));
  if (!merged) return null;
  const realSignals = Object.keys(merged.stops).length + Object.keys(merged.lines).length + Object.keys(merged.journeys).length;
  if (merged.opens < 2 || realSignals < 2) return null;
  const { data, estimatedDays, trackedFrom } = fillYear(merged, firstKnownUse());

  const topLines = Object.entries(data.lines)
    .sort(([, a], [, b]) => b.n - a.n)
    .slice(0, 5)
    .map(([id, line]) => lineView(id, line));

  const stopEntry = Object.values(data.stops).sort((a, b) => b.n - a.n)[0];
  const journeyEntry = Object.values(data.journeys).sort((a, b) => b.n - a.n)[0];
  const journeys = Object.values(data.journeys).reduce((sum, entry) => sum + entry.n, 0);

  const [rideShort, rideCount] = Object.entries(data.rides).sort(([, a], [, b]) => b - a)[0] ?? [];
  const rideMatch = rideShort ? allLines.find(line => line.shortName.toUpperCase() === rideShort.toUpperCase()) : undefined;
  const rideLine: RecapLineView | null = rideShort
    ? {
        id: rideMatch?.id ?? rideShort,
        shortName: rideMatch?.shortName ?? rideShort,
        longName: rideMatch?.longName,
        color: rideMatch?.color,
        textColor: rideMatch?.textColor,
        count: rideCount ?? 0,
      }
    : null;

  const totalHours = data.hours.reduce((sum, value) => sum + value, 0);
  const peakHour = totalHours >= 3 ? data.hours.indexOf(Math.max(...data.hours)) : null;

  let corner: string | null = null;
  const home = getSavedPlaces().home;
  if (home?.label) {
    corner = cleanName(home.label);
  } else {
    const places = Object.values(data.places);
    const night = places.filter(place => place.night > 0).sort((a, b) => b.night - a.night)[0];
    const usual = night ?? places.sort((a, b) => b.n - a.n)[0];
    if (usual && usual.n >= 3) {
      const stop = nearestStop(stops, usual.lat, usual.lon);
      if (stop) corner = cleanName(stop.name);
    }
  }

  const favorite = getFavorites()[0];

  return {
    startedAt: data.startedAt,
    opens: data.opens,
    days: data.days.length,
    activeDays: data.days,
    estimatedDays,
    dayCounts: data.dayCounts ?? {},
    trackedFrom,
    topLines,
    topStop: stopEntry ? { name: cleanName(stopEntry.name), count: stopEntry.n } : null,
    favoriteStop: favorite ? cleanName(favorite.stopName) : null,
    journey: journeyEntry ? { from: cleanName(journeyEntry.from), to: cleanName(journeyEntry.to), count: journeyEntry.n } : null,
    journeys,
    rideLine,
    peakHour,
    hours: data.hours,
    corner,
    guidance: data.guidance,
    synced: remote.length > 0,
  };
}
