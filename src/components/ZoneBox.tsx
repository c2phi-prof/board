import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { BoardZone, CardAccent } from '../types/board';
import { CARD_ACCENTS } from '../utils/fileHelpers';

interface ZoneBoxProps {
  zone: BoardZone;
  isSelected: boolean;
  isTimeTraveling: boolean;
  isTransforming: boolean;
  dimmed?: boolean;
  onSelect: (id: string) => void;
  onStartDrag: (id: string, e: React.PointerEvent) => void;
  onStartResize: (id: string, e: React.PointerEvent) => void;
  onRename: (id: string, title: string) => void;
  onUpdateAccent: (id: string, accent: CardAccent) => void;
  onDelete: (id: string) => void;
}

const ACCENT_KEYS: CardAccent[] = ['neutral', 'cobalt', 'emerald', 'amber', 'coral', 'slate'];

export const ZoneBox: React.FC<ZoneBoxProps> = ({
  zone,
  isSelected,
  isTimeTraveling,
  isTransforming,
  dimmed = false,
  onSelect,
  onStartDrag,
  onStartResize,
  onRename,
  onUpdateAccent,
  onDelete,
}) => {
  const accentStyle = CARD_ACCENTS[zone.accent] || CARD_ACCENTS.cobalt;
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(zone.title);

  useEffect(() => {
    setDraftTitle(zone.title);
  }, [zone.title]);

  const commitTitle = () => {
    setEditing(false);
    const cleaned = draftTitle.trim() || 'Zone sans titre';
    if (cleaned !== zone.title) {
      onRename(zone.id, cleaned);
    }
  };

  return (
    <div
      style={{
        transform: `translate3d(${zone.x}px, ${zone.y}px, 0)`,
        width: `${zone.width}px`,
        height: `${zone.height}px`,
        zIndex: zone.zIndex,
        backgroundColor: accentStyle.zoneBg,
        borderColor: isSelected ? accentStyle.ring : accentStyle.border,
      }}
      className={`absolute top-0 left-0 rounded-2xl border-2 border-dashed select-none ${
        isTimeTraveling && !isTransforming ? 'time-travel-transition' : ''
      } ${dimmed ? 'opacity-25 pointer-events-none transition-opacity duration-300' : ''}`}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-zone-interactive="true"]')) return;
        e.stopPropagation();
        onSelect(zone.id);
        if (!isTimeTraveling) {
          onStartDrag(zone.id, e);
        }
      }}
    >
      {/* Zone Header Title */}
      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
        {editing && !isTimeTraveling ? (
          <input
            data-zone-interactive="true"
            type="text"
            autoFocus
            value={draftTitle}
            maxLength={64}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setDraftTitle(zone.title);
                setEditing(false);
              }
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="text-sm font-semibold text-slate-900 bg-white border border-blue-500 rounded px-2 py-0.5 outline-none"
          />
        ) : (
          <button
            data-zone-interactive="true"
            type="button"
            disabled={isTimeTraveling}
            onDoubleClick={() => !isTimeTraveling && setEditing(true)}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(zone.id);
            }}
            className="text-sm font-semibold text-slate-800 hover:text-slate-950 text-left truncate"
            title="Double-cliquez pour renommer la zone"
          >
            {zone.title}
          </button>
        )}

        {isSelected && !isTimeTraveling && (
          <div
            data-zone-interactive="true"
            className="flex items-center gap-1 bg-white/95 border border-slate-200 rounded-lg px-1.5 py-1 shadow-xs"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {ACCENT_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                aria-label={`Couleur de zone ${CARD_ACCENTS[key].label}`}
                onClick={() => onUpdateAccent(zone.id, key)}
                className={`w-3.5 h-3.5 rounded-full ${
                  zone.accent === key ? 'ring-2 ring-offset-1 ring-slate-900' : ''
                }`}
                style={{ backgroundColor: CARD_ACCENTS[key].swatch }}
              />
            ))}
            <div className="w-px h-3.5 bg-slate-200 mx-0.5" />
            <button
              type="button"
              onClick={() => onDelete(zone.id)}
              title="Supprimer cette zone"
              aria-label="Supprimer cette zone"
              className="p-1 rounded hover:bg-red-50 text-red-600 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom-Right Resize Handle */}
      {isSelected && !isTimeTraveling && (
        <div
          data-zone-interactive="true"
          title="Redimensionner la zone"
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartResize(zone.id, e);
          }}
          className="absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-sm bg-white border-2 border-blue-600 cursor-nwse-resize shadow-xs"
        />
      )}
    </div>
  );
};
