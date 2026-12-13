import React, { useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Edit2,
  Trash2,
  X,
} from 'lucide-react';
import { BoardLink, RelationshipType } from '../types/board';

interface CanvasLinksOverlayProps {
  links: BoardLink[];
  itemsMap: Map<string, { x: number; y: number; width: number; height: number; title: string }>;
  selectedLinkIds?: string[];
  hiddenLayerIds?: Set<string>;
  highlightedLinkIds?: Set<string> | null;
  onSelectLink?: (linkId: string) => void;
  onUpdateLink?: (link: BoardLink) => void;
  onDeleteLink?: (linkId: string) => void;
  linkingSourceId?: string | null;
  linkingPointerPos?: { x: number; y: number } | null;
  zoom: number;
}

const LINK_COLOR_OPTIONS = [
  { name: 'Cobalt', hex: '#2563EB' },
  { name: 'Émeraude', hex: '#059669' },
  { name: 'Ambre', hex: '#D97706' },
  { name: 'Corail', hex: '#DC2626' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Taupe', hex: '#78716C' },
];

export const CanvasLinksOverlay: React.FC<CanvasLinksOverlayProps> = ({
  links,
  itemsMap,
  selectedLinkIds = [],
  hiddenLayerIds = new Set(),
  highlightedLinkIds = null,
  onSelectLink,
  onUpdateLink,
  onDeleteLink,
  linkingSourceId,
  linkingPointerPos,
  zoom,
}) => {
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');

  // Calculate connection points between two rectangles
  const calculateEndpoints = (
    from: { x: number; y: number; width: number; height: number },
    to: { x: number; y: number; width: number; height: number }
  ) => {
    const fromCenter = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const toCenter = { x: to.x + to.width / 2, y: to.y + to.height / 2 };

    const dx = toCenter.x - fromCenter.x;
    const dy = toCenter.y - fromCenter.y;

    // Determine exit edge for source and entry edge for target
    let startX = fromCenter.x;
    let startY = fromCenter.y;
    let endX = toCenter.x;
    let endY = toCenter.y;

    if (Math.abs(dx) > Math.abs(dy)) {
      // Horizontal dominant
      if (dx > 0) {
        startX = from.x + from.width;
        endX = to.x;
      } else {
        startX = from.x;
        endX = to.x + to.width;
      }
    } else {
      // Vertical dominant
      if (dy > 0) {
        startY = from.y + from.height;
        endY = to.y;
      } else {
        startY = from.y;
        endY = to.y + to.height;
      }
    }

    return { startX, startY, endX, endY, fromCenter, toCenter };
  };

  const visibleLinks = links.filter((link) => {
    if (link.layerId && hiddenLayerIds.has(link.layerId)) return false;
    return true;
  });

  return (
    <>
      <svg
        className="absolute inset-0 pointer-events-none overflow-visible z-10"
        style={{ width: '100%', height: '100%' }}
      >
        <defs>
          {/* Arrow markers for each preset color */}
          {LINK_COLOR_OPTIONS.map((c) => (
            <React.Fragment key={c.hex}>
              <marker
                id={`arrow-end-${c.hex.replace('#', '')}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill={c.hex} />
              </marker>
              <marker
                id={`arrow-start-${c.hex.replace('#', '')}`}
                viewBox="0 0 10 10"
                refX="2"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto"
              >
                <path d="M 8 1.5 L 0 5 L 8 8.5 z" fill={c.hex} />
              </marker>
            </React.Fragment>
          ))}
          <marker
            id="arrow-end-default"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#2563EB" />
          </marker>
          <marker
            id="arrow-start-default"
            viewBox="0 0 10 10"
            refX="2"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 8 1.5 L 0 5 L 8 8.5 z" fill="#2563EB" />
          </marker>
        </defs>

        {/* Existing Links */}
        {visibleLinks.map((link) => {
          const from = itemsMap.get(link.fromId);
          const to = itemsMap.get(link.toId);
          if (!from || !to) return null;

          const isSelected = selectedLinkIds.includes(link.id);
          const isHighlighted =
            highlightedLinkIds === null || highlightedLinkIds.has(link.id);

          const { startX, startY, endX, endY } = calculateEndpoints(from, to);

          // Cubic Bezier curve control points
          const dx = endX - startX;
          const dy = endY - startY;
          const curvature = 0.45;
          const cx1 = startX + dx * curvature;
          const cy1 = startY;
          const cx2 = endX - dx * curvature;
          const cy2 = endY;

          const pathD = `M ${startX} ${startY} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${endX} ${endY}`;
          const strokeColor = link.color || '#2563EB';
          const colorKey = strokeColor.replace('#', '');

          const markerEnd = `url(#arrow-end-${colorKey}) || url(#arrow-end-default)`;
          const markerStart =
            link.type === 'reciprocal'
              ? `url(#arrow-start-${colorKey}) || url(#arrow-start-default)`
              : undefined;

          return (
            <g
              key={link.id}
              className={`transition-opacity duration-200 ${
                isHighlighted ? 'opacity-100' : 'opacity-20'
              }`}
            >
              {/* Thick transparent hit area for easy clicking */}
              <path
                d={pathD}
                fill="none"
                stroke="transparent"
                strokeWidth={18}
                className="pointer-events-auto cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLink?.(link.id);
                  setEditingLinkId(link.id);
                  setEditingLabel(link.label || '');
                }}
              />

              {/* Selection outline */}
              {isSelected && (
                <path
                  d={pathD}
                  fill="none"
                  stroke="#93C5FD"
                  strokeWidth={6}
                  strokeLinecap="round"
                  opacity={0.7}
                />
              )}

              {/* Main link path */}
              <path
                d={pathD}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isSelected ? 3 : 2.2}
                strokeDasharray={link.type === 'reciprocal' ? '6 4' : undefined}
                markerEnd={markerEnd}
                markerStart={markerStart}
                className="pointer-events-auto cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLink?.(link.id);
                  setEditingLinkId(link.id);
                  setEditingLabel(link.label || '');
                }}
              />
            </g>
          );
        })}

        {/* Dynamic Rubberband Line when actively creating a link */}
        {linkingSourceId && linkingPointerPos && itemsMap.has(linkingSourceId) && (
          (() => {
            const from = itemsMap.get(linkingSourceId)!;
            const fromCenter = {
              x: from.x + from.width / 2,
              y: from.y + from.height / 2,
            };
            const pathD = `M ${fromCenter.x} ${fromCenter.y} L ${linkingPointerPos.x} ${linkingPointerPos.y}`;
            return (
              <g>
                <path
                  d={pathD}
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  markerEnd="url(#arrow-end-default)"
                />
                <circle
                  cx={linkingPointerPos.x}
                  cy={linkingPointerPos.y}
                  r={5}
                  fill="#3B82F6"
                />
              </g>
            );
          })()
        )}
      </svg>

      {/* Interactive HTML Badges placed at link midpoints in world space */}
      {visibleLinks.map((link) => {
        const from = itemsMap.get(link.fromId);
        const to = itemsMap.get(link.toId);
        if (!from || !to) return null;

        const { startX, startY, endX, endY } = calculateEndpoints(from, to);
        const midX = (startX + endX) / 2;
        const midY = (startY + endY) / 2;
        const isEditing = editingLinkId === link.id;

        return (
          <div
            key={`badge-${link.id}`}
            style={{
              left: `${midX}px`,
              top: `${midY}px`,
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute z-20 pointer-events-auto select-none"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {isEditing ? (
              <div className="bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl shadow-lg p-2.5 flex flex-col gap-2 min-w-[220px] text-xs animate-in fade-in zoom-in-95">
                <div className="flex items-center justify-between gap-1 border-b border-slate-100 pb-1.5 font-medium text-slate-800">
                  <span>Propriétés du lien</span>
                  <button
                    type="button"
                    onClick={() => setEditingLinkId(null)}
                    className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Relationship Type Toggle */}
                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateLink?.({ ...link, type: 'subordinate' });
                    }}
                    className={`flex-1 py-1 px-2 rounded-md font-medium text-[11px] flex items-center justify-center gap-1 transition-colors ${
                      link.type === 'subordinate'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowRight className="w-3 h-3 text-blue-600" />
                    Subordonné
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateLink?.({ ...link, type: 'reciprocal' });
                    }}
                    className={`flex-1 py-1 px-2 rounded-md font-medium text-[11px] flex items-center justify-center gap-1 transition-colors ${
                      link.type === 'reciprocal'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ArrowLeftRight className="w-3 h-3 text-emerald-600" />
                    Réciproque
                  </button>
                </div>

                {/* Relation Label Input */}
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={editingLabel}
                    onChange={(e) => setEditingLabel(e.target.value)}
                    placeholder="Libellé (ex: valide, contient...)"
                    className="flex-1 px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        onUpdateLink?.({ ...link, label: editingLabel.trim() });
                        setEditingLinkId(null);
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateLink?.({ ...link, label: editingLabel.trim() });
                      setEditingLinkId(null);
                    }}
                    className="p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors"
                    title="Valider"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Color Palette */}
                <div className="flex items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-400">Couleur :</span>
                  {LINK_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => onUpdateLink?.({ ...link, color: c.hex })}
                      className={`w-4 h-4 rounded-full border transition-transform ${
                        (link.color || '#2563EB') === c.hex
                          ? 'scale-125 border-slate-800 ring-1 ring-slate-400'
                          : 'border-white hover:scale-110'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    />
                  ))}
                  <div className="flex-1" />
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteLink?.(link.id);
                      setEditingLinkId(null);
                    }}
                    className="p-1 hover:bg-rose-50 text-rose-500 hover:text-rose-700 rounded transition-colors"
                    title="Supprimer ce lien"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingLinkId(link.id);
                  setEditingLabel(link.label || '');
                }}
                className={`group flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border shadow-xs transition-all hover:scale-105 ${
                  link.type === 'subordinate'
                    ? 'bg-white/90 border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700'
                    : 'bg-emerald-50/95 border-emerald-200 text-emerald-800 hover:border-emerald-400'
                }`}
                title={
                  link.type === 'subordinate'
                    ? 'Lien Subordonné (cliquer pour éditer)'
                    : 'Lien Réciproque (cliquer pour éditer)'
                }
              >
                {link.type === 'subordinate' ? (
                  <ArrowRight className="w-3 h-3 text-blue-600" />
                ) : (
                  <ArrowLeftRight className="w-3 h-3 text-emerald-600" />
                )}
                {link.label ? (
                  <span className="max-w-[120px] truncate">{link.label}</span>
                ) : (
                  <span className="text-[10px] text-slate-400 group-hover:text-slate-600">
                    {link.type === 'subordinate' ? 'subordonné' : 'réciproque'}
                  </span>
                )}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
};
