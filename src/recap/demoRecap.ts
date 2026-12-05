import type { AllLinesLine } from '../services/allLines';
import type { RecapLineView, RecapSummary } from './buildRecap';

const DEMO_LINES: Array<[string, number]> = [
  ['C1', 31],
  ['A', 22],
  ['B', 14],
  ['C', 9],
  ['13', 4],
];

function demoLine(allLines: AllLinesLine[], short: string, count: number): RecapLineView {
  const match = allLines.find(line => line.shortName.toUpperCase() === short);
  return {
    id: match?.id ?? short,
    shortName: match?.shortName ?? short,
    longName: match?.longName,
    color: match?.color ?? '3376B8',
    textColor: match?.textColor ?? 'FFFFFF',
    count,
  };
}

export function demoRecap(allLines: AllLinesLine[]): RecapSummary {
  const topLines = DEMO_LINES.map(([short, count]) => demoLine(allLines, short, count));
  const hours = Array(24).fill(0);
  [7, 8, 8, 8, 12, 17, 17, 18, 18, 18, 18, 19, 22].forEach(hour => hours[hour]++);
  const activeDays: string[] = [];
  for (let day = 0; day < 365; day += 1) {
    if ((day * 7919) % 100 < 24) {
      const date = new Date(2026, 0, 1 + day);
      activeDays.push(`${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`);
    }
  }
  const trackedFrom = new Date(2026, 11, 1).getTime();
  const dayCounts = Object.fromEntries(activeDays.map((key, index) => [key, 1 + ((index * 37) % 5)]));
  const estimatedDays = activeDays.filter(key => {
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day).getTime() < trackedFrom;
  });
  return {
    startedAt: new Date(2026, 0, 6).getTime(),
    opens: 214,
    days: activeDays.length,
    activeDays,
    estimatedDays,
    dayCounts,
    trackedFrom,
    topLines,
    topStop: { name: 'Gare', count: 58 },
    favoriteStop: 'Victor Hugo',
    journey: { from: 'Gare', to: 'Bibliothèques Universitaires', count: 19 },
    journeys: 41,
    rideLine: topLines[0],
    peakHour: 18,
    hours,
    corner: 'Chavant',
    guidance: 6,
    synced: false,
  };
}
