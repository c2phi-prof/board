import React, { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { VignetteItem } from '../types/board';
import {
  describeMimeType,
  formatFileSize,
  formatShortDate,
} from '../utils/fileHelpers';

interface DocumentPreviewModalProps {
  item: VignetteItem | null;
  isTimeTraveling: boolean;
  onClose: () => void;
  onUpdateNote: (id: string, note: string) => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  item,
  isTimeTraveling,
  onClose,
  onUpdateNote,
}) => {
  const [noteDraft, setNoteDraft] = useState(item?.note || '');

  useEffect(() => {
    setNoteDraft(item?.note || '');
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  const descriptor = describeMimeType(item.mimeType, item.name);
  const isFolder = item.mimeType === 'application/vnd.google-apps.folder';
  const previewUrl = isFolder
    ? `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(item.id)}#list`
    : `https://drive.google.com/file/d/${encodeURIComponent(item.id)}/preview`;
  const sizeLabel = formatFileSize(item.size);

  const handleSaveNote = () => {
    if (!isTimeTraveling && noteDraft.trim() !== item.note) {
      onUpdateNote(item.id, noteDraft.trim());
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-8"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Aperçu de ${item.name}`}
        className="w-full max-w-5xl h-[86vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">{item.name}</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
              <span className="font-medium" style={{ color: descriptor.textTint }}>
                {descriptor.shortLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>Modifié le {formatShortDate(item.modifiedTime)}</span>
              {sizeLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{sizeLabel}</span>
                </>
              )}
              {item.ownerEmail && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-600">{item.ownerEmail}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {item.webViewLink && (
              <a
                href={item.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Ouvrir dans Drive
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l'aperçu"
              className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Embedded Google Drive Document Viewer */}
        <div className="flex-1 bg-slate-100 relative min-h-0">
          <iframe
            src={previewUrl}
            title={`Aperçu Google Drive de ${item.name}`}
            className="w-full h-full border-0"
            allow="autoplay"
          />
        </div>

        {/* Annotation Bar */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <label htmlFor="preview-note-input" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
            Note sur le tableau :
          </label>
          <input
            id="preview-note-input"
            type="text"
            readOnly={isTimeTraveling}
            value={noteDraft}
            maxLength={140}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={handleSaveNote}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveNote();
            }}
            placeholder={
              isTimeTraveling
                ? 'Mode lecture seule (voyage dans le temps)'
                : 'Ajoutez un repère ou commentaire visible sur la vignette...'
            }
            className="flex-1 text-sm px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 outline-none transition-colors"
          />
          {!isTimeTraveling && noteDraft.trim() !== item.note && (
            <button
              type="button"
              onClick={handleSaveNote}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
            >
              Enregistrer
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
