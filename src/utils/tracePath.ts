export type Position = [number, number];

const METRES_PER_DEG_LAT = 111_320;
const METRES_PER_DEG_LON = 78_710;
const SNAP_METRES = 25;
const MAX_DETOUR = 2;
const DETOUR_MARGIN_METRES = 30;

interface Projection {
  position: Position;
  segment: number;
  metres: number;
}

const distance = (a: Position, b: Position) =>
  Math.hypot((a[0] - b[0]) * METRES_PER_DEG_LON, (a[1] - b[1]) * METRES_PER_DEG_LAT);

export function pathLength(path: Position[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += distance(path[i - 1], path[i]);
  return total;
}

function project(point: Position, part: Position[]): Projection | null {
  let best: Projection | null = null;
  for (let i = 1; i < part.length; i++) {
    const [a, b] = [part[i - 1], part[i]];
    const dx = (b[0] - a[0]) * METRES_PER_DEG_LON;
    const dy = (b[1] - a[1]) * METRES_PER_DEG_LAT;
    const px = (point[0] - a[0]) * METRES_PER_DEG_LON;
    const py = (point[1] - a[1]) * METRES_PER_DEG_LAT;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSq));
    const position: Position = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const metres = distance(point, position);
    if (!best || metres < best.metres) best = { position, segment: i, metres };
  }
  return best;
}

export function traceParts(features: GeoJSON.Feature[]): Position[][] {
  return features.flatMap(({ geometry }) => {
    if (geometry?.type === 'LineString') return [geometry.coordinates as Position[]];
    if (geometry?.type === 'MultiLineString') return geometry.coordinates as Position[][];
    return [];
  });
}

// Un véhicule trop loin du tracé (déviation, dépôt) garde sa position d'origine
export function snapToTrace(point: Position, parts: Position[][]): Position {
  let best: Projection | null = null;
  for (const part of parts) {
    const projection = project(point, part);
    if (projection && (!best || projection.metres < best.metres)) best = projection;
  }
  return best && best.metres <= SNAP_METRES ? best.position : point;
}

// Chemin le long du tracé, ou ligne droite si le tracé ne relie pas les deux points
export function pathAlongTrace(from: Position, to: Position, parts: Position[][]): Position[] {
  const straight = [from, to];
  const longest = distance(from, to) * MAX_DETOUR + DETOUR_MARGIN_METRES;
  let best = straight;
  let bestLength = Infinity;
  for (const part of parts) {
    const start = project(from, part);
    const end = project(to, part);
    if (!start || !end || start.metres > SNAP_METRES || end.metres > SNAP_METRES) continue;
    const between = start.segment <= end.segment
      ? part.slice(start.segment, end.segment)
      : part.slice(end.segment, start.segment).reverse();
    const path = [from, ...between, to];
    const length = pathLength(path);
    if (length <= longest && length < bestLength) { best = path; bestLength = length; }
  }
  return best;
}

export function pointOnPath(path: Position[], progress: number): Position {
  let left = pathLength(path) * progress;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const length = distance(a, b);
    if (length > 0 && left <= length) {
      const t = left / length;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    left -= length;
  }
  return path[path.length - 1];
}
