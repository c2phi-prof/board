export type CanvasBackground = 'dots' | 'grid' | 'blank' | 'dark' | 'custom';
export type CardDefaultSize = 'compact' | 'standard' | 'large';
export type ReplaySpeed = 'slow' | 'normal' | 'fast';
export type AutoHideDelay = 1500 | 2500 | 4000 | 0; // 0 = never
export type BackgroundPattern = 'dots' | 'grid' | 'cross' | 'blank';
export type BackgroundFit = 'cover' | 'contain' | 'repeat';

export interface BackgroundSettings {
  color: string;
  pattern: BackgroundPattern;
  imageUrl: string | null;
  imageOpacity: number;
  imageFit: BackgroundFit;
}

export const BACKGROUND_COLOR_PRESETS = [
  { name: 'Ivoire Naturel', value: '#FAF8F2', textColor: '#292524', isDark: false },
  { name: 'Gris Studio', value: '#F6F7F9', textColor: '#0F172A', isDark: false },
  { name: 'Blanc Pur', value: '#FFFFFF', textColor: '#0F172A', isDark: false },
  { name: 'Ardoise Pro', value: '#0F172A', textColor: '#F8FAFC', isDark: true },
  { name: 'Bleu Nuit', value: '#0A192F', textColor: '#F8FAFC', isDark: true },
  { name: 'Vert Feutrine', value: '#064E3B', textColor: '#F8FAFC', isDark: true },
  { name: 'Liège Chaud', value: '#F7F3E9', textColor: '#334155', isDark: false },
  { name: 'Terracotta', value: '#FDF5EC', textColor: '#451A03', isDark: false },
  { name: 'Violet Nébuleuse', value: '#1E132D', textColor: '#F5F3FF', isDark: true },
  { name: 'Bleu Pétrole', value: '#164E63', textColor: '#ECFEFF', isDark: true },
];

export const DEFAULT_BACKGROUND: BackgroundSettings = {
  color: '#FAF8F2', // Ivoire classique
  pattern: 'dots',
  imageUrl: null,
  imageOpacity: 1,
  imageFit: 'cover',
};

export interface BoardSettings {
  // Fullscreen & Auto-retractable borders
  autoHideBorders: boolean;
  autoHideDelay: AutoHideDelay;
  hideDuringInteraction: boolean;
  showFullscreenHint: boolean;

  // Touch & Smartphone Ergonomics
  enablePinchToZoom: boolean;
  oneFingerPanOnEmpty: boolean;
  mobileHapticFeedback: boolean;

  // Whiteboard Appearance
  canvasBackground: CanvasBackground;
  customBackground: BackgroundSettings;
  defaultCardSize: CardDefaultSize;
  allowCardRotation: boolean;
  snapGridSize: number; // 0, 10, 20, 40
  showDocumentMetadata: boolean;
  showNotesByDefault: boolean;

  // History & Auto-Save
  autoSaveEnabled: boolean;
  replaySpeed: ReplaySpeed;
  showTimelineScrubber: boolean;

  // Google Drive
  autoScanOnAccess: boolean;
  autoSaveToDrive: boolean;
  driveAutoSaveConfirmed: boolean;
}

export const DEFAULT_SETTINGS: BoardSettings = {
  // Enabled by default as requested: clean screen
  autoHideBorders: true,
  autoHideDelay: 2500,
  hideDuringInteraction: true,
  showFullscreenHint: true,

  enablePinchToZoom: true,
  oneFingerPanOnEmpty: true,
  mobileHapticFeedback: true,

  canvasBackground: 'custom',
  customBackground: DEFAULT_BACKGROUND,
  defaultCardSize: 'standard',
  allowCardRotation: true,
  snapGridSize: 20,
  showDocumentMetadata: true,
  showNotesByDefault: true,

  autoSaveEnabled: true,
  replaySpeed: 'normal',
  showTimelineScrubber: true,

  autoScanOnAccess: true,
  autoSaveToDrive: false,
  driveAutoSaveConfirmed: false,
};

const SETTINGS_STORAGE_KEY = 'driveboard_v1_settings';

export function normalizeBoardSettings(raw: unknown): BoardSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_SETTINGS,
      customBackground: { ...DEFAULT_BACKGROUND },
    };
  }
  const parsed = raw as Partial<BoardSettings>;
  const customBg = parsed?.customBackground || ({} as Partial<BackgroundSettings>);
  const color =
    !customBg.color || customBg.color === '#F6F7F9'
      ? '#FAF8F2'
      : customBg.color;
  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    snapGridSize: parsed.snapGridSize !== undefined ? parsed.snapGridSize : 20,
    autoSaveToDrive: Boolean(parsed.autoSaveToDrive),
    driveAutoSaveConfirmed: Boolean(parsed.driveAutoSaveConfirmed),
    customBackground: {
      ...DEFAULT_BACKGROUND,
      ...customBg,
      color,
    },
  };
}

export function loadBoardSettings(): BoardSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return normalizeBoardSettings(JSON.parse(raw));
    }
  } catch {
    // fallback
  }
  return {
    ...DEFAULT_SETTINGS,
    customBackground: { ...DEFAULT_BACKGROUND },
  };
}

export function saveBoardSettings(settings: BoardSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
