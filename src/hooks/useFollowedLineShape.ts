import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AllLinesLine } from '../services/allLines';
import { getFollowed, subscribeFollowedLine } from '../services/busTracker';
import {
  getLineGeometry,
  getLinesGeometryPrecise,
  getStopsServedByLine,
  type LineGeometry,
  type ServedStopPoint,
} from '../services/lineShapes';
import { resolveLineStyle } from '../utils/lineColors';

export interface FollowedLineShape {
  lineId: string;
  color: string;
  geometry: LineGeometry;
  stops: ServedStopPoint[] | null;
}

async function loadShape(line: AllLinesLine): Promise<FollowedLineShape> {
  const [geometries, stops] = await Promise.all([
    line.id.startsWith('SEM:')
      ? getLinesGeometryPrecise([{ id: line.id, shortName: line.shortName }])
      : getLineGeometry(line.id).then(geometry => (geometry ? [geometry] : [])),
    getStopsServedByLine(line.id),
  ]);
  const color = String(resolveLineStyle(line.id, line.color, line.textColor).backgroundColor ?? line.color);
  const features = geometries
    .flatMap(geometry => geometry.geojson.features)
    .filter(feature => !(feature.properties as { exceptional?: boolean } | null)?.exceptional)
    .map(feature => ({ ...feature, properties: { ...feature.properties, color } }));
  return { lineId: line.id, color, geometry: { code: line.id, geojson: { type: 'FeatureCollection', features } }, stops };
}

// Tracé et arrêts de la ligne suivie, null tant qu'ils ne sont pas chargés
export function useFollowedLineShape(): FollowedLineShape | null {
  const line = useSyncExternalStore(subscribeFollowedLine, getFollowed);
  const [shape, setShape] = useState<FollowedLineShape | null>(null);

  useEffect(() => {
    if (!line) return;
    let active = true;
    void loadShape(line).then(next => { if (active) setShape(next); });
    return () => { active = false; };
  }, [line]);

  return line && shape?.lineId === line.id ? shape : null;
}
