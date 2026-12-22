import { CITY_SITE, IS_NANCY } from '../site';
import type { AllLinesLine } from '../services/allLines';
import { tx } from '../i18n';

const GRENOBLE_GROUPS: { key: string; label: string; networks: string[] }[] = [
  { key: 'mtag',   label: 'M Tag',        networks: ['SEM', 'SE2'] },
  { key: 'tougo',  label: 'Tougo',        networks: ['TPV'] },
  { key: 'reso',   label: 'Réso',         networks: ['GSV'] },
  { key: 'cars',   label: 'Cars Région',  networks: ['C38'] },
];

const NETWORK_GROUPS: { key: string; label: string; networks: string[] }[] = CITY_SITE
  ? [{ key: CITY_SITE.network.toLowerCase(), label: CITY_SITE.networkLabel, networks: [CITY_SITE.network] }]
  : GRENOBLE_GROUPS;

const OTHERS_GROUP_KEY = 'other';

function networkOf(id: string): string {
  return id.split(':')[0].toUpperCase().trim();
}

function sortLines(lines: AllLinesLine[]): AllLinesLine[] {
  const priority = (l: AllLinesLine) => {
    const n = (l.shortName || l.id).toUpperCase();
    if (IS_NANCY) {
      if (/^T\d$/.test(n)) return 0;
      if (n === 'COROL') return 1;
      if (/^CIT\d$/.test(n)) return 2;
      if (/^\d+E?$/.test(n)) return 3;
      return 4;
    }
    if (CITY_SITE) {
      if (/^[A-F]$/.test(n) || n === 'M' || /^M\d$/.test(n)) return 0;
      if (/^T\d+$/.test(n)) return 1;
      if (/^C\d+$/.test(n)) return 2;
      if (/^\d+/.test(n)) return 3;
      return 4;
    }
    if (['A', 'B', 'C', 'D', 'E'].includes(n)) return 0;
    if (/^C\d+$/.test(n)) return 1;
    return 2;
  };
  return [...lines].sort((a, b) => {
    const dp = priority(a) - priority(b);
    if (dp !== 0) return dp;
    return (a.shortName || a.id).localeCompare(b.shortName || b.id, undefined, { numeric: true });
  });
}

const nameOf = (line: AllLinesLine) => (line.shortName || line.id).toUpperCase();

export const isTramLine = (line: AllLinesLine): boolean => /^[A-E]$/.test(nameOf(line));

export const isChronoLine = (line: AllLinesLine): boolean => /^C\d+$/.test(nameOf(line));

export function groupLines(lines: AllLinesLine[], language: 'fr' | 'en') {
  const known = new Set(NETWORK_GROUPS.flatMap(g => g.networks));
  const sections = NETWORK_GROUPS.map(group => ({
    key: group.key,
    label: group.label,
    lines: sortLines(lines.filter(l => group.networks.includes(networkOf(l.id)))),
  }));
  const others = sortLines(lines.filter(l => !known.has(networkOf(l.id))));
  if (others.length > 0) {
    sections.push({ key: OTHERS_GROUP_KEY, label: tx(language === 'fr').linesExplorerSheet.othersGroup, lines: others });
  }
  return sections.filter(s => s.lines.length > 0);
}
