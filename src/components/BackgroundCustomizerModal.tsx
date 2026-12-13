import React, { useRef } from 'react';
import {
  Check,
  CircleDot,
  Grid,
  Image as ImageIcon,
  Paintbrush,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  BACKGROUND_COLOR_PRESETS,
  BackgroundFit,
  BackgroundPattern,
  BackgroundSettings,
  DEFAULT_BACKGROUND,
} from '../types/settings';

interface BackgroundCustomizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  background: BackgroundSettings;
  onChange: (updated: BackgroundSettings) => void;
}

export const BackgroundCustomizerModal: React.FC<BackgroundCustomizerModalProps> = ({
  isOpen,
  onClose,
  background,
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleSelectPreset = (hex: string) => {
    onChange({
      ...background,
      color: hex,
    });
  };

  const handleCustomColor = (hex: string) => {
    onChange({
      ...background,
      color: hex,
    });
  };

  const handlePatternChange = (pattern: BackgroundPattern) => {
    onChange({
      ...background,
      pattern,
    });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      alert("L'image sélectionnée est trop volumineuse (max 8 Mo).");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({
          ...background,
          imageUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    // Reset input
    e.target.value = '';
  };

  const handleRemoveImage = () => {
    onChange({
      ...background,
      imageUrl: null,
    });
  };

  const handleOpacityChange = (opacity: number) => {
    onChange({
      ...background,
      imageOpacity: opacity,
    });
  };

  const handleFitChange = (fit: BackgroundFit) => {
    onChange({
      ...background,
      imageFit: fit,
    });
  };

  const handleReset = () => {
    onChange(DEFAULT_BACKGROUND);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Personnaliser le fond du tableau blanc"
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
              <Paintbrush className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Fond du tableau blanc</h2>
              <p className="text-xs text-slate-500">
                Couleurs de fond, motifs et image personnalisée
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Section 1: Color Presets */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <label className="text-xs font-semibold text-slate-800">
                Collection de couleurs
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono text-slate-500 uppercase">
                  {background.color}
                </span>
                <label
                  title="Choisir une couleur sur mesure"
                  className="w-6 h-6 rounded-md border border-slate-300 cursor-pointer overflow-hidden relative shadow-sm hover:scale-105 transition-transform"
                  style={{ backgroundColor: background.color }}
                >
                  <input
                    type="color"
                    value={background.color}
                    onChange={(e) => handleCustomColor(e.target.value)}
                    className="opacity-0 absolute inset-0 cursor-pointer w-full h-full"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {BACKGROUND_COLOR_PRESETS.map((preset) => {
                const isSelected =
                  background.color.toLowerCase() === preset.value.toLowerCase();
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => handleSelectPreset(preset.value)}
                    className={`h-11 rounded-xl p-2 border flex flex-col justify-between items-start transition-all relative ${
                      isSelected
                        ? 'border-blue-600 ring-2 ring-blue-500/30 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300 hover:shadow-xs'
                    }`}
                    style={{ backgroundColor: preset.value }}
                  >
                    <span
                      className="text-[10px] font-semibold leading-tight line-clamp-1"
                      style={{ color: preset.textColor }}
                    >
                      {preset.name}
                    </span>
                    {isSelected && (
                      <span
                        className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 rounded-full flex items-center justify-center shadow-xs"
                        style={{
                          backgroundColor: preset.isDark ? '#FFFFFF' : '#0F172A',
                          color: preset.isDark ? '#0F172A' : '#FFFFFF',
                        }}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Pattern Overlay */}
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-2.5">
              Motif de texture de fond
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: 'dots' as const, label: 'Points', icon: CircleDot },
                { id: 'grid' as const, label: 'Grille', icon: Grid },
                { id: 'cross' as const, label: 'Repères', icon: Plus },
                { id: 'blank' as const, label: 'Lisse', icon: Square },
              ].map(({ id, label, icon: Icon }) => {
                const isSelected = background.pattern === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handlePatternChange(id)}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                      isSelected
                        ? 'bg-blue-50 border-blue-600 text-blue-700 font-semibold shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Wallpaper Image File Upload */}
          <div className="pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-slate-500" />
                <span>Image de fond d'écran</span>
              </label>
              {background.imageUrl && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="text-xs text-red-600 hover:text-red-700 font-medium flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Retirer l'image</span>
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />

            {!background.imageUrl ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-4 border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/30 rounded-xl flex flex-col items-center justify-center gap-1.5 text-xs text-slate-600 transition-colors cursor-pointer"
              >
                <ImageIcon className="w-5 h-5 text-slate-400" />
                <span className="font-semibold text-slate-800">
                  Choisir un fichier image de fond...
                </span>
                <span className="text-[11px] text-slate-400">
                  PNG, JPG, WebP ou SVG (max 8 Mo)
                </span>
              </button>
            ) : (
              <div className="space-y-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center gap-3">
                  <div className="w-16 h-12 rounded-lg border border-slate-300 bg-white overflow-hidden shrink-0 relative">
                    <img
                      src={background.imageUrl}
                      alt="Aperçu fond d'écran"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-slate-800">
                      Image personnalisée active
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] text-blue-600 hover:underline mt-0.5"
                    >
                      Remplacer le fichier image...
                    </button>
                  </div>
                </div>

                {/* Opacity slider */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Opacité de l'image</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {Math.round(background.imageOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    step="5"
                    value={Math.round(background.imageOpacity * 100)}
                    onChange={(e) => handleOpacityChange(Number(e.target.value) / 100)}
                    className="w-full h-1.5 bg-slate-200 rounded-lg accent-blue-600 cursor-pointer"
                  />
                </div>

                {/* Image Fit mode */}
                <div className="space-y-1">
                  <span className="text-xs text-slate-600">Disposition</span>
                  <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                    {[
                      { id: 'cover' as const, label: 'Couvrir' },
                      { id: 'contain' as const, label: 'Adapter' },
                      { id: 'repeat' as const, label: 'Mosaïque' },
                    ].map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleFitChange(id)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-medium border ${
                          background.imageFit === id
                            ? 'bg-blue-600 border-blue-600 text-white font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="text-xs text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-slate-200/60 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Rétablir le fond par défaut</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors shadow-sm"
          >
            Terminer
          </button>
        </div>
      </div>
    </div>
  );
};
