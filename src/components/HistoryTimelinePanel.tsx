import React, { useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FolderTree,
  History,
  Pause,
  Play,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { HistoryEntry } from '../types/board';
import { formatHistoryTimestamp, formatRelativeTime } from '../utils/fileHelpers';

interface HistoryTimelinePanelProps {
  history: HistoryEntry[];
  activeIndex: number;
  headIndex: number;
  isDrawerOpen: boolean;
  isReplaying: boolean;
  isRetracted?: boolean;
  onToggleDrawer: () => void;
  onOpenSubdirectoryExplorer?: () => void;
  onSelectIndex: (index: number) => void;
  onRestoreIndex: (index: number) => void;
  onReturnToPresent: () => void;
  onToggleReplay: () => void;
  onSetMilestoneName: (entryId: string, name: string) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
}


export const HistoryTimelinePanel: React.FC<HistoryTimelinePanelProps> = ({
  history,
  activeIndex,
  headIndex,
  isDrawerOpen,
  isReplaying,
  isRetracted = false,
  onToggleDrawer,
  onOpenSubdirectoryExplorer,
  onSelectIndex,
  onRestoreIndex,
  onReturnToPresent,
  onToggleReplay,
  onSetMilestoneName,
  onExportJson,
  onImportJson,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'milestones'>('all');
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [milestoneDraft, setMilestoneDraft] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isTimeTraveling = activeIndex >= 0 && activeIndex < headIndex;
  const activeEntry = history[activeIndex] || null;

  const filteredList = useMemo(() => {
    const indexed = history.map((entry, index) => ({ entry, index })).reverse();
    if (filterMode === 'milestones') {
      return indexed.filter(({ entry }) => Boolean(entry.milestoneName));
    }
    return indexed;
  }, [history, filterMode]);

  const milestoneCount = useMemo(
    () => history.filter((e) => Boolean(e.milestoneName)).length,
    [history]
  );

  if (history.length === 0) return null;

  const maxIndex = Math.max(0, history.length - 1);

  return (
    <>
      {/* Top Banner when actively browsing a past moment */}
      {isTimeTraveling && activeEntry && (
        <div className="fixed top-[72px] left-1/2 -translate-x-1/2 z-40 max-w-[92vw] bg-slate-900 text-white rounded-xl shadow-lg px-4 py-2.5 flex flex-wrap items-center gap-4 border border-slate-700">
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-4 h-4 text-blue-400 shrink-0" />
            <div className="text-xs leading-tight">
              <span className="font-semibold">Voyage dans le temps</span>
              <span className="mx-1.5 text-slate-400">·</span>
              <span className="font-mono tabular-nums text-slate-200">
                {formatHistoryTimestamp(activeEntry.timestamp)}
              </span>
              <span className="mx-1.5 text-slate-400">·</span>
              <span className="text-slate-300 truncate max-w-[240px] inline-block align-bottom">
                {activeEntry.milestoneName || activeEntry.actionLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRestoreIndex(activeIndex)}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restaurer cet état
            </button>
            <button
              type="button"
              onClick={onReturnToPresent}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap"
            >
              Revenir au présent
            </button>
          </div>
        </div>
      )}

      {/* Floating Bottom Time-Travel Scrubber Bar */}
      <div
        className={`fixed bottom-14 left-1/2 -translate-x-1/2 z-30 retractable-bottom ${
          isRetracted ? 'is-retracted' : ''
        } ${isDrawerOpen ? 'lg:left-[calc(50%-180px)]' : ''}`}
      >
        <div className="bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-md px-3.5 py-2.5 flex items-center gap-3 w-[min(680px,92vw)]">
          {/* Replay Play/Pause */}
          <button
            type="button"
            onClick={onToggleReplay}
            disabled={history.length < 2}
            title={isReplaying ? 'Mettre en pause le replay' : "Rejouer l'évolution du tableau"}
            aria-label={isReplaying ? 'Pause replay' : 'Rejouer historique'}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center shrink-0 transition-colors disabled:opacity-40"
          >
            {isReplaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          {/* Step Backward / Forward */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onSelectIndex(Math.max(0, activeIndex - 1))}
              disabled={activeIndex <= 0}
              title="État précédent"
              aria-label="État précédent"
              className="w-7 h-7 rounded-md hover:bg-slate-100 text-slate-600 flex items-center justify-center disabled:opacity-35 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectIndex(Math.min(maxIndex, activeIndex + 1))}
              disabled={activeIndex >= maxIndex}
              title="État suivant"
              aria-label="État suivant"
              className="w-7 h-7 rounded-md hover:bg-slate-100 text-slate-600 flex items-center justify-center disabled:opacity-35 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Scrubber Slider + Active Label */}
          <div className="flex-1 min-w-0 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-medium text-slate-800 truncate">
                {activeEntry
                  ? activeEntry.milestoneName
                    ? `Jalon : ${activeEntry.milestoneName}`
                    : activeEntry.actionLabel
                  : 'Historique'}
              </span>
              <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                {activeEntry ? formatHistoryTimestamp(activeEntry.timestamp) : ''}
                <span className="mx-1.5 text-slate-300">/</span>
                {activeIndex + 1} sur {history.length}
              </span>
            </div>

            <div className="relative flex items-center">
              <input
                type="range"
                aria-label="Curseur temporel de l'historique du tableau"
                min={0}
                max={maxIndex}
                step={1}
                value={Math.max(0, activeIndex)}
                onChange={(e) => onSelectIndex(Number(e.target.value))}
                className="timeline-scrubber w-full"
              />
            </div>
          </div>

          {/* Open Subdirectory Explorer */}
          {onOpenSubdirectoryExplorer && (
            <button
              type="button"
              onClick={onOpenSubdirectoryExplorer}
              title="Explorer et utiliser les sous-répertoires Drive"
              className="px-2.5 h-8 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <FolderTree className="w-3.5 h-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Sous-dossiers</span>
            </button>
          )}

          {/* Open / Close Full History Drawer */}
          <button
            type="button"
            onClick={onToggleDrawer}
            className={`px-3 h-8 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              isDrawerOpen
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Journal</span>
          </button>
        </div>
      </div>

      {/* Right-Hand Detailed History & Milestones Drawer */}
      {isDrawerOpen && (
        <aside
          aria-label="Journal d'historique et voyage dans le temps"
          className="fixed top-14 right-0 bottom-0 w-full sm:w-[360px] bg-white border-l border-slate-200 shadow-lg z-40 flex flex-col"
        >
          {/* Drawer Header */}
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Historique temporel</h2>
              <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                {history.length} état{history.length > 1 ? 's' : ''} enregistré
                {history.length > 1 ? 's' : ''} automatiquement
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleDrawer}
              aria-label="Fermer l'historique"
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Filter Tabs & Backup Actions */}
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-slate-50/70">
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tout ({history.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('milestones')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterMode === 'milestones'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Jalons ({milestoneCount})
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onExportJson}
                title="Exporter tout l'historique (JSON)"
                aria-label="Exporter l'historique"
                className="p-1.5 rounded-md hover:bg-slate-200/70 text-slate-600 hover:text-slate-900 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Importer une sauvegarde d'historique (JSON)"
                aria-label="Importer une sauvegarde"
                className="p-1.5 rounded-md hover:bg-slate-200/70 text-slate-600 hover:text-slate-900 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportJson(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Chronological Snapshot List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredList.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-700">Aucun jalon nommé</p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Cliquez sur l'icône signet d'un état pour le marquer comme jalon de référence.
                </p>
              </div>
            ) : (
              filteredList.map(({ entry, index }) => {
                const isSelected = index === activeIndex;
                const isHead = index === headIndex;
                const isEditingThis = editingMilestoneId === entry.id;

                return (
                  <div
                    key={entry.id}
                    className={`px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/75' : 'hover:bg-slate-50'
                    }`}
                    onClick={() => onSelectIndex(index)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500">
                          <span>#{index + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatHistoryTimestamp(entry.timestamp)}</span>
                          {isHead && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans font-semibold text-blue-700">Actuel</span>
                            </>
                          )}
                        </div>

                        <p className="text-[13px] font-semibold text-slate-900 mt-0.5 leading-snug">
                          {entry.actionLabel}
                        </p>

                        {entry.details && (
                          <p className="text-xs text-slate-500 mt-0.5 truncate">{entry.details}</p>
                        )}

                        <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                          {entry.vignetteCount} vignette{entry.vignetteCount > 1 ? 's' : ''}
                          <span className="mx-1.5">·</span>
                          {formatRelativeTime(entry.timestamp)}
                        </div>
                      </div>

                      {/* Bookmark / Milestone Trigger */}
                      <button
                        type="button"
                        title={
                          entry.milestoneName
                            ? 'Modifier le nom du jalon'
                            : 'Nommer cet état comme jalon'
                        }
                        aria-label="Nommer comme jalon"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingMilestoneId(entry.id);
                          setMilestoneDraft(entry.milestoneName || '');
                        }}
                        className={`p-1.5 rounded-md transition-colors shrink-0 ${
                          entry.milestoneName
                            ? 'text-blue-600 bg-blue-100/70 hover:bg-blue-100'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Milestone Name Display or Inline Editor */}
                    {isEditingThis ? (
                      <form
                        className="mt-2 flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={(e) => {
                          e.preventDefault();
                          onSetMilestoneName(entry.id, milestoneDraft.trim());
                          setEditingMilestoneId(null);
                        }}
                      >
                        <input
                          type="text"
                          autoFocus
                          value={milestoneDraft}
                          maxLength={60}
                          onChange={(e) => setMilestoneDraft(e.target.value)}
                          placeholder="Nom du jalon (ex: Version cours 1)"
                          className="flex-1 text-xs px-2 py-1 rounded border border-blue-400 bg-white outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                        >
                          OK
                        </button>
                      </form>
                    ) : (
                      entry.milestoneName && (
                        <div className="mt-1.5 text-xs font-medium text-blue-700 flex items-center gap-1">
                          <Bookmark className="w-3 h-3 shrink-0" />
                          <span className="truncate">{entry.milestoneName}</span>
                        </div>
                      )
                    )}

                    {/* Restore CTA when this past state is selected */}
                    {isSelected && !isHead && (
                      <div
                        className="mt-2.5 pt-2 border-t border-blue-100 flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onRestoreIndex(index)}
                          className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restaurer cet état
                        </button>
                        <button
                          type="button"
                          onClick={onReturnToPresent}
                          className="px-2.5 py-1.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
                        >
                          Présent
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}
    </>
  );
};
