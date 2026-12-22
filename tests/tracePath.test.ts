import { describe, expect, it } from 'vitest';
import { pathAlongTrace, pointOnPath, snapToTrace, type Position } from '../src/utils/tracePath';

const corner: Position[] = [[5.72, 45.19], [5.722, 45.19], [5.722, 45.192]];

describe('trace path', () => {
  it('moves a close vehicle onto the trace and leaves a far one alone', () => {
    const [lon, lat] = snapToTrace([5.721, 45.1901], [corner]);
    expect(lon).toBeCloseTo(5.721, 6);
    expect(lat).toBeCloseTo(45.19, 6);
    expect(snapToTrace([5.721, 45.195], [corner])).toEqual([5.721, 45.195]);
  });

  it('goes through the corner in both directions', () => {
    const a: Position = [5.721, 45.19];
    const b: Position = [5.722, 45.191];
    expect(pathAlongTrace(a, b, [corner])).toEqual([a, corner[1], b]);
    expect(pathAlongTrace(b, a, [corner])).toEqual([b, corner[1], a]);
  });

  it('goes straight without a trace or when the trace is a long detour', () => {
    const hairpin: Position[] = [[5.72, 45.19], [5.74, 45.19], [5.74, 45.1905], [5.72, 45.1905]];
    const a: Position = [5.72, 45.19];
    const b: Position = [5.72, 45.1905];
    expect(pathAlongTrace(a, b, [])).toEqual([a, b]);
    expect(pathAlongTrace(a, b, [hairpin])).toEqual([a, b]);
  });

  it('starts and ends exactly on the path ends', () => {
    expect(pointOnPath(corner, 0)).toEqual(corner[0]);
    expect(pointOnPath(corner, 1)[1]).toBeCloseTo(45.192, 9);
    expect(pointOnPath([corner[0], corner[0]], 0.5)).toEqual(corner[0]);
  });
});
