import { useState, useSyncExternalStore } from 'react';
import { ChevronDownIcon, XMarkIcon } from '@heroicons/react/24/solid';
import { MapSheet } from './MapSheet';
import { LineBadge } from './LineBadge';
import type { AllLinesLine } from '../services/allLines';
import { BUS_TRACKER_REPO_URL, followLine, getFollowedLine, subscribeFollowedLine } from '../services/busTracker';
import type { NearbyLines } from '../hooks/useNearbyLines';
import { normalizeLineId } from '../utils/lineColors';
import { groupLines, isChronoLine, isTramLine } from '../utils/lineGroups';
import { isRoundBadge } from '../utils/badgeShape';
import { tx } from '../i18n';

interface FollowLineSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lines: AllLinesLine[];
  nearby: NearbyLines;
  disruptedLineIds: Set<string>;
  language: 'fr' | 'en';
  theme?: 'light' | 'dark';
}

export function FollowLineSheet({ isOpen, onClose, lines, nearby, disruptedLineIds, language, theme = 'dark' }: FollowLineSheetProps) {
  const isLight = theme === 'light';
  const text = tx(language === 'fr').followLine;
  const followedId = useSyncExternalStore(subscribeFollowedLine, getFollowedLine).line?.id;
  const { running } = nearby;

  const [filter, setFilter] = useState('all');

  const isDisrupted = (line: AllLinesLine) =>
    disruptedLineIds.has(line.id) || disruptedLineIds.has(normalizeLineId(line.id) ?? line.shortName);

  // sans réponse de Bus Tracker on ne sait pas quoi masquer : toutes les lignes restent proposées
  const isFollowable = (line: AllLinesLine) =>
    !running || running.has(line.id.toUpperCase()) || line.id === followedId;

  const available = lines.filter(isFollowable);
  const around = (nearby.lines ?? []).filter(isFollowable);
  const aroundIds = new Set(around.map(line => line.id));

  const filters = [
    { key: 'all', label: text.filterAll, lines: available },
    { key: 'nearby', label: text.nearbyLines, lines: around },
    { key: 'tram', label: text.filterTram, lines: available.filter(isTramLine) },
    { key: 'chrono', label: text.filterChrono, lines: available.filter(isChronoLine) },
    ...groupLines(available, language),
    { key: 'disrupted', label: text.filterDisrupted, lines: available.filter(isDisrupted) },
  ].filter(option => option.key === 'all' || option.lines.length > 0);
  const active = filters.find(option => option.key === filter) ?? filters[0];

  const nearbySection = { key: 'nearby', label: text.nearbyLines, lines: around };
  const sections = active.key === 'all'
    ? [nearbySection, ...groupLines(available.filter(line => !aroundIds.has(line.id)), language)].filter(section => section.lines.length > 0)
    : active.key === 'nearby' ? [nearbySection]
    : groupLines(active.lines, language);

  return (
    <MapSheet initialSnap={2} isOpen={isOpen} onClose={onClose} isLight={isLight} zIndex={100}>
      <div className="flex flex-shrink-0 items-center gap-2 px-5 pb-2 pt-1">
        <h3 className={`min-w-0 flex-1 text-base font-bold leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>{text.chooseLine}</h3>
        <span className="relative flex-shrink-0">
          <select
            value={active.key}
            onChange={event => setFilter(event.target.value)}
            aria-label={text.filterLabel}
            className={`h-9 max-w-[8.5rem] appearance-none truncate rounded-full border pl-3.5 pr-8 text-base font-semibold ${
              isLight ? 'border-slate-200 bg-white text-slate-900' : 'border-slate-700 bg-slate-800 text-white'
            }`}
          >
            {filters.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
          <ChevronDownIcon aria-hidden className={`pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${isLight ? 'text-slate-500' : 'text-slate-400'}`} />
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={text.close}
          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border transition ${
            isLight ? 'border-slate-200 bg-white hover:bg-slate-100' : 'border-slate-700 bg-slate-800 hover:bg-slate-700'
          }`}
        >
          <XMarkIcon className={`h-4 w-4 ${isLight ? 'text-slate-700' : 'text-white'}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4" style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom))' }}>
        {sections.length === 0 && (
          <p className={`px-1 py-6 text-center text-sm font-semibold ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>{text.noVehicle}</p>
        )}
        {sections.map(section => (
          <div key={section.key} className="mb-3">
            <h4 className={`mb-1 px-1 text-xs font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{section.label}</h4>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(46px, 1fr))' }}>
              {section.lines.map(line => {
                const isFollowed = line.id === followedId;
                return (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => { onClose(); followLine(isFollowed ? null : line); }}
                    aria-pressed={isFollowed}
                    aria-label={isFollowed ? text.stopFollowing(line.shortName) : text.follow(line.shortName)}
                    className="flex h-[46px] items-center justify-center transition active:scale-90"
                  >
                    <span className={`relative ${isRoundBadge(line) ? 'rounded-full' : 'rounded-lg'} ${isFollowed ? 'outline-2 outline-offset-2 outline-blue-500' : ''}`}>
                      <LineBadge line={line} size="sm" />
                      {isDisrupted(line) && (
                        <span
                          aria-hidden
                          className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-orange-600 text-[0.6875rem] font-extrabold leading-none"
                          style={{ color: '#ffffff' }}
                        >
                          !
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <p className="px-1 pb-4 pt-1 text-xs leading-relaxed text-slate-400">
          {running && <>{text.onlyRunning} </>}
          {text.dataFrom}{' '}
          <a href={BUS_TRACKER_REPO_URL} target="_blank" rel="noopener noreferrer" className="underline">Bus Tracker</a>
          {text.dataBy}
        </p>
      </div>
    </MapSheet>
  );
}
