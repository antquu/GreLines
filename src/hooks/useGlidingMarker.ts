import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { Marker } from 'maplibre-gl';
import { useGlide } from './useGlidingPosition';
import type { Position } from '../utils/tracePath';

// Déplace le marqueur directement : un rendu React par image et par véhicule
// saccaderait la carte sur téléphone
export function useGlidingMarker(lat: number, lon: number, maxGlideMs: number, frameMs: number, trace: Position[][]) {
  const markerRef = useRef<Marker | null>(null);
  const [start] = useState<Position>([lon, lat]);
  const shownRef = useRef<Position>(start);
  const move = useCallback((position: Position) => {
    shownRef.current = position;
    markerRef.current?.setLngLat(position);
  }, []);
  useGlide(lat, lon, move, maxGlideMs, frameMs, trace);

  // <Marker> revient à ses props à chaque rendu : on remet la position en cours avant l'affichage
  useLayoutEffect(() => {
    markerRef.current?.setLngLat(shownRef.current);
  });

  return { markerRef, start };
}
