import { describe, expect, it } from 'vitest';
// @ts-expect-error fonction serveur en JavaScript
import { toVehicle, withoutGhosts } from '../api/bustracker.js';
import { isMresoId } from '../src/services/busTracker';

const marker = (id: string, lineNumber: string, type: string) => ({
  id, lineNumber, position: { latitude: 45.19, longitude: 5.72, bearing: 90.4, type },
});

describe('bus tracker', () => {
  it('turns a marker into a vehicle with a GreLines line id', () => {
    expect(toVehicle(marker('TAG:SEM:ServiceJourney:SEM_1:2026-12-22', 'C8', 'COMPUTED'))).toEqual({
      id: 'TAG:SEM:ServiceJourney:SEM_1:2026-12-22', line: 'SEM:C8', lat: 45.19, lon: 5.72, bearing: 90, gps: false, number: null,
    });
  });

  it('ignores a marker without a line', () => {
    expect(toVehicle({ id: 'TAG:SEM:X:1', position: { latitude: 45, longitude: 5, type: 'GPS' } })).toBeNull();
  });

  it('drops timetable positions only on lines tracked by GPS', () => {
    const list = [
      toVehicle(marker('TAG:TPV:VehicleTracking:1', '31', 'GPS')),
      toVehicle(marker('TAG:TPV:ServiceJourney:2', '31', 'COMPUTED')),
      toVehicle(marker('TAG:SEM:ServiceJourney:3', 'A', 'COMPUTED')),
    ];
    expect(withoutGhosts(list).map((vehicle: { line: string; gps: boolean }) => [vehicle.line, vehicle.gps])).toEqual([['TPV:31', true], ['SEM:A', false]]);
  });

  it('only covers the M réso networks', () => {
    expect(['SEM:A', 'TPV:31', 'GSV:C9', 'SE2:C11'].every(isMresoId)).toBe(true);
    expect(['C38:T80', 'TCL:A', 'SEMI'].some(isMresoId)).toBe(false);
  });
});
