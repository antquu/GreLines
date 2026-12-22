import { useEffect, useMemo, useState } from 'react';
import type { Stop } from '../types';
import type { AllLinesLine } from '../services/allLines';
import { getStopLines } from '../services/api';
import { getRunningLines, isMresoId } from '../services/busTracker';
import { findClosestStops } from '../utils/geo';

const MAX_METERS = 700;
const FAR_METERS = 2500;
const MAX_STOPS = 8;
const SETTLE_MS = 300;

export interface NearbyLines {
  // de la plus proche à la plus lointaine, null pendant le premier chargement
  lines: AllLinesLine[] | null;
  // lignes qui ont un véhicule en circulation, null si on ne sait pas
  running: Set<string> | null;
}

export function useNearbyLines(
  stops: Stop[],
  center: { lat: number; lon: number } | null,
  lineLookup: Map<string, AllLinesLine>,
  enabled: boolean,
): NearbyLines {
  const [lines, setLines] = useState<AllLinesLine[] | null>(null);
  const [running, setRunning] = useState<Set<string> | null>(null);
  const mresoStops = useMemo(() => (enabled ? stops.filter(stop => isMresoId(stop.id)) : []), [stops, enabled]);
  const lat = center?.lat;
  const lon = center?.lon;

  useEffect(() => {
    if (!enabled || lat === undefined || lon === undefined || mresoStops.length === 0 || lineLookup.size === 0) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const closest = findClosestStops(mresoStops, lat, lon, MAX_STOPS);
      const around = closest.filter(({ meters }) => meters <= MAX_METERS);
      const chosen = around.length > 0 ? around : closest.slice(0, 1).filter(({ meters }) => meters <= FAR_METERS);
      void Promise.all(chosen.map(({ stop }) => getStopLines(stop.id).catch(() => []))).then(perStop => {
        if (!active) return;
        const found = new Map<string, AllLinesLine>();
        for (const line of perStop.flat()) {
          const known = lineLookup.get(String(line.id).toUpperCase().trim())
            ?? lineLookup.get(String(line.shortName ?? '').toUpperCase().trim());
          if (known && isMresoId(known.id)) found.set(known.id, known);
        }
        setLines([...found.values()]);
      });
    }, SETTLE_MS);
    return () => { active = false; window.clearTimeout(timer); };
  }, [enabled, lat, lon, mresoStops, lineLookup]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    getRunningLines()
      .then(ids => { if (active) setRunning(ids); })
      .catch(() => { if (active) setRunning(null); });
    return () => { active = false; };
  }, [enabled]);

  return { lines, running };
}
