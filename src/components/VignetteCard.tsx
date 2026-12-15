import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpToLine,
  ExternalLink,
  Eye,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  Lock,
  Presentation,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { CardAccent, VignetteItem } from '../types/board';
import {
  CARD_ACCENTS,
  describeMimeType,
  formatFileSize,
  formatShortDate,
} from '../utils/fileHelpers';
import {
  fetchAuthenticatedImageBlob,
  getDriveCoverThumbnailUrl,
  getHighResThumbnailUrl,
} from '../services/googleDrive';
import {
  ExtractedDocCover,
  extractDocCoverImage,
  isDocCoverExtractable,
} from '../services/docCoverExtractor';

interface VignetteCardProps {
  item: VignetteItem;
  isSelected: boolean;
  isTimeTraveling: boolean;
  isDraggingOrTransforming: boolean;
  zoom: number;
  accessToken: string | null;
  coverVerifyNonce?: number;
  extractedCover?: ExtractedDocCover | null;
  dimmed?: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onStartDrag: (id: string, e: React.PointerEvent) => void;
  onStartResize: (id: string, e: React.PointerEvent) => void;
  onStartRotate: (id: string, e: React.PointerEvent) => void;
  onPreview: (item: VignetteItem) => void;
  onUpdateNote: (id: string, note: string) => void;
  onUpdateAccent: (id: string, accent: CardAccent) => void;
  onToggleLock: (id: string) => void;
  onResetRotation: (id: string) => void;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
  onRemove: (id: string) => void;
}

const ACCENT_KEYS: CardAccent[] = ['neutral', 'cobalt', 'emerald', 'amber', 'coral', 'slate'];

function buildCoverCandidates(
  item: VignetteItem,
  extractedCover?: ExtractedDocCover | null
): string[] {
  if (item.mimeType === 'application/vnd.google-apps.folder') {
    return [];
  }
  const candidates: string[] = [];

  // Prefer directly extracted embedded cover images / built-in doc thumbnails from .doc/.docx/Google Docs
  if (
    extractedCover?.url &&
    (extractedCover.source === 'embedded-image' || extractedCover.source === 'doc-thumbnail')
  ) {
    candidates.push(extractedCover.url);
  }

  const highRes = getHighResThumbnailUrl(item.thumbnailLink);
  if (highRes && !candidates.includes(highRes)) candidates.push(highRes);
  if (item.thumbnailLink && !candidates.includes(item.thumbnailLink)) {
    candidates.push(item.thumbnailLink);
  }
  if (item.id && !item.missingInDrive) {
    const canonicalCover = getDriveCoverThumbnailUrl(item.id, 640);
    if (!candidates.includes(canonicalCover)) {
      candidates.push(canonicalCover);
    }
  }

  // Fallback to rendered first-page document cover if Drive thumbnails fail (e.g. iframe cookie restrictions)
  if (
    extractedCover?.url &&
    extractedCover.source === 'rendered-page' &&
    !candidates.includes(extractedCover.url)
  ) {
    candidates.push(extractedCover.url);
  }

  return candidates;
}

