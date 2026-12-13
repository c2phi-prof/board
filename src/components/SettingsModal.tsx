import React, { useState } from 'react';
import {
  Clock,
  Eye,
  ExternalLink,
  FolderCheck,
  Grid2x2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AutoHideDelay,
  BoardSettings,
  CanvasBackground,
  CardDefaultSize,
  DEFAULT_SETTINGS,
  ReplaySpeed,
} from '../types/settings';
import {
  TARGET_ACCOUNT_EMAIL,
  TARGET_FOLDER_ID,
  TARGET_FOLDER_NAME,
  TARGET_FOLDER_URL,
} from '../types/board';

interface SettingsModalProps {
  isOpen: boolean;
  settings: BoardSettings;
  isFullscreen: boolean;
  onClose: () => void;
  onUpdateSettings: (newSettings: BoardSettings) => void;
  onToggleFullscreen: () => void;
  onResetBoardLayout: () => void;
  onOpenBackgroundModal?: () => void;
}

type SettingsTab = 'display' | 'touch' | 'history' | 'drive';

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  isFullscreen,
  onClose,
  onUpdateSettings,
  onToggleFullscreen,
  onResetBoardLayout,
  onOpenBackgroundModal,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('display');

  if (!isOpen) return null;

  const update = <K extends keyof BoardSettings>(key: K, value: BoardSettings[K]) => {
    onUpdateSettings({
      ...settings,
      [key]: value,
    });
  };

  const handleResetDefaults = () => {
    onUpdateSettings(DEFAULT_SETTINGS);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paramètres de l'application"
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-slate-50/60">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-bold text-slate-900">Paramètres</h2>
            <span className="text-xs text-slate-500 font-mono hidden sm:inline">
              DriveBoard v1.2
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Fullscreen CTA in modal header */}
            <button
              type="button"
              onClick={onToggleFullscreen}
              className={`h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                isFullscreen
                  ? 'bg-blue-100 text-blue-800 hover:bg-blue-200'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Quitter plein écran</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Activer plein écran</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer les paramètres"
              className="p-2 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation Header (Scrollable horizontally on mobile) */}
        <div className="px-5 pt-2 border-b border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0 bg-white">
          <button
            type="button"
            onClick={() => setActiveTab('display')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 border-b-2 -mb-px ${
              activeTab === 'display'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>Plein écran & Rétraction</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('touch')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 border-b-2 -mb-px ${
              activeTab === 'touch'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>Smartphone & Tactile</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 border-b-2 -mb-px ${
              activeTab === 'history'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Historique & Rejeu</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('drive')}
            className={`min-h-[44px] px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 border-b-2 -mb-px ${
              activeTab === 'drive'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <FolderCheck className="w-4 h-4" />
            <span>Répertoire Drive</span>
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1">
          {/* TAB 1: Plein écran & Bordures Rétractables */}
          {activeTab === 'display' && (
            <div className="space-y-6">
              {/* Highlight Card: Bordures Rétractables Automatiques */}
              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-blue-600" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Bordures rétractables automatiques
                      </h3>
                      <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 rounded px-1.5 py-0.5">
                        Par défaut
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Fait disparaître automatiquement l'en-tête, les barres d'outils et le curseur
                      de temps après une brève inactivité ou dès que vous commencez à zoomer ou
                      déplacer vos vignettes. La toile occupe 100% de l'écran pour un confort
                      maximal sur smartphone et plein écran.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5 min-h-[44px] min-w-[44px]">
                    <input
                      type="checkbox"
                      checked={settings.autoHideBorders}
                      onChange={(e) => update('autoHideBorders', e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600" />
                  </label>
                </div>

                {settings.autoHideBorders && (
                  <div className="mt-4 pt-4 border-t border-blue-200/60 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        Délai de disparition en inactivité :
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[
                          { val: 1500, label: 'Rapide (1.5s)' },
                          { val: 2500, label: 'Équilibré (2.5s)' },
                          { val: 4000, label: 'Lent (4s)' },
                        ].map(({ val, label }) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => update('autoHideDelay', val as AutoHideDelay)}
                            className={`min-h-[40px] px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                              settings.autoHideDelay === val
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-white border border-blue-200 text-slate-700 hover:bg-blue-100/50'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-xs text-slate-700">
                      <span>Masquer immédiatement lors du déplacement ou du zoom :</span>
                      <input
                        type="checkbox"
                        checked={settings.hideDuringInteraction}
                        onChange={(e) => update('hideDuringInteraction', e.target.checked)}
                        className="w-4 h-4 text-blue-600 rounded border-slate-300 min-h-[44px] min-w-[44px]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Mode Plein écran */}
              <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Mode Plein Écran Immersif
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Supprime les barres de navigation du navigateur pour afficher la toile
                      d'un bord à l'autre.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleFullscreen}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors flex items-center gap-1.5 shrink-0"
                  >
                    {isFullscreen ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Sortir du plein écran</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Passer en plein écran</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  Raccourci clavier sur ordinateur : Touche <kbd className="font-mono bg-slate-100 px-1 py-0.5 rounded">F</kbd> ou <kbd className="font-mono bg-slate-100 px-1 py-0.5 rounded">Échap</kbd> pour quitter.
                </p>
              </div>

              {/* Arrière-plan de la toile */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-800 block">
                  Style de la toile blanche :
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'dots', label: 'Points discrets' },
                    { id: 'grid', label: 'Quadrillage' },
                    { id: 'blank', label: 'Toile vierge' },
                    { id: 'dark', label: 'Tableau ardoise' },
                  ].map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => update('canvasBackground', bg.id as CanvasBackground)}
                      className={`min-h-[44px] p-2.5 rounded-xl border text-xs font-medium text-center transition-colors ${
                        settings.canvasBackground === bg.id
                          ? 'border-blue-600 bg-blue-50/80 text-blue-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {bg.label}
                    </button>
                  ))}
                </div>

                {onOpenBackgroundModal && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenBackgroundModal();
                      }}
                      className="w-full py-2.5 px-3 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-blue-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors min-h-[44px]"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      <span>Personnaliser les couleurs & le fond d'écran du tableau...</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: Smartphone & Tactile */}
          {activeTab === 'touch' && (
            <div className="space-y-6">
              {/* Gestes tactiles pour smartphone */}
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Gestes tactiles pour smartphone et tablette
                </h3>

                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 min-h-[56px]">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        Zoom par pincement (Pinch-to-zoom)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Pincez à deux doigts sur l'écran pour zoomer ou dézoomer avec fluidité
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.enablePinchToZoom}
                      onChange={(e) => update('enablePinchToZoom', e.target.checked)}
                      className="w-5 h-5 text-blue-600 rounded border-slate-300 min-h-[44px] min-w-[44px]"
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200 min-h-[56px]">
                    <div>
                      <div className="text-xs font-semibold text-slate-900">
                        Glissement à un doigt pour déplacer la toile
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Glisser sur une zone vide de la toile fait défiler tout le tableau sans bouton
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.oneFingerPanOnEmpty}
                      onChange={(e) => update('oneFingerPanOnEmpty', e.target.checked)}
                      className="w-5 h-5 text-blue-600 rounded border-slate-300 min-h-[44px] min-w-[44px]"
                    />
                  </div>
                </div>
              </div>

              {/* Taille par défaut des vignettes */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-800 block">
                  Taille par défaut des vignettes sur smartphone :
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'compact', label: 'Compacte (210×230)', desc: 'Plus de fiches visibles' },
                    { id: 'standard', label: 'Standard (248×264)', desc: 'Recommandé' },
                    { id: 'large', label: 'Grande (300×320)', desc: 'Lisibilité accrue' },
                  ].map((size) => (
                    <button
                      key={size.id}
                      type="button"
                      onClick={() => update('defaultCardSize', size.id as CardDefaultSize)}
                      className={`min-h-[56px] p-2.5 rounded-xl border text-left transition-colors ${
                        settings.defaultCardSize === size.id
                          ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs">{size.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{size.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Magnétisme et Rotation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-800 block">
                    Grille magnétique (Snap) :
                  </label>
                  <select
                    value={settings.snapGridSize}
                    onChange={(e) => update('snapGridSize', Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  >
                    <option value={0}>Désactivé (libre au pixel)</option>
                    <option value={10}>Précis (10 px)</option>
                    <option value={20}>Standard (20 px)</option>
                    <option value={40}>Large (40 px)</option>
                  </select>
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 self-end min-h-[44px]">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Inclinaison des fiches
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Poignée de rotation libre (angle en degrés)
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.allowCardRotation}
                    onChange={(e) => update('allowCardRotation', e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 min-h-[44px] min-w-[44px]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Historique & Sauvegarde Automatique */}
          {activeTab === 'history' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Sauvegarde automatique continue
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Chaque déplacement, annotation, rotation ou ajout de note génère un état
                      d'historique persistant.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 rounded px-2 py-0.5">
                    Actif
                  </span>
                </div>
              </div>

              {/* Vitesse du replay */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-800 block">
                  Vitesse de lecture du voyage dans le temps (Replay) :
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'slow', label: 'Lente (1.2 s)' },
                    { id: 'normal', label: 'Normale (0.75 s)' },
                    { id: 'fast', label: 'Rapide (0.4 s)' },
                  ].map((spd) => (
                    <button
                      key={spd.id}
                      type="button"
                      onClick={() => update('replaySpeed', spd.id as ReplaySpeed)}
                      className={`min-h-[44px] p-2.5 rounded-xl border text-xs font-medium text-center transition-colors ${
                        settings.replaySpeed === spd.id
                          ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {spd.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Réinitialiser la disposition du tableau */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">
                      Réaligner toutes les fiches en grille
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Réinitialise la position des vignettes sans effacer vos annotations
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetBoardLayout();
                      onClose();
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-800 transition-colors flex items-center gap-1.5 shrink-0"
                  >
                    <Grid2x2 className="w-3.5 h-3.5" />
                    <span>Réorganiser en grille</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Répertoire Google Drive */}
          {activeTab === 'drive' && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
                  <FolderCheck className="w-4 h-4" />
                  <span>Répertoire verrouillé et exclusif</span>
                </div>

                <div className="space-y-1.5 text-xs text-slate-700">
                  <div>
                    Nom du dossier : <strong className="text-slate-900">{TARGET_FOLDER_NAME}</strong>
                  </div>
                  <div>
                    Identifiant Drive :{' '}
                    <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200 text-slate-900">
                      {TARGET_FOLDER_ID}
                    </code>
                  </div>
                  <div>
                    Compte requis :{' '}
                    <strong className="text-slate-900 font-mono">{TARGET_ACCOUNT_EMAIL}</strong>
                  </div>
                </div>

                <div className="pt-2">
                  <a
                    href={TARGET_FOLDER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
                  >
                    <span>Ouvrir le dossier source dans Google Drive</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                  </a>
                </div>
              </div>

              <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 min-h-[56px]">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Scan automatique à chaque ouverture
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Synchronise immédiatement les nouveaux fichiers déposés dans « play »
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoScanOnAccess}
                  onChange={(e) => update('autoScanOnAccess', e.target.checked)}
                  className="w-5 h-5 text-blue-600 rounded border-slate-300 min-h-[44px] min-w-[44px]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-slate-50/80">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="min-h-[44px] text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser par défaut</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
