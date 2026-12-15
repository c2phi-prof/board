import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Play,
  Plus,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  BoardLayer,
  BoardLink,
  BoardSticky,
  BoardZone,
  DEFAULT_LAYER,
  Storyboard,
  StoryboardScene,
  ViewportState,
  VignetteItem,
} from '../types/board';
import { exportStoryboardsJson, generateId, parseStoryboardsJson } from '../services/boardStorage';

interface StoryboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  storyboards: Storyboard[];
  layers: BoardLayer[];
  vignettes: VignetteItem[];
  zones: BoardZone[];
  stickies: BoardSticky[];
  links: BoardLink[];
  currentViewport: ViewportState;
  onSaveStoryboards: (storyboards: Storyboard[], label: string) => void;
  onSaveLayers: (layers: BoardLayer[], label: string) => void;
  onImportBundle?: (
    storyboards: Storyboard[],
    layers?: BoardLayer[],
    label?: string
  ) => Storyboard[];
  onStartPlayback: (storyboard: Storyboard) => void;
  onFocusViewport: (viewport: ViewportState) => void;
  folderName?: string;
}

export const StoryboardModal: React.FC<StoryboardModalProps> = ({
  isOpen,
  onClose,
  storyboards,
  layers,
  vignettes,
  zones,
  stickies,
  links,
  currentViewport,
  onSaveStoryboards,
  onSaveLayers,
  onImportBundle,
  onStartPlayback,
  onFocusViewport,
  folderName = 'play',
}) => {
  const [activeTab, setActiveTab] = useState<'storyboards' | 'layers'>('storyboards');
  const [selectedStoryboardId, setSelectedStoryboardId] = useState<string | null>(
    storyboards.length > 0 ? storyboards[0].id : null
  );
  const [selectedSceneIndex, setSelectedSceneIndex] = useState<number>(0);
  const [newStoryboardTitle, setNewStoryboardTitle] = useState('');
  const [newLayerName, setNewLayerName] = useState('');
  const [newLayerColor, setNewLayerColor] = useState('#2563EB');
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeStoryboard =
    storyboards.find((s) => s.id === selectedStoryboardId) || storyboards[0] || null;

  const activeScene: StoryboardScene | null =
    activeStoryboard && activeStoryboard.scenes.length > 0
      ? activeStoryboard.scenes[selectedSceneIndex] || activeStoryboard.scenes[0]
      : null;

  // Unified items list for scene element selection
  const allDeskItems = [
    ...vignettes.map((v) => ({ id: v.id, title: v.name, type: 'Doc' })),
    ...zones.map((z) => ({ id: z.id, title: z.title, type: 'Zone' })),
    ...stickies.map((s) => ({
      id: s.id,
      title: s.text.slice(0, 24) || 'Note',
      type: 'Note',
    })),
  ];

  // Create a new storyboard
  const handleCreateStoryboard = () => {
    const title = newStoryboardTitle.trim() || `Storyboard ${storyboards.length + 1}`;
    const newStoryboard: Storyboard = {
      id: generateId('stb'),
      title,
      description: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      scenes: [
        {
          id: generateId('scn'),
          title: 'Scène 1 : Vue Globale',
          description: 'Introduction du parcours',
          itemIds: allDeskItems.slice(0, 6).map((i) => i.id),
          linkIds: links.slice(0, 4).map((l) => l.id),
          viewport: { ...currentViewport },
          durationSec: 5,
          order: 0,
        },
      ],
    };
    const nextList = [...storyboards, newStoryboard];
    onSaveStoryboards(nextList, `Création storyboard « ${title} »`);
    setSelectedStoryboardId(newStoryboard.id);
    setSelectedSceneIndex(0);
    setNewStoryboardTitle('');
  };

  // Duplicate active storyboard
  const handleDuplicateStoryboard = (target: Storyboard) => {
    const duplicated: Storyboard = {
      ...target,
      id: generateId('stb'),
      title: `${target.title} (Copie)`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      scenes: target.scenes.map((sc) => ({
        ...sc,
        id: generateId('scn'),
        itemIds: [...sc.itemIds],
        linkIds: [...sc.linkIds],
      })),
    };
    const nextList = [...storyboards, duplicated];
    onSaveStoryboards(nextList, `Duplication storyboard « ${target.title} »`);
    setSelectedStoryboardId(duplicated.id);
  };

  // Delete active storyboard
  const handleDeleteStoryboard = (id: string) => {
    const filtered = storyboards.filter((s) => s.id !== id);
    onSaveStoryboards(filtered, 'Suppression storyboard');
    if (filtered.length > 0) {
      setSelectedStoryboardId(filtered[0].id);
      setSelectedSceneIndex(0);
    } else {
      setSelectedStoryboardId(null);
    }
  };

  // Add scene to active storyboard
  const handleAddScene = () => {
    if (!activeStoryboard) return;
    const newScene: StoryboardScene = {
      id: generateId('scn'),
      title: `Scène ${activeStoryboard.scenes.length + 1}`,
      description: '',
      itemIds: allDeskItems.slice(0, 4).map((i) => i.id),
      linkIds: [],
      viewport: { ...currentViewport },
      durationSec: 5,
      order: activeStoryboard.scenes.length,
    };
    const updatedStoryboard: Storyboard = {
      ...activeStoryboard,
      updatedAt: Date.now(),
      scenes: [...activeStoryboard.scenes, newScene],
    };
    const nextList = storyboards.map((s) =>
      s.id === updatedStoryboard.id ? updatedStoryboard : s
    );
    onSaveStoryboards(nextList, `Ajout scène à « ${activeStoryboard.title} »`);
    setSelectedSceneIndex(updatedStoryboard.scenes.length - 1);
  };

  // Capture current camera into active scene
  const handleCaptureCamera = () => {
    if (!activeStoryboard || !activeScene) return;
    const updatedScenes = activeStoryboard.scenes.map((sc, idx) =>
      idx === selectedSceneIndex ? { ...sc, viewport: { ...currentViewport } } : sc
    );
    const updatedStoryboard: Storyboard = {
      ...activeStoryboard,
      updatedAt: Date.now(),
      scenes: updatedScenes,
    };
    const nextList = storyboards.map((s) =>
      s.id === updatedStoryboard.id ? updatedStoryboard : s
    );
    onSaveStoryboards(nextList, `Cadrage caméra capturé pour « ${activeScene.title} »`);
  };

  // Update scene properties
  const handleUpdateActiveScene = (patch: Partial<StoryboardScene>) => {
    if (!activeStoryboard || !activeScene) return;
    const updatedScenes = activeStoryboard.scenes.map((sc, idx) =>
      idx === selectedSceneIndex ? { ...sc, ...patch } : sc
    );
    const updatedStoryboard: Storyboard = {
      ...activeStoryboard,
      updatedAt: Date.now(),
      scenes: updatedScenes,
    };
    const nextList = storyboards.map((s) =>
      s.id === updatedStoryboard.id ? updatedStoryboard : s
    );
    onSaveStoryboards(nextList, `Mise à jour scène « ${activeScene.title} »`);
  };

  // Toggle item in active scene
  const handleToggleSceneItem = (itemId: string) => {
    if (!activeScene) return;
    const set = new Set(activeScene.itemIds);
    if (set.has(itemId)) set.delete(itemId);
    else set.add(itemId);
    handleUpdateActiveScene({ itemIds: Array.from(set) });
  };

  // Layer management handlers
  const handleAddLayer = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newLayerName.trim();
    if (!name) return;
    const newLayer: BoardLayer = {
      id: generateId('lyr'),
      name,
      color: newLayerColor,
      visible: true,
      locked: false,
      order: layers.length,
    };
    onSaveLayers([...layers, newLayer], `Nouveau calque « ${name} »`);
    setNewLayerName('');
  };

  const handleToggleLayerVisibility = (layerId: string) => {
    const updated = layers.map((l) =>
      l.id === layerId ? { ...l, visible: !l.visible } : l
    );
    onSaveLayers(updated, 'Visibilité calque modifiée');
  };

  const handleToggleLayerLock = (layerId: string) => {
    const updated = layers.map((l) =>
      l.id === layerId ? { ...l, locked: !l.locked } : l
    );
    onSaveLayers(updated, 'Verrouillage calque modifié');
  };

  const handleDeleteLayer = (layerId: string) => {
    if (layerId === DEFAULT_LAYER.id) return;
    const updated = layers.filter((l) => l.id !== layerId);
    onSaveLayers(updated, 'Suppression calque');
  };

  // Export & Import handlers
  const handleExportJson = () => {
    exportStoryboardsJson(storyboards, layers, folderName);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);
    try {
      const text = await file.text();
      const parsed = parseStoryboardsJson(text);
      if (!parsed || parsed.storyboards.length === 0) {
        setImportFeedback({
          type: 'error',
          message: "Aucun storyboard valide trouvé dans ce fichier JSON.",
        });
        return;
      }

      if (onImportBundle) {
        const added = onImportBundle(
          parsed.storyboards,
          parsed.layers,
          `Import JSON de ${parsed.storyboards.length} storyboard${
            parsed.storyboards.length > 1 ? 's' : ''
          }`
        );
        if (added.length > 0) {
          setSelectedStoryboardId(added[0].id);
          setSelectedSceneIndex(0);
        }
        setImportFeedback({
          type: 'success',
          message: `${added.length} storyboard${added.length > 1 ? 's' : ''} importé${
            added.length > 1 ? 's' : ''
          }${
            parsed.layers && parsed.layers.length > 0
              ? ` avec ${parsed.layers.length} calque${parsed.layers.length > 1 ? 's' : ''}`
              : ''
          }.`,
        });
      } else {
        onSaveStoryboards(
          [...storyboards, ...parsed.storyboards],
          `Import de ${parsed.storyboards.length} storyboards`
        );
        setSelectedStoryboardId(parsed.storyboards[0].id);
        setSelectedSceneIndex(0);
        setImportFeedback({
          type: 'success',
          message: `${parsed.storyboards.length} storyboard(s) importé(s).`,
        });
      }
    } catch {
      setImportFeedback({
        type: 'error',
        message: "Impossible de lire ce fichier JSON.",
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 select-none"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-5xl h-[88vh] max-h-[780px] flex flex-col overflow-hidden animate-in fade-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Clapperboard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Storyboards, Scénarios & Calques
              </h2>
              <p className="text-xs text-slate-500">
                Parcours narratifs interactifs, cadrage caméra, et organisation par calques
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeStoryboard && activeStoryboard.scenes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onStartPlayback(activeStoryboard);
                  onClose();
                }}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Lancer le Storyboard</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportJson}
              title="Exporter les storyboards et calques en JSON"
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter JSON</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Importer des storyboards depuis un fichier JSON"
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importer JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportFile}
            />

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Import Feedback Banner */}
        {importFeedback && (
          <div
            className={`px-6 py-2 text-xs font-medium flex items-center justify-between gap-2 border-b shrink-0 ${
              importFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{importFeedback.message}</span>
            <button
              type="button"
              onClick={() => setImportFeedback(null)}
              className="p-0.5 rounded hover:bg-black/5"
              aria-label="Fermer la notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="px-6 border-b border-slate-200 flex items-center gap-6 bg-white shrink-0 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('storyboards')}
            className={`py-3 border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'storyboards'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Clapperboard className="w-4 h-4" />
            <span>Storyboards ({storyboards.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('layers')}
            className={`py-3 border-b-2 flex items-center gap-2 transition-colors ${
              activeTab === 'layers'
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Système de Calques ({layers.length})</span>
          </button>
        </div>

        {/* Tab 1: Storyboards & Scenes */}
        {activeTab === 'storyboards' && (
          <div className="flex-1 flex overflow-hidden">
            {/* Storyboards List (Left Column) */}
            <div className="w-64 border-r border-slate-200 p-4 bg-slate-50/50 flex flex-col gap-3 shrink-0 overflow-y-auto">
              <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                <span>Mes Storyboards</span>
              </div>

              {/* Quick Add Storyboard */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newStoryboardTitle}
                  onChange={(e) => setNewStoryboardTitle(e.target.value)}
                  placeholder="Titre du scénario..."
                  className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateStoryboard()}
                />
                <button
                  type="button"
                  onClick={handleCreateStoryboard}
                  className="p-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors"
                  title="Créer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Storyboards Items */}
              <div className="space-y-1.5">
                {storyboards.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => {
                      setSelectedStoryboardId(s.id);
                      setSelectedSceneIndex(0);
                    }}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all flex items-center justify-between gap-2 ${
                      s.id === selectedStoryboardId
                        ? 'bg-indigo-50/90 border-indigo-300 text-indigo-950 shadow-2xs font-semibold'
                        : 'bg-white border-slate-200/80 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <div className="text-xs truncate">{s.title}</div>
                      <div className="text-[10px] text-slate-400 font-normal">
                        {s.scenes.length} scène{s.scenes.length > 1 ? 's' : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 opacity-70 hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDuplicateStoryboard(s);
                        }}
                        title="Dupliquer"
                        className="p-1 hover:text-indigo-600 text-slate-400"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteStoryboard(s.id);
                        }}
                        title="Supprimer"
                        className="p-1 hover:text-rose-600 text-slate-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Scenes Timeline & Scene Editor (Center & Right Column) */}
            {activeStoryboard ? (
              <div className="flex-1 flex overflow-hidden">
                {/* Scenes List (Middle Column) */}
                <div className="w-72 border-r border-slate-200 p-4 flex flex-col gap-3 overflow-y-auto shrink-0 bg-white">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Étapes du scénario ({activeStoryboard.scenes.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddScene}
                      className="px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Ajouter scène</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {activeStoryboard.scenes.map((sc, idx) => (
                      <div
                        key={sc.id}
                        onClick={() => setSelectedSceneIndex(idx)}
                        className={`p-3 rounded-xl border cursor-pointer transition-all ${
                          idx === selectedSceneIndex
                            ? 'bg-indigo-50/80 border-indigo-400 shadow-xs'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800 truncate">
                            {idx + 1}. {sc.title}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0">
                            {sc.durationSec || 5}s
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 truncate">
                          {sc.itemIds.length} fiche{sc.itemIds.length > 1 ? 's' : ''} · {sc.linkIds.length} lien{sc.linkIds.length > 1 ? 's' : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Scene Inspector & Framing (Right Column) */}
                {activeScene ? (
                  <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-5 bg-slate-50/30">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Configuration de la scène {selectedSceneIndex + 1}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Associez les fiches, les liens et le cadrage caméra de cette étape
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleCaptureCamera}
                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Capturer vue actuelle</span>
                      </button>
                    </div>

                    {/* Scene Title & Description */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Titre de la scène :
                        </label>
                        <input
                          type="text"
                          value={activeScene.title}
                          onChange={(e) => handleUpdateActiveScene({ title: e.target.value })}
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Durée d'affichage recommandée :
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            max="60"
                            value={activeScene.durationSec || 5}
                            onChange={(e) =>
                              handleUpdateActiveScene({ durationSec: Number(e.target.value) || 5 })
                            }
                            className="w-20 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 font-mono text-center"
                          />
                          <span className="text-xs text-slate-500">secondes</span>
                        </div>
                      </div>
                    </div>

                    {/* Scene Camera / Viewport Preview */}
                    {activeScene.viewport && (
                      <div className="p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between text-xs text-slate-600">
                        <div className="flex items-center gap-2">
                          <Camera className="w-4 h-4 text-blue-600" />
                          <span>
                            Cadrage caméra enregistré : Zoom {Math.round(activeScene.viewport.zoom * 100)}% (X: {activeScene.viewport.x}, Y: {activeScene.viewport.y})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onFocusViewport(activeScene.viewport!)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-medium text-[11px] transition-colors"
                        >
                          Tester la vue
                        </button>
                      </div>
                    )}

                    {/* Fiches / Éléments inclus dans cette scène */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-slate-800">
                          Éléments du bureau inclus ({activeScene.itemIds.length})
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-1">
                        {allDeskItems.map((item) => {
                          const isIncluded = activeScene.itemIds.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleToggleSceneItem(item.id)}
                              className={`p-2 rounded-lg border text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                                isIncluded
                                  ? 'bg-indigo-50 border-indigo-400 text-indigo-900 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <span className="truncate">{item.title}</span>
                              {isIncluded && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Créez ou sélectionnez un storyboard pour commencer.
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Layers Management */}
        {activeTab === 'layers' && (
          <div className="flex-1 p-6 overflow-y-auto flex flex-col gap-5">
            {/* Create New Layer Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Créer un nouveau calque
                </h3>
                <p className="text-[11px] text-slate-500">
                  Organisez les fiches et les liens par couches thématiques ou étapes de validation
                </p>
              </div>

              <form onSubmit={handleAddLayer} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newLayerName}
                  onChange={(e) => setNewLayerName(e.target.value)}
                  placeholder="Nom du calque (ex: Diagnostic, Phase 2...)"
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 min-w-[220px]"
                />
                <input
                  type="color"
                  value={newLayerColor}
                  onChange={(e) => setNewLayerColor(e.target.value)}
                  className="w-8 h-8 rounded-lg border border-slate-200 cursor-pointer"
                  title="Couleur du calque"
                />
                <button
                  type="submit"
                  disabled={!newLayerName.trim()}
                  className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter le calque</span>
                </button>
              </form>
            </div>

            {/* Layers List */}
            <div className="space-y-2">
              {layers.map((layer) => {
                const isDefault = layer.id === DEFAULT_LAYER.id;
                const layerItemCount =
                  vignettes.filter((v) => (v.layerId || DEFAULT_LAYER.id) === layer.id).length +
                  zones.filter((z) => (z.layerId || DEFAULT_LAYER.id) === layer.id).length +
                  stickies.filter((s) => (s.layerId || DEFAULT_LAYER.id) === layer.id).length;

                return (
                  <div
                    key={layer.id}
                    className="p-3.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-4 shadow-2xs hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-4 h-4 rounded-full border border-black/10 shrink-0"
                        style={{ backgroundColor: layer.color }}
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
                          <span>{layer.name}</span>
                          {isDefault && (
                            <span className="text-[10px] font-normal px-1.5 py-0.5 bg-slate-100 text-slate-500 rounded">
                              Calque par défaut
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {layerItemCount} élément{layerItemCount > 1 ? 's' : ''} assigné{layerItemCount > 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleLayerVisibility(layer.id)}
                        className={`p-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
                          layer.visible
                            ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}
                        title={layer.visible ? 'Masquer ce calque' : 'Afficher ce calque'}
                      >
                        {layer.visible ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Visible</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                            <span>Masqué</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleLayerLock(layer.id)}
                        className={`p-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
                          layer.locked
                            ? 'bg-rose-50 border-rose-200 text-rose-700'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                        title={layer.locked ? 'Déverrouiller ce calque' : 'Verrouiller ce calque'}
                      >
                        {layer.locked ? (
                          <>
                            <Lock className="w-3.5 h-3.5 text-rose-600" />
                            <span>Verrouillé</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Déverrouillé</span>
                          </>
                        )}
                      </button>

                      {!isDefault && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLayer(layer.id)}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Supprimer ce calque"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
