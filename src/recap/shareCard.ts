import type { RecapSummary } from './buildRecap';
import { RECAP_YEAR } from './recapStore';

const WIDTH = 1080;
const HEIGHT = 1920;
const SIDE = 72;
const FONT = 'Inter, system-ui, sans-serif';
const EMPTY_CELL = '#1c1c1c';
const DAY = 86400000;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

function hex(color: string | undefined, fallback: string): string {
  return color ? `#${color.replace('#', '')}` : fallback;
}

function rgb(color: string): [number, number, number] {
  const value = color.replace('#', '');
  const full = value.length === 3 ? value.split('').map(char => char + char).join('') : value;
  const number = parseInt(full.slice(0, 6), 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
}

function mix(color: string, amount: number): string {
  const [r, g, b] = rgb(color);
  const [er, eg, eb] = rgb(EMPTY_CELL);
  const blend = (from: number, to: number) => Math.round(from + (to - from) * amount);
  return `rgb(${blend(er, r)}, ${blend(eg, g)}, ${blend(eb, b)})`;
}

function brightEnough(color: string): string {
  const [r, g, b] = rgb(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 70 ? '#4ade80' : color;
}

function font(context: CanvasRenderingContext2D, size: number, weight = 600) {
  context.font = `${weight} ${size}px ${FONT}`;
}

function fitText(context: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight = 600) {
  let current = size;
  font(context, current, weight);
  while (context.measureText(text).width > maxWidth && current > 22) {
    current -= 2;
    font(context, current, weight);
  }
  if (context.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && context.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function longestStreak(days: string[]): number {
  const times = days
    .map(key => {
      const [year, month, day] = key.split('-').map(Number);
      return new Date(year, month - 1, day).getTime();
    })
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let previous = -Infinity;
  for (const time of times) {
    run = Math.round((time - previous) / DAY) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = time;
  }
  return best;
}

function drawHalf(
  context: CanvasRenderingContext2D,
  top: number,
  firstMonth: number,
  counts: Record<string, number>,
  estimated: Set<string>,
  accent: string,
  monthNames: string[],
) {
  const start = new Date(RECAP_YEAR, firstMonth, 1);
  const end = new Date(RECAP_YEAR, firstMonth + 6, 1);
  const offset = (start.getDay() + 6) % 7;
  const totalDays = Math.round((end.getTime() - start.getTime()) / DAY);
  const weeks = Math.ceil((offset + totalDays) / 7);
  const gap = 6;
  const cell = Math.floor((WIDTH - SIDE * 2 - gap * (weeks - 1)) / weeks);
  const gridTop = top + 44;
  const max = Math.max(1, ...Object.values(counts));

  font(context, 26, 500);
  context.fillStyle = '#737373';
  for (let month = 0; month < 6; month += 1) {
    const first = new Date(RECAP_YEAR, firstMonth + month, 1);
    const index = offset + Math.round((first.getTime() - start.getTime()) / DAY);
    context.fillText(monthNames[firstMonth + month], SIDE + Math.floor(index / 7) * (cell + gap), top + 26);
  }

  for (let day = 0; day < totalDays; day += 1) {
    const date = new Date(RECAP_YEAR, firstMonth, 1 + day);
    const slot = offset + day;
    const x = SIDE + Math.floor(slot / 7) * (cell + gap);
    const y = gridTop + (slot % 7) * (cell + gap);
    const key = dayKey(date);
    const count = counts[key] ?? 0;
    let fill = EMPTY_CELL;
    if (count > 0) {
      const level = Math.min(4, Math.ceil((count / max) * 4));
      fill = mix(accent, [0, 0.38, 0.58, 0.8, 1][level] * (estimated.has(key) ? 0.8 : 1));
    }
    context.fillStyle = fill;
    context.beginPath();
    context.roundRect(x, y, cell, cell, 6);
    context.fill();
  }
  return gridTop + 7 * (cell + gap);
}

export async function drawShareCard(summary: RecapSummary, language: 'fr' | 'en'): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const fr = language === 'fr';
  const top = summary.topLines[0];
  const accent = brightEnough(hex(top?.color, '#4ade80'));
  const counts: Record<string, number> = {};
  for (const key of summary.activeDays) counts[key] = summary.dayCounts[key] ?? 1;
  const estimated = new Set(summary.estimatedDays);
  const monthNames = fr
    ? ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  context.fillStyle = '#0a0a0a';
  context.fillRect(0, 0, WIDTH, HEIGHT);

  const logo = await loadImage('/flavicon.png');
  if (logo) {
    context.save();
    context.beginPath();
    context.arc(SIDE + 40, 136, 41, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 3;
    context.stroke();
    context.drawImage(logo, SIDE, 96, 80, 80);
    context.restore();
  }
  font(context, 34, 600);
  context.fillStyle = '#ffffff';
  context.fillText('GreLines', SIDE + 104, 132);
  font(context, 28, 500);
  context.fillStyle = '#737373';
  context.fillText(fr ? `Récap ${RECAP_YEAR}` : `${RECAP_YEAR} Recap`, SIDE + 104, 170);

  font(context, 76, 700);
  context.fillStyle = '#ffffff';
  context.fillText(fr ? `Mon année ${RECAP_YEAR}` : `My ${RECAP_YEAR}`, SIDE, 330);

  const stats: Array<[string, string]> = [
    [String(summary.opens), fr ? 'ouvertures' : 'opens'],
    [String(summary.days), fr ? 'jours actifs' : 'active days'],
    [String(longestStreak(summary.activeDays)), fr ? 'jours de suite' : 'day streak'],
  ];
  const statWidth = (WIDTH - SIDE * 2) / 3;
  stats.forEach(([value, label], index) => {
    const x = SIDE + index * statWidth;
    font(context, 92, 700);
    context.fillStyle = index === 0 ? accent : '#ffffff';
    context.fillText(value, x, 470);
    font(context, 30, 500);
    context.fillStyle = '#a3a3a3';
    context.fillText(label, x, 516);
  });

  let y = drawHalf(context, 580, 0, counts, estimated, accent, monthNames);
  y = drawHalf(context, y + 28, 6, counts, estimated, accent, monthNames);

  const legendY = y + 40;
  font(context, 24, 500);
  context.fillStyle = '#737373';
  const less = fr ? 'Moins' : 'Less';
  const more = fr ? 'Plus' : 'More';
  const legendRight = WIDTH - SIDE;
  const moreWidth = context.measureText(more).width;
  context.fillText(more, legendRight - moreWidth, legendY + 22);
  for (let level = 4; level >= 0; level -= 1) {
    context.fillStyle = level ? mix(accent, [0, 0.38, 0.58, 0.8, 1][level]) : EMPTY_CELL;
    context.beginPath();
    context.roundRect(legendRight - moreWidth - 14 - (5 - level) * 34, legendY, 28, 28, 6);
    context.fill();
  }
  context.fillStyle = '#737373';
  context.fillText(less, legendRight - moreWidth - 14 - 5 * 34 - 14 - context.measureText(less).width, legendY + 22);

  const rows: Array<{ label: string; value: string; badge?: { text: string; color: string; ink: string } }> = [];
  if (top) {
    rows.push({
      label: fr ? 'Ma ligne' : 'My line',
      value: top.longName ?? top.shortName,
      badge: { text: top.shortName, color: hex(top.color, '#3376B8'), ink: hex(top.textColor, '#ffffff') },
    });
  }
  if (summary.topStop) rows.push({ label: fr ? 'Mon arrêt' : 'My stop', value: summary.topStop.name });
  if (summary.journey) rows.push({ label: fr ? 'Mon trajet' : 'My trip', value: `${summary.journey.from} → ${summary.journey.to}` });
  if (summary.peakHour !== null) rows.push({ label: fr ? 'Mon heure' : 'My hour', value: fr ? `${summary.peakHour} h` : `${summary.peakHour}:00` });
  if (summary.corner) rows.push({ label: fr ? 'Mon coin' : 'My corner', value: summary.corner });

  let rowY = legendY + 110;
  const rowHeight = 92;
  for (const row of rows.slice(0, 5)) {
    context.fillStyle = '#1c1c1c';
    context.fillRect(SIDE, rowY - 58, WIDTH - SIDE * 2, 2);
    font(context, 28, 500);
    context.fillStyle = '#a3a3a3';
    context.fillText(row.label, SIDE, rowY);
    let valueX = SIDE + 250;
    if (row.badge) {
      font(context, 32, 800);
      const badgeWidth = Math.max(64, context.measureText(row.badge.text).width + 28);
      context.fillStyle = row.badge.color;
      context.beginPath();
      context.roundRect(valueX, rowY - 38, badgeWidth, 50, 12);
      context.fill();
      context.fillStyle = row.badge.ink;
      context.textAlign = 'center';
      context.fillText(row.badge.text, valueX + badgeWidth / 2, rowY);
      context.textAlign = 'left';
      valueX += badgeWidth + 18;
    }
    context.fillStyle = '#ffffff';
    const text = fitText(context, row.value, WIDTH - SIDE - valueX, 34, 600);
    context.fillText(text, valueX, rowY);
    rowY += rowHeight;
  }

  const footerY = HEIGHT - 96;
  font(context, 28, 500);
  context.fillStyle = '#737373';
  context.fillText(window.location.host || 'grelines.fr', SIDE, footerY);
  if (summary.trackedFrom && summary.estimatedDays.length) {
    const tracked = new Date(summary.trackedFrom).toLocaleDateString(fr ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long' });
    const note = fr ? `Avant le ${tracked} : estimé` : `Before ${tracked}: estimated`;
    font(context, 24, 500);
    context.fillStyle = '#525252';
    context.fillText(note, WIDTH - SIDE - context.measureText(note).width, footerY);
  }

  return new Promise(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'));
}

export async function shareRecap(summary: RecapSummary, language: 'fr' | 'en'): Promise<'shared' | 'downloaded' | 'failed'> {
  const fr = language === 'fr';
  const blob = await drawShareCard(summary, language);
  const title = fr ? `Mon Récap ${RECAP_YEAR} GreLines` : `My ${RECAP_YEAR} GreLines Recap`;
  const top = summary.topLines[0];
  const text = fr
    ? `Mon année sur GreLines : ${summary.opens} ouvertures sur ${summary.days} jours${top ? `, ma ligne c'est la ${top.shortName}` : ''}.`
    : `My year on GreLines: opened ${summary.opens} times over ${summary.days} days${top ? `, my line is ${top.shortName}` : ''}.`;
  const url = window.location.origin;
  try {
    if (blob) {
      const file = new File([blob], `recap-${RECAP_YEAR}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        return 'shared';
      }
    }
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return 'shared';
    }
    if (blob) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `recap-${RECAP_YEAR}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
      return 'downloaded';
    }
  } catch (error) {
    if ((error as DOMException)?.name === 'AbortError') return 'shared';
  }
  return 'failed';
}
