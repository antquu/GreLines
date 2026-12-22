import { useEffect, useRef, useState } from 'react';
import { pathAlongTrace, pointOnPath, type Position } from '../utils/tracePath';

const MIN_GLIDE_MS = 600;
const TELEPORT_DEG = 0.01;
const NO_TRACE: Position[][] = [];

export function useGlidingPosition(lat: number, lon: number): Position {
  const [shown, setShown] = useState<Position>([lon, lat]);
  useGlide(lat, lon, setShown);
  return shown;
}

// `onMove` doit garder la même identité d'un rendu à l'autre
export function useGlide(
  lat: number,
  lon: number,
  onMove: (position: Position) => void,
  maxGlideMs = 6000,
  frameMs = 0,
  trace = NO_TRACE,
) {
  const shownRef = useRef<[number, number]>([lon, lat]);
  const lastAtRef = useRef(0);
  const frameRef = useRef(0);

  useEffect(() => {
    const at = performance.now();
    const gap = lastAtRef.current ? at - lastAtRef.current : MIN_GLIDE_MS;
    lastAtRef.current = at;
    const duration = Math.max(MIN_GLIDE_MS, Math.min(maxGlideMs, gap));
    const from = shownRef.current;
    const to: [number, number] = [lon, lat];
    if (from[0] === to[0] && from[1] === to[1]) return;
    if (Math.abs(from[0] - to[0]) > TELEPORT_DEG || Math.abs(from[1] - to[1]) > TELEPORT_DEG) {
      shownRef.current = to;
      frameRef.current = requestAnimationFrame(() => onMove(to));
      return () => cancelAnimationFrame(frameRef.current);
    }
    const path = pathAlongTrace(from, to, trace);
    const start = performance.now();
    let painted = 0;
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / duration));
      if (progress === 1 || now - painted >= frameMs) {
        painted = now;
        const next = progress === 1 ? to : pointOnPath(path, progress);
        shownRef.current = next;
        onMove(next);
      }
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [lat, lon, onMove, maxGlideMs, frameMs, trace]);
}
