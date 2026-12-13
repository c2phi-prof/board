import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { Storyboard, StoryboardScene } from '../types/board';

interface StoryboardPlayerBarProps {
  storyboard: Storyboard;
  activeSceneIndex: number;
  onSelectScene: (index: number) => void;
  onClose: () => void;
}

export const StoryboardPlayerBar: React.FC<StoryboardPlayerBarProps> = ({
  storyboard,
  activeSceneIndex,
  onSelectScene,
  onClose,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  const scenes = storyboard.scenes;
  const currentScene: StoryboardScene | undefined = scenes[activeSceneIndex];
  const durationSec = currentScene?.durationSec || 5;

  // Auto-play timer loop
  useEffect(() => {
    if (!isPlaying || scenes.length === 0) {
      setProgress(0);
      return;
    }

    const intervalMs = 100;
    const step = (intervalMs / (durationSec * 1000)) * 100;

    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          // Advance to next scene or loop
          const nextIndex = (activeSceneIndex + 1) % scenes.length;
          onSelectScene(nextIndex);
          return 0;
        }
        return prev + step;
      });
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isPlaying, activeSceneIndex, durationSec, scenes.length, onSelectScene]);

  // Reset progress when scene manually changes
  useEffect(() => {
    setProgress(0);
  }, [activeSceneIndex]);

  if (!currentScene) return null;

  return (
    <div
      className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 select-none animate-in fade-in slide-in-from-bottom-4 duration-300 pointer-events-auto"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="bg-slate-900/95 backdrop-blur-md text-white border border-slate-700/80 rounded-2xl shadow-2xl px-4 py-2.5 flex items-center gap-3.5 w-[min(640px,94vw)]">
        {/* Storyboard Badge */}
        <div className="flex items-center gap-2 min-w-0 flex-1 truncate">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Clapperboard className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 truncate">
            <div className="text-[11px] text-indigo-300 font-medium truncate">
              {storyboard.title}
            </div>
            <div className="text-xs font-bold text-white truncate">
              {activeSceneIndex + 1}/{scenes.length} · {currentScene.title}
            </div>
          </div>
        </div>

        {/* Play/Pause & Step Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onSelectScene(Math.max(0, activeSceneIndex - 1))}
            disabled={activeSceneIndex <= 0}
            className="w-7 h-7 rounded-lg hover:bg-slate-800 text-slate-300 flex items-center justify-center disabled:opacity-30 transition-colors"
            title="Scène précédente"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center transition-colors shadow-xs"
            title={isPlaying ? 'Mettre en pause' : 'Lecture automatique'}
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectScene(Math.min(scenes.length - 1, activeSceneIndex + 1))}
            disabled={activeSceneIndex >= scenes.length - 1}
            className="w-7 h-7 rounded-lg hover:bg-slate-800 text-slate-300 flex items-center justify-center disabled:opacity-30 transition-colors"
            title="Scène suivante"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Progress Bar for Auto-play */}
        {isPlaying && (
          <div className="w-16 h-1 bg-slate-800 rounded-full overflow-hidden shrink-0">
            <div
              className="h-full bg-indigo-400 transition-all duration-100 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}

        <div className="w-px h-5 bg-slate-700 shrink-0" />

        {/* Exit Player Button */}
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors shrink-0"
          title="Quitter le mode Storyboard"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