export const VignetteCard: React.FC<VignetteCardProps> = ({
  item,
  isSelected,
  isTimeTraveling,
  isDraggingOrTransforming,
  zoom,
  accessToken,
  coverVerifyNonce = 0,
  extractedCover = null,
  dimmed = false,
  onSelect,
  onStartDrag,
  onStartResize,
  onStartRotate,
  onPreview,
  onUpdateNote,
  onUpdateAccent,
  onToggleLock,
  onResetRotation,
  onBringToFront,
  onSendToBack,
  onRemove,
}) => {
  const descriptor = describeMimeType(item.mimeType, item.name);
  const accentStyle = CARD_ACCENTS[item.accent] || CARD_ACCENTS.neutral;

  const [localExtractedCover, setLocalExtractedCover] = useState<ExtractedDocCover | null>(null);
  const effectiveExtractedCover = extractedCover || localExtractedCover;

  const initialCandidates = buildCoverCandidates(item, effectiveExtractedCover);
  const candidatesRef = useRef<string[]>(initialCandidates);
  const candidateIdxRef = useRef<number>(0);

  const [imgSrc, setImgSrc] = useState<string | null>(initialCandidates[0] || null);
  const [imgFailed, setImgFailed] = useState<boolean>(initialCandidates.length === 0);
  const [triedAuthBlob, setTriedAuthBlob] = useState(false);
  const blobUrlRef = useRef<string | null>(null);

  const [editingNote, setEditingNote] = useState(false);
  const [draftNote, setDraftNote] = useState(item.note);

  useEffect(() => {
    setDraftNote(item.note);
  }, [item.note]);

  // Lazily extract cover image for doc files (.doc, .docx, Google Docs, .odt, .pptx) if not already provided
  useEffect(() => {
    if (extractedCover) {
      setLocalExtractedCover(null);
      return;
    }
    if (
      !accessToken ||
      item.missingInDrive ||
      !isDocCoverExtractable(item.mimeType, item.name)
    ) {
      return;
    }

    let cancelled = false;
    extractDocCoverImage(accessToken, item)
      .then((cover) => {
        if (!cancelled && cover) {
          setLocalExtractedCover(cover);
        }
      })
      .catch(() => {
        // Silent fallback to standard Drive thumbnail
      });

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    extractedCover,
    item.id,
    item.mimeType,
    item.name,
    item.modifiedTime,
    item.missingInDrive,
    coverVerifyNonce,
  ]);

  useEffect(() => {
    const nextCandidates = buildCoverCandidates(item, effectiveExtractedCover);
    candidatesRef.current = nextCandidates;
    candidateIdxRef.current = 0;
    setImgSrc(nextCandidates[0] || null);
    setImgFailed(nextCandidates.length === 0);
    setTriedAuthBlob(false);
  }, [
    item.thumbnailLink,
    item.id,
    item.mimeType,
    item.missingInDrive,
    accessToken,
    coverVerifyNonce,
    effectiveExtractedCover?.url,
    effectiveExtractedCover?.source,
  ]);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  const handleImageError = async () => {
    const nextIdx = candidateIdxRef.current + 1;
    if (nextIdx < candidatesRef.current.length) {
      candidateIdxRef.current = nextIdx;
      setImgSrc(candidatesRef.current[nextIdx]);
      setImgFailed(false);
      return;
    }

    if (!triedAuthBlob && accessToken && item.mimeType.startsWith('image/')) {
      setTriedAuthBlob(true);
      const blobUrl = await fetchAuthenticatedImageBlob(accessToken, item.id);
      if (blobUrl) {
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = blobUrl;
        setImgSrc(blobUrl);
        setImgFailed(false);
        return;
      }
    }
    setImgFailed(true);
  };

  const commitNote = () => {
    setEditingNote(false);
    const trimmed = draftNote.trim();
    if (trimmed !== item.note) {
      onUpdateNote(item.id, trimmed);
    }
  };

  const renderFallbackArtwork = () => {
    const IconComp =
      descriptor.category === 'folder'
        ? Folder
        : descriptor.category === 'sheet'
        ? FileSpreadsheet
        : descriptor.category === 'slide'
        ? Presentation
        : descriptor.category === 'image'
        ? FileImage
        : descriptor.category === 'video'
        ? FileVideo
        : descriptor.category === 'audio'
        ? FileAudio
        : FileText;

    return (
      <div
        className="w-full h-full flex flex-col justify-between p-4 select-none"
        style={{ backgroundColor: descriptor.bgTint }}
      >
        <div className="flex items-center justify-between">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-white border border-slate-200/80"
            style={{ color: descriptor.accentHex }}
          >
            <IconComp className="w-4 h-4" />
          </div>
          <span
            className="text-[11px] font-mono font-medium"
            style={{ color: descriptor.textTint }}
          >
            {descriptor.shortLabel}
          </span>
        </div>

        {/* Minimal document page wireframe */}
        <div className="space-y-2 mt-3 opacity-75">
          <div className="h-2 rounded bg-slate-900/12 w-5/6" />
          <div className="h-2 rounded bg-slate-900/10 w-3/4" />
          <div className="h-2 rounded bg-slate-900/8 w-2/3" />
          {descriptor.category === 'sheet' && (
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <div className="h-3 rounded bg-white/80 border border-slate-200/60" />
              <div className="h-3 rounded bg-white/80 border border-slate-200/60" />
              <div className="h-3 rounded bg-white/80 border border-slate-200/60" />
            </div>
          )}
        </div>
      </div>
    );
  };

  const sizeLabel = formatFileSize(item.size);
  const dateLabel = formatShortDate(item.modifiedTime);

  return (
    <div
      data-vignette-id={item.id}
      style={{
        transform: `translate3d(${item.x}px, ${item.y}px, 0) rotate(${item.rotation}deg)`,
        width: `${item.width}px`,
        height: `${item.height}px`,
        zIndex: item.zIndex + 20,
        borderColor: isSelected ? accentStyle.ring : accentStyle.border,
      }}
      className={`group absolute top-0 left-0 rounded-xl bg-white select-none flex flex-col ${
        isTimeTraveling && !isDraggingOrTransforming ? 'time-travel-transition' : ''
      } ${
        isSelected
          ? 'border-2 shadow-lg ring-4 ring-blue-600/10'
          : 'border shadow-sm hover:shadow-md'
      } ${item.missingInDrive ? 'opacity-80' : ''} ${
        dimmed ? 'opacity-25 pointer-events-none transition-opacity duration-300' : ''
      }`}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-card-interactive="true"]')) {
          return;
        }
        e.stopPropagation();
        onSelect(item.id, e.shiftKey || e.metaKey || e.ctrlKey);
        if (!isTimeTraveling && !item.locked) {
          onStartDrag(item.id, e);
        }
      }}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-card-interactive="true"]')) {
          return;
        }
        e.stopPropagation();
        onPreview(item);
      }}
    >
      {/* Top Color Marker Strip (thin top hairline for non-neutral accent) */}
      {item.accent !== 'neutral' && (
        <div
          className="h-1 w-full rounded-t-[10px] shrink-0"
          style={{ backgroundColor: accentStyle.swatch }}
        />
      )}

      {/* Contextual Floating Action Bar when selected */}
      {isSelected && !isTimeTraveling && (
        <div
          data-card-interactive="true"
          className="absolute -top-12 left-0 flex items-center gap-1 bg-white border border-slate-200 rounded-lg shadow-md px-1.5 py-1 z-50 whitespace-nowrap"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Color Accent Swatches */}
          <div className="flex items-center gap-1 pr-1.5 mr-1 border-r border-slate-200">
            {ACCENT_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                title={`Couleur : ${CARD_ACCENTS[key].label}`}
                aria-label={`Couleur ${CARD_ACCENTS[key].label}`}
                onClick={() => onUpdateAccent(item.id, key)}
                className={`w-4 h-4 rounded-full transition-transform hover:scale-110 ${
                  item.accent === key ? 'ring-2 ring-offset-1 ring-slate-900' : ''
                }`}
                style={{ backgroundColor: CARD_ACCENTS[key].swatch }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => onPreview(item)}
            title="Aperçu du document"
            aria-label="Aperçu du document"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-700 hover:text-slate-950 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>

          {item.webViewLink && (
            <a
              href={item.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              title="Ouvrir dans Google Drive"
              aria-label="Ouvrir dans Google Drive"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700 hover:text-slate-950 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <button
            type="button"
            onClick={() => onToggleLock(item.id)}
            title={item.locked ? 'Déverrouiller la position' : 'Verrouiller la position'}
            aria-label={item.locked ? 'Déverrouiller' : 'Verrouiller'}
            className={`p-1.5 rounded hover:bg-slate-100 transition-colors ${
              item.locked ? 'text-amber-600' : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            {item.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onBringToFront(item.id)}
            title="Mettre au premier plan"
            aria-label="Premier plan"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-700 hover:text-slate-950 transition-colors"
          >
            <ArrowUpToLine className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onSendToBack(item.id)}
            title="Envoyer à l'arrière-plan"
            aria-label="Arrière-plan"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-700 hover:text-slate-950 transition-colors"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </button>

          {item.rotation !== 0 && (
            <button
              type="button"
              onClick={() => onResetRotation(item.id)}
              title="Remettre à 0°"
              aria-label="Remettre la rotation à zéro"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-700 hover:text-slate-950 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="h-4 w-px bg-slate-200 mx-0.5" />
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            title="Retirer cette fiche du tableau"
            aria-label="Retirer cette fiche du tableau"
            className="p-1.5 rounded hover:bg-red-50 text-slate-500 hover:text-red-600 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Thumbnail Preview Region */}
      <div
        className={`relative flex-1 min-h-0 overflow-hidden bg-slate-50 border-b border-slate-100 ${
          item.accent === 'neutral' ? 'rounded-t-[11px]' : ''
        }`}
      >
        {imgSrc && !imgFailed ? (
          <img
            src={imgSrc}
            alt={item.name}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={handleImageError}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          renderFallbackArtwork()
        )}

        {/* Top-Right Corner Controls: Lock indicator + Trash button to remove from board */}
        <div
          data-card-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-2 right-2 flex items-center gap-1 z-20"
        >
          {item.locked && (
            <div
              title="Position verrouillée"
              className="w-7 h-7 rounded-lg bg-white/92 border border-slate-200 flex items-center justify-center text-amber-600 shadow-xs"
            >
              <Lock className="w-3.5 h-3.5" />
            </div>
          )}

          {!isTimeTraveling && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemove(item.id);
              }}
              title="Retirer cette fiche du tableau"
              aria-label={`Retirer ${item.name} du tableau`}
              className={`w-7 h-7 rounded-lg bg-white/92 hover:bg-red-50 border border-slate-200/90 hover:border-red-300 text-slate-500 hover:text-red-600 flex items-center justify-center shadow-xs transition-all touch-manipulation ${
                isSelected
                  ? 'opacity-100'
                  : 'opacity-80 sm:opacity-55 sm:group-hover:opacity-100 focus:opacity-100'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Missing in Drive Notice */}
        {item.missingInDrive && (
          <div className="absolute bottom-2 left-2 right-2 bg-amber-50/95 border border-amber-200 rounded-md px-2 py-1 flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            <span className="truncate">Absent du dossier Drive</span>
          </div>
        )}
      </div>

      {/* Document Footer Metadata & Note */}
      <div className="px-3 py-2.5 bg-white rounded-b-[11px] shrink-0">
        <div
          className="text-[13px] font-semibold text-slate-900 truncate leading-snug"
          title={item.name}
        >
          {item.name}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate tabular-nums">
          <span className="font-medium" style={{ color: descriptor.textTint }}>
            {descriptor.shortLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{dateLabel}</span>
          {sizeLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{sizeLabel}</span>
            </>
          )}
        </div>

        {/* Inline Note Area */}
        {(editingNote || item.note || (isSelected && !isTimeTraveling)) && (
          <div
            data-card-interactive="true"
            className="mt-2 pt-2 border-t border-slate-100"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {editingNote && !isTimeTraveling ? (
              <input
                type="text"
                autoFocus
                value={draftNote}
                maxLength={140}
                onChange={(e) => setDraftNote(e.target.value)}
                onBlur={commitNote}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitNote();
                  if (e.key === 'Escape') {
                    setDraftNote(item.note);
                    setEditingNote(false);
                  }
                }}
                placeholder="Ajouter une annotation..."
                className="w-full text-xs text-slate-800 bg-slate-50 border border-blue-400 rounded px-2 py-1 outline-none"
              />
            ) : (
              <button
                type="button"
                disabled={isTimeTraveling}
                onClick={() => !isTimeTraveling && setEditingNote(true)}
                className={`w-full text-left text-xs truncate block transition-colors ${
                  item.note
                    ? 'text-slate-700 hover:text-slate-950'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                {item.note || 'Ajouter une note...'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Manipulation Handles (only when selected, unlocked, and in live mode) */}
      {isSelected && !item.locked && !isTimeTraveling && (
        <>
          {/* Rotation Handle */}
          <button
            type="button"
            data-card-interactive="true"
            title="Faire pivoter la vignette"
            aria-label="Faire pivoter la vignette"
            onPointerDown={(e) => {
              e.stopPropagation();
              onStartRotate(item.id, e);
            }}
            className="absolute -bottom-10 left-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white border-2 border-blue-600 text-blue-600 shadow-md flex items-center justify-center cursor-grab active:cursor-grabbing hover:bg-blue-50 transition-transform active:scale-110 touch-manipulation z-50"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          {/* Bottom-Right Resize Handle with expanded touch target */}
          <div
            data-card-interactive="true"
            title="Redimensionner la vignette"
            onPointerDown={(e) => {
              e.stopPropagation();
              onStartResize(item.id, e);
            }}
            className="absolute -bottom-2.5 -right-2.5 w-7 h-7 rounded-lg bg-white border-2 border-blue-600 cursor-nwse-resize shadow-md flex items-center justify-center hover:scale-110 active:scale-125 transition-transform touch-manipulation z-50"
          >
            <div className="w-2 h-2 rounded-xs bg-blue-600" />
          </div>
        </>
      )}
    </div>
  );
};
