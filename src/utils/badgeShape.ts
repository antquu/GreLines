import { isRoundLine, relayTramOf } from '../components/LineBadge';
import { isGrenobleNetworkLine } from './lineColors';

// même règle que LineBadge : trams, Chrono M Tag et bus relais sont ronds, le reste est carré
export function isRoundBadge(line: { id: string; shortName: string }): boolean {
  return relayTramOf(line.shortName) !== null || (isRoundLine(line.shortName) && isGrenobleNetworkLine(line.id));
}
