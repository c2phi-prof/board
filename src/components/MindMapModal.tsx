import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Crosshair,
  ExternalLink,
  Eye,
  Filter,
  FolderGit2,
  Layers,
  Link as LinkIcon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoardLayer,
  BoardLink,
  BoardSticky,
  BoardZone,
  RelationshipType,
  VignetteItem,
} from '../types/board';
import { describeMimeType } from '../utils/fileHelpers';

interface MindMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  vignettes: VignetteItem[];
  zones: BoardZone[];
  stickies: BoardSticky[];
  links: BoardLink[];
  layers: BoardLayer[];
  onAddLink: (fromId: string, toId: string, type: RelationshipType, label?: string) => void;
  onUpdateLink: (link: BoardLink) => void;
  onDeleteLink: (linkId: string) => void;
  onUpdateItemLayer: (itemId: string, layerId: string) => void;
  onFocusItem: (itemId: string) => void;
  onCreateStoryboardFromSelection: (selectedIds: string[], title: string) => void;
}

export const MindMapModal: React.FC<MindMapModalProps> = ({
  isOpen,
  onClose,
  vignettes,
  zones,
  stickies,
  links,
  layers,
  onAddLink,
  onUpdateLink,
  onDeleteLink,
  onUpdateItemLayer,
  onFocusItem,
  onCreateStoryboardFromSelection,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLayerFilter, setSelectedLayerFilter] = useState<string>('all');
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [newLinkSourceId, setNewLinkSourceId] = useState<string | null>(null);
  const [newLinkTargetId, setNewLinkTargetId] = useState<string>('');
  const [newLinkType, setNewLinkType] = useState<RelationshipType>('subordinate');
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  // Unified items list
  const allItems = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      category: string;
      badgeColor: string;
      layerId?: string;
      raw: VignetteItem | BoardZone | BoardSticky;
    }> = [];

    vignettes.forEach((v) => {
      const desc = describeMimeType(v.mimeType, v.name);
      list.push({
        id: v.id,
        title: v.name,
        category: desc.shortLabel,
        badgeColor: desc.accentHex,
        layerId: v.layerId,
        raw: v,
      });
    });

    zones.forEach((z) => {
      list.push({
        id: z.id,
        title: z.title,
        category: 'Zone',
        badgeColor: '#475569',
        layerId: z.layerId,
        raw: z,
      });
    });

    stickies.forEach((s) => {
      list.push({
        id: s.id,
        title: s.text.slice(0, 30) || 'Note adhésive',
        category: 'Note',
        badgeColor: '#D97706',
        layerId: s.layerId,
        raw: s,
      });
    });

    return list;
  }, [vignettes, zones, stickies]);

  const itemsMap = useMemo(() => {
    const map = new Map<string, (typeof allItems)[0]>();
    allItems.forEach((item) => map.set(item.id, item));
    return map;
  }, [allItems]);

  // Graph structure: parent -> children (subordinates) and peers (reciprocals)
  const graph = useMemo(() => {
    const subordinates = new Map<string, string[]>(); // parent -> children
    const parents = new Map<string, string[]>(); // child -> parents
    const reciprocals = new Map<string, string[]>(); // id -> peerIds

    allItems.forEach((i) => {
      subordinates.set(i.id, []);
      parents.set(i.id, []);
      reciprocals.set(i.id, []);
    });

    links.forEach((l) => {
      if (!itemsMap.has(l.fromId) || !itemsMap.has(l.toId)) return;
      if (l.type === 'subordinate') {
        subordinates.get(l.fromId)?.push(l.toId);
        parents.get(l.toId)?.push(l.fromId);
      } else {
        reciprocals.get(l.fromId)?.push(l.toId);
        reciprocals.get(l.toId)?.push(l.fromId);
      }
    });

    return { subordinates, parents, reciprocals };
  }, [allItems, links, itemsMap]);

  // Root elements (elements that are not subordinate children of anyone)
  const rootItems = useMemo(() => {
    return allItems.filter((i) => (graph.parents.get(i.id)?.length || 0) === 0);
  }, [allItems, graph]);

  // Filtered items
  const filteredAllItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return allItems.filter((i) => {
      if (selectedLayerFilter !== 'all' && (i.layerId || 'layer_default') !== selectedLayerFilter) {
        return false;
      }
      if (!q) return true;
      return i.title.toLowerCase().includes(q) || i.category.toLowerCase().includes(q);
    });
  }, [allItems, searchQuery, selectedLayerFilter]);

  const toggleSelect = (id: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedItemIds.size === filteredAllItems.length) {
      setSelectedItemIds(new Set());
    } else {
      setSelectedItemIds(new Set(filteredAllItems.map((i) => i.id)));
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateNewLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLinkSourceId || !newLinkTargetId || newLinkSourceId === newLinkTargetId) return;
    onAddLink(newLinkSourceId, newLinkTargetId, newLinkType, newLinkLabel.trim() || undefined);
    setNewLinkTargetId('');
    setNewLinkLabel('');
    setNewLinkSourceId(null);
  };

  const handleBuildStoryboard = () => {
    const ids = Array.from(selectedItemIds);
    if (ids.length === 0) return;
    const title = `Scénario Arborescence (${ids.length} fiches)`;
    onCreateStoryboardFromSelection(ids, title);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 select-none"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-5xl h-[88vh] max-h-[760px] flex flex-col overflow-hidden animate-in fade-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <FolderGit2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Arborescence & Carte Mentale
              </h2>
              <p className="text-xs text-slate-500">
                Gestion des fiches du bureau, liens réciproques (↔) et subordonnés (➔)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {selectedItemIds.size > 0 && (
              <button
                type="button"
                onClick={handleBuildStoryboard}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <Clapperboard className="w-3.5 h-3.5" />
                <span>Créer Storyboard ({selectedItemIds.size})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Toolbar: Search, Layer Filter & Link Stats */}
        <div className="px-6 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white shrink-0 text-xs">
          <div className="flex items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher une fiche, zone ou note..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            {/* Filter by Layer */}
            <div className="flex items-center gap-1 shrink-0">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedLayerFilter}
                onChange={(e) => setSelectedLayerFilter(e.target.value)}
                className="py-1.5 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none"
              >
                <option value="all">Tous les calques ({layers.length})</option>
                {layers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center gap-3 text-slate-500 text-[11px] font-medium shrink-0">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-blue-600" />
              {links.filter((l) => l.type === 'subordinate').length} subordonnés
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              {links.filter((l) => l.type === 'reciprocal').length} réciproques
            </span>
            <span>·</span>
            <span>{allItems.length} éléments au total</span>
          </div>
        </div>

        {/* Modal Main Content: Split View (Arborescence Tree on Left, Details/Add Link on Right) */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Column: Interactive Tree View */}
          <div className="flex-1 overflow-y-auto p-6 border-r border-slate-100 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={
                    filteredAllItems.length > 0 &&
                    selectedItemIds.size === filteredAllItems.length
                  }
                  onChange={toggleSelectAll}
                  className="rounded text-blue-600 focus:ring-0 cursor-pointer"
                />
                <span className="font-semibold text-slate-700">
                  Hiérarchie & Branches ({rootItems.length} racines)
                </span>
              </div>
              <span className="text-[11px]">Cliquer sur une fiche pour l'examiner</span>
            </div>

            {filteredAllItems.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                Aucun élément ne correspond à votre recherche.
              </div>
            ) : (
              <div className="space-y-2">
                {rootItems.map((root) => {
                  const children = graph.subordinates.get(root.id) || [];
                  const peers = graph.reciprocals.get(root.id) || [];
                  const isExpanded = expandedNodes.has(root.id);
                  const isChecked = selectedItemIds.has(root.id);

                  return (
                    <div
                      key={root.id}
                      className="border border-slate-200/80 rounded-xl p-3 bg-white hover:border-slate-300 transition-colors shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelect(root.id)}
                            className="rounded text-blue-600 focus:ring-0 cursor-pointer"
                          />
                          {children.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleExpand(root.id)}
                              className="text-slate-400 hover:text-slate-700 p-0.5"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: root.badgeColor }}
                          />
                          <span className="font-semibold text-xs text-slate-900 truncate">
                            {root.title}
                          </span>
                          <span className="text-[10px] text-slate-400 px-1.5 py-0.5 bg-slate-100 rounded">
                            {root.category}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onFocusItem(root.id)}
                            title="Centrer sur le tableau"
                            className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-blue-600 transition-colors"
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewLinkSourceId(root.id)}
                            title="Lier à un autre élément"
                            className="px-2 py-1 bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors"
                          >
                            <LinkIcon className="w-3 h-3" />
                            <span>Lier</span>
                          </button>
                        </div>
                      </div>

                      {/* Reciprocal Peers Badges */}
                      {peers.length > 0 && (
                        <div className="mt-2 pl-6 flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] text-emerald-700 font-medium flex items-center gap-0.5">
                            <ArrowLeftRight className="w-3 h-3 text-emerald-600" />
                            Réciproque avec :
                          </span>
                          {peers.map((peerId) => {
                            const p = itemsMap.get(peerId);
                            if (!p) return null;
                            return (
                              <span
                                key={peerId}
                                className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-full text-[10px] font-medium flex items-center gap-1"
                              >
                                {p.title}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {/* Subordinate Children Tree */}
                      {children.length > 0 && isExpanded && (
                        <div className="mt-2.5 pl-6 border-l-2 border-blue-200 ml-4 space-y-1.5 pt-1">
                          {children.map((childId) => {
                            const child = itemsMap.get(childId);
                            if (!child) return null;
                            const isChildChecked = selectedItemIds.has(child.id);
                            return (
                              <div
                                key={childId}
                                className="flex items-center justify-between gap-2 p-1.5 bg-slate-50/80 rounded-lg hover:bg-slate-100 transition-colors"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={isChildChecked}
                                    onChange={() => toggleSelect(child.id)}
                                    className="rounded text-blue-600 focus:ring-0 cursor-pointer"
                                  />
                                  <ArrowRight className="w-3 h-3 text-blue-500 shrink-0" />
                                  <span className="text-xs text-slate-800 truncate">
                                    {child.title}
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    ({child.category})
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onFocusItem(child.id)}
                                    title="Centrer"
                                    className="p-1 hover:text-blue-600 text-slate-400"
                                  >
                                    <Crosshair className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setNewLinkSourceId(child.id)}
                                    title="Lier"
                                    className="p-1 hover:text-blue-600 text-slate-400"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Manage Links & Quick Connection Creator */}
          <div className="w-80 lg:w-96 p-6 bg-slate-50/40 flex flex-col gap-5 overflow-y-auto shrink-0">
            {/* Quick Link Creator Box */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <h3 className="text-xs font-bold text-slate-900 mb-2 flex items-center gap-1.5">
                <LinkIcon className="w-3.5 h-3.5 text-blue-600" />
                <span>Attribuer un nouveau lien</span>
              </h3>

              <form onSubmit={handleCreateNewLink} className="space-y-3">
                {/* Source Item */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Élément source :
                  </label>
                  <select
                    value={newLinkSourceId || ''}
                    onChange={(e) => setNewLinkSourceId(e.target.value || null)}
                    className="w-full py-1.5 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none"
                  >
                    <option value="">Sélectionnez un élément source...</option>
                    {allItems.map((i) => (
                      <option key={i.id} value={i.id}>
                        [{i.category}] {i.title}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Target Item */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Élément cible :
                  </label>
                  <select
                    value={newLinkTargetId}
                    onChange={(e) => setNewLinkTargetId(e.target.value)}
                    className="w-full py-1.5 px-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none"
                  >
                    <option value="">Sélectionnez un élément cible...</option>
                    {allItems
                      .filter((i) => i.id !== newLinkSourceId)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          [{i.category}] {i.title}
                        </option>
                      ))}
                  </select>
                </div>

                {/* Relationship Type Selection */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Type de relation :
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewLinkType('subordinate')}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                        newLinkType === 'subordinate'
                          ? 'bg-blue-50 border-blue-500 text-blue-700 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <ArrowRight className="w-3.5 h-3.5 text-blue-600" />
                      <span>Subordonné</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewLinkType('reciprocal')}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                        newLinkType === 'reciprocal'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Réciproque</span>
                    </button>
                  </div>
                </div>

                {/* Relation Label */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Libellé de relation (optionnel) :
                  </label>
                  <input
                    type="text"
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="Ex: documente, valide, annexe..."
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!newLinkSourceId || !newLinkTargetId}
                  className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Créer le lien dans l'arborescence</span>
                </button>
              </form>
            </div>

            {/* Existing Links List */}
            <div className="flex-1 flex flex-col min-h-[180px]">
              <div className="flex items-center justify-between text-xs text-slate-600 font-semibold mb-2">
                <span>Liens existants ({links.length})</span>
              </div>

              {links.length === 0 ? (
                <div className="text-center py-6 text-slate-400 text-xs bg-white border border-dashed border-slate-200 rounded-xl">
                  Aucun lien pour le moment.
                </div>
              ) : (
                <div className="space-y-1.5 overflow-y-auto max-h-[220px]">
                  {links.map((l) => {
                    const from = itemsMap.get(l.fromId);
                    const to = itemsMap.get(l.toId);
                    if (!from || !to) return null;
                    return (
                      <div
                        key={l.id}
                        className="p-2 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="min-w-0 flex items-center gap-1.5 truncate">
                          <span className="font-semibold text-slate-800 truncate max-w-[70px]">
                            {from.title}
                          </span>
                          {l.type === 'subordinate' ? (
                            <ArrowRight className="w-3 h-3 text-blue-600 shrink-0" />
                          ) : (
                            <ArrowLeftRight className="w-3 h-3 text-emerald-600 shrink-0" />
                          )}
                          <span className="font-semibold text-slate-800 truncate max-w-[70px]">
                            {to.title}
                          </span>
                          {l.label && (
                            <span className="text-[10px] text-slate-400 italic truncate">
                              ({l.label})
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateLink({
                                ...l,
                                type: l.type === 'subordinate' ? 'reciprocal' : 'subordinate',
                              });
                            }}
                            title="Basculer type (Subordonné ↔ Réciproque)"
                            className="p-1 hover:bg-slate-100 rounded text-slate-500 hover:text-blue-600"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteLink(l.id)}
                            title="Supprimer ce lien"
                            className="p-1 hover:bg-rose-50 text-rose-500 hover:text-rose-700 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
