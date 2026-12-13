import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { BoardSticky, CardAccent } from '../types/board';
import { CARD_ACCENTS } from '../utils/fileHelpers';

interface StickyCardProps {
  sticky: BoardSticky;
  isSelected: boolean;
  isTimeTraveling: boolean;
  isTransforming: boolean;
  dimmed?: boolean;
  onSelect: (id: string) => void;
  onStartDrag: (id: string, e: React.PointerEvent) => void;
  onStartResize: (id: string, e: React.PointerEvent) => void;
  onUpdateText: (id: string, text: string) => void;
  onUpdateAccent: (id: string, accent: CardAccent) => void;
  onDelete: (id: string) => void;
}

const ACCENT_KEYS: CardAccent[] = ['amber', 'cobalt', 'emerald', 'coral', 'neutral'];

export const StickyCard: React.FC<StickyCardProps> = ({
  sticky,
  isSelected,
  isTimeTraveling,
  isTransforming,
  dimmed = false,
  onSelect,
  onStartDrag,
  onStartResize,
  onUpdateText,
  onUpdateAccent,
  onDelete,
}) => {
  const accentStyle = CARD_ACCENTS[sticky.accent] || CARD_ACCENTS.amber;
  const [draft, setDraft] = useState(sticky.text);

  useEffect(() => {
    setDraft(sticky.text);
  }, [sticky.text]);

  const commit = () => {
    if (draft !== sticky.text) {
      onUpdateText(sticky.id, draft);
    }
  };

  return (
    <div
      style={{
        transform: `translate3d(${sticky.x}px, ${sticky.y}px, 0) rotate(${sticky.rotation}deg)`,
        width: `${sticky.width}px`,
        height: `${sticky.height}px`,
        zIndex: sticky.zIndex + 25,
        backgroundColor: accentStyle.stickyBg,
        borderColor: isSelected ? accentStyle.ring : accentStyle.stickyBorder,
      }}
      className={`absolute top-0 left-0 rounded-xl border shadow-sm flex flex-col select-none ${
        isTimeTraveling && !isTransforming ? 'time-travel-transition' : ''
      } ${isSelected ? 'border-2 shadow-md' : 'hover:shadow-md'} ${
        dimmed ? 'opacity-25 pointer-events-none transition-opacity duration-300' : ''
      }`}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-sticky-interactive="true"]')) return;
        e.stopPropagation();
        onSelect(sticky.id);
        if (!isTimeTraveling) {
          onStartDrag(sticky.id, e);
        }
      }}
    >
      {/* Top Drag Header */}
      <div className="h-7 px-2.5 flex items-center justify-between border-b border-black/5 cursor-grab active:cursor-grabbing shrink-0">
        <span className="text-[11px] font-medium text-slate-500">Note</span>
        {isSelected && !isTimeTraveling && (
          <div
            data-sticky-interactive="true"
            className="flex items-center gap-1"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {ACCENT_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                aria-label={`Couleur note ${CARD_ACCENTS[key].label}`}
                onClick={() => onUpdateAccent(sticky.id, key)}
                className={`w-3 h-3 rounded-full ${
                  sticky.accent === key ? 'ring-2 ring-offset-1 ring-slate-800' : ''
                }`}
                style={{ backgroundColor: CARD_ACCENTS[key].swatch }}
              />
            ))}
            <button
              type="button"
              onClick={() => onDelete(sticky.id)}
              title="Supprimer la note"
              aria-label="Supprimer la note"
              className="ml-1 p-0.5 rounded hover:bg-red-100 text-red-600 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Editable Content */}
      <textarea
        data-sticky-interactive="true"
        readOnly={isTimeTraveling}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onFocus={() => onSelect(sticky.id)}
        onPointerDown={(e) => e.stopPropagation()}
        placeholder="Écrivez une note sur le tableau..."
        className="flex-1 w-full resize-none bg-transparent px-3 py-2 text-[13px] text-slate-800 leading-relaxed outline-none placeholder:text-slate-400"
      />

      {isSelected && !isTimeTraveling && (
        <div
          data-sticky-interactive="true"
          title="Redimensionner la note"
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartResize(sticky.id, e);
          }}
          className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border-2 border-blue-600 cursor-nwse-resize shadow-xs"
        />
      )}
    </div>
  );
};
