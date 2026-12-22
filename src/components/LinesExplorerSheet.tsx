import { useMemo } from 'react';
import { XMarkIcon } from '@heroicons/react/24/solid';
import { MapSheet } from './MapSheet';
import { LineBadge } from './LineBadge';
import type { AllLinesLine } from '../services/allLines';
import { groupLines } from '../utils/lineGroups';
import { tx } from '../i18n';

interface LinesExplorerSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lines: AllLinesLine[];
  onLineClick: (line: AllLinesLine) => void;
  language: 'fr' | 'en';
  theme?: 'light' | 'dark';
}

export const LinesExplorerSheet = ({
  isOpen,
  onClose,
  lines,
  onLineClick,
  language,
  theme = 'dark',
}: LinesExplorerSheetProps) => {
  const isLight = theme === 'light';
  const sections = useMemo(() => groupLines(lines, language), [lines, language]);
  const title = tx(language === 'fr').linesExplorerSheet.exploreLines;

  return (
    <MapSheet initialSnap={3} isOpen={isOpen} onClose={onClose} isLight={isLight} zIndex={100}>
          <div className="flex items-center justify-between px-5 py-3 flex-shrink-0">
            <h3 className={`text-base font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{title}</h3>
            <button
              onClick={onClose}
              className={`w-9 h-9 flex items-center justify-center rounded-full border transition ${
                isLight
                  ? 'bg-white border-slate-200 hover:bg-slate-100'
                  : 'bg-slate-800 border-slate-700 hover:bg-slate-700'
              }`}
            >
              <XMarkIcon className={`w-4 h-4 ${isLight ? 'text-slate-700' : 'text-white'}`} />
            </button>
          </div>

          <div
            className="overflow-y-auto flex-1 px-5"
            style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom))' }}
          >
            {sections.map(section => (
              <div key={section.key} className="mb-5">
                <h4 className={`mb-2 px-1 text-xs font-semibold uppercase tracking-wider ${
                  isLight ? 'text-slate-500' : 'text-slate-400'
                }`}>
                  {section.label}
                </h4>
                <div className="grid grid-cols-4 gap-2.5">
                  {section.lines.map(line => (
                    <button
                      key={line.id}
                      onClick={() => onLineClick(line)}
                      className={`flex min-h-[56px] items-center justify-center overflow-hidden rounded-2xl px-1.5 py-3 transition active:scale-95 ${
                        isLight
                          ? 'bg-white border border-slate-200 shadow-[0_8px_20px_rgba(148,163,184,0.16)]'
                          : 'bg-slate-800 border border-slate-700'
                      }`}
                    >
                      <LineBadge line={line} size="md" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
    </MapSheet>
  );
};
