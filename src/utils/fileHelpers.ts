import { BoardSnapshotState, CardAccent, VignetteItem } from '../types/board';

export interface FileTypeDescriptor {
  shortLabel: string;
  category: 'doc' | 'sheet' | 'slide' | 'pdf' | 'image' | 'video' | 'audio' | 'folder' | 'other';
  accentHex: string;
  bgTint: string;
  textTint: string;
}

export function describeMimeType(mimeType: string, name?: string): FileTypeDescriptor {
  const lower = (mimeType || '').toLowerCase();
  const ext = (name || '').split('.').pop()?.toLowerCase() || '';

  if (lower === 'application/vnd.google-apps.folder') {
    return {
      shortLabel: 'Dossier',
      category: 'folder',
      accentHex: '#2563EB',
      bgTint: '#EFF6FF',
      textTint: '#1D4ED8',
    };
  }

  if (
    lower === 'application/vnd.google-apps.document' ||
    lower.includes('wordprocessingml') ||
    lower === 'application/msword' ||
    ext === 'doc' ||
    ext === 'docx'
  ) {
    return {
      shortLabel: 'Google Doc',
      category: 'doc',
      accentHex: '#2563EB',
      bgTint: '#EFF6FF',
      textTint: '#1D4ED8',
    };
  }

  if (
    lower === 'application/vnd.google-apps.spreadsheet' ||
    lower.includes('spreadsheetml') ||
    ext === 'xls' ||
    ext === 'xlsx' ||
    ext === 'csv'
  ) {
    return {
      shortLabel: 'Tableur',
      category: 'sheet',
      accentHex: '#16A34A',
      bgTint: '#F0FDF4',
      textTint: '#15803D',
    };
  }

  if (
    lower === 'application/vnd.google-apps.presentation' ||
    lower.includes('presentationml') ||
    ext === 'ppt' ||
    ext === 'pptx'
  ) {
    return {
      shortLabel: 'Présentation',
      category: 'slide',
      accentHex: '#D97706',
      bgTint: '#FFFBEB',
      textTint: '#B45309',
    };
  }

  if (lower === 'application/pdf' || ext === 'pdf') {
    return {
      shortLabel: 'PDF',
      category: 'pdf',
      accentHex: '#DC2626',
      bgTint: '#FEF2F2',
      textTint: '#B91C1C',
    };
  }

  if (lower.startsWith('image/')) {
    return {
      shortLabel: 'Image',
      category: 'image',
      accentHex: '#0284C7',
      bgTint: '#F0F9FF',
      textTint: '#0369A1',
    };
  }

  if (lower.startsWith('video/')) {
    return {
      shortLabel: 'Vidéo',
      category: 'video',
      accentHex: '#7C3AED',
      bgTint: '#F5F3FF',
      textTint: '#6D28D9',
    };
  }

  if (lower.startsWith('audio/')) {
    return {
      shortLabel: 'Audio',
      category: 'audio',
      accentHex: '#0D9488',
      bgTint: '#F0FDFA',
      textTint: '#0F766E',
    };
  }

  if (lower === 'application/vnd.google-apps.form') {
    return {
      shortLabel: 'Formulaire',
      category: 'doc',
      accentHex: '#7C3AED',
      bgTint: '#F5F3FF',
      textTint: '#6D28D9',
    };
  }

  if (lower === 'application/vnd.google-apps.drawing') {
    return {
      shortLabel: 'Dessin',
      category: 'image',
      accentHex: '#DC2626',
      bgTint: '#FEF2F2',
      textTint: '#B91C1C',
    };
  }

  return {
    shortLabel: ext ? ext.toUpperCase().slice(0, 6) : 'Document',
    category: 'other',
    accentHex: '#475569',
    bgTint: '#F8FAFC',
    textTint: '#334155',
  };
}

export const CARD_ACCENTS: Record<
  CardAccent,
  {
    label: string;
    border: string;
    ring: string;
    swatch: string;
    zoneBg: string;
    stickyBg: string;
    stickyBorder: string;
  }
> = {
  neutral: {
    label: 'Neutre',
    border: '#E2E8F0',
    ring: '#2563EB',
    swatch: '#94A3B8',
    zoneBg: 'rgba(241, 245, 249, 0.55)',
    stickyBg: '#FFFFFF',
    stickyBorder: '#CBD5E1',
  },
  cobalt: {
    label: 'Bleu',
    border: '#93C5FD',
    ring: '#2563EB',
    swatch: '#2563EB',
    zoneBg: 'rgba(239, 246, 255, 0.65)',
    stickyBg: '#EFF6FF',
    stickyBorder: '#BFDBFE',
  },
  emerald: {
    label: 'Vert',
    border: '#86EFAC',
    ring: '#16A34A',
    swatch: '#16A34A',
    zoneBg: 'rgba(240, 253, 244, 0.65)',
    stickyBg: '#F0FDF4',
    stickyBorder: '#BBF7D0',
  },
  amber: {
    label: 'Ambre',
    border: '#FCD34D',
    ring: '#D97706',
    swatch: '#D97706',
    zoneBg: 'rgba(255, 251, 235, 0.72)',
    stickyBg: '#FFFBEB',
    stickyBorder: '#FDE68A',
  },
  coral: {
    label: 'Corail',
    border: '#FCA5A5',
    ring: '#DC2626',
    swatch: '#DC2626',
    zoneBg: 'rgba(254, 242, 242, 0.68)',
    stickyBg: '#FEF2F2',
    stickyBorder: '#FECACA',
  },
  slate: {
    label: 'Ardoise',
    border: '#94A3B8',
    ring: '#334155',
    swatch: '#334155',
    zoneBg: 'rgba(226, 232, 240, 0.55)',
    stickyBg: '#F8FAFC',
    stickyBorder: '#94A3B8',
  },
};

export function formatFileSize(bytesStr?: string): string {
  if (!bytesStr) return '';
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function formatShortDate(isoOrTimestamp?: string | number): string {
  if (!isoOrTimestamp) return '—';
  const date = typeof isoOrTimestamp === 'number' ? new Date(isoOrTimestamp) : new Date(isoOrTimestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatHistoryTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const timePart = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);

  if (isSameDay) {
    return `Aujourd'hui · ${timePart}`;
  }

  const datePart = new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
  }).format(date);
  return `${datePart} · ${timePart}`;
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 10) return "à l'instant";
  if (diffSec < 60) return `il y a ${diffSec} s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `il y a ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `il y a ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `il y a ${diffDays} j`;
}

export function arrangeVignettesGrid(
  vignettes: VignetteItem[],
  mode: 'grid' | 'date' | 'type'
): VignetteItem[] {
  const sorted = [...vignettes];
  if (mode === 'date') {
    sorted.sort((a, b) => {
      const ta = a.modifiedTime ? new Date(a.modifiedTime).getTime() : 0;
      const tb = b.modifiedTime ? new Date(b.modifiedTime).getTime() : 0;
      return tb - ta;
    });
  } else if (mode === 'type') {
    sorted.sort((a, b) => {
      const da = describeMimeType(a.mimeType, a.name).shortLabel;
      const db = describeMimeType(b.mimeType, b.name).shortLabel;
      if (da !== db) return da.localeCompare(db, 'fr');
      return a.name.localeCompare(b.name, 'fr');
    });
  } else {
    sorted.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }

  const cols = Math.max(3, Math.min(5, Math.ceil(Math.sqrt(sorted.length))));
  // Dimensions snapped to 20px magnetic grid
  const cardW = 260;
  const cardH = 280;
  const gapX = 40;
  const gapY = 40;
  const startX = 100;
  const startY = 100;

  return sorted.map((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      ...item,
      x: startX + col * (cardW + gapX),
      y: startY + row * (cardH + gapY),
      width: cardW,
      height: cardH,
      rotation: 0,
      zIndex: idx + 1,
    };
  });
}

export function findFreeSpotForNewCard(
  existing: VignetteItem[],
  indexOffset: number
): { x: number; y: number } {
  const cardW = 260;
  const cardH = 280;
  const gapX = 40;
  const gapY = 40;
  const cols = 4;

  let baseStartY = 100;
  if (existing.length > 0) {
    const maxY = existing.reduce((acc, v) => Math.max(acc, v.y + v.height), 0);
    baseStartY = Math.max(100, Math.round((maxY + 60) / 20) * 20);
  }

  const col = indexOffset % cols;
  const row = Math.floor(indexOffset / cols);
  return {
    x: 100 + col * (cardW + gapX),
    y: baseStartY + row * (cardH + gapY),
  };
}

/**
 * Snaps all vignettes, zones, and stickies to the 20px magnetic grid
 * and ensures none touch the canvas origin/borders (min margin 80px),
 * keeping their existing arrangement while slightly reorganizing spacing.
 */
export function sanitizeAndOrganizeElements(state: BoardSnapshotState): BoardSnapshotState {
  if (
    state.vignettes.length === 0 &&
    state.zones.length === 0 &&
    state.stickies.length === 0
  ) {
    return state;
  }

  const GRID = 20;
  const MIN_MARGIN = 100;

  let minX = Infinity;
  let minY = Infinity;
  for (const v of state.vignettes) {
    minX = Math.min(minX, v.x);
    minY = Math.min(minY, v.y);
  }
  for (const z of state.zones) {
    minX = Math.min(minX, z.x);
    minY = Math.min(minY, z.y);
  }
  for (const s of state.stickies) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
  }

  const shiftX =
    minX < MIN_MARGIN ? Math.ceil((MIN_MARGIN - minX) / GRID) * GRID : 0;
  const shiftY =
    minY < MIN_MARGIN ? Math.ceil((MIN_MARGIN - minY) / GRID) * GRID : 0;

  const snappedVignettes = state.vignettes.map((v) => {
    const rawX = v.x + shiftX;
    const rawY = v.y + shiftY;
    const snappedX = Math.max(MIN_MARGIN, Math.round(rawX / GRID) * GRID);
    const snappedY = Math.max(MIN_MARGIN, Math.round(rawY / GRID) * GRID);
    const snappedW = Math.max(200, Math.round((v.width || 260) / GRID) * GRID);
    const snappedH = Math.max(200, Math.round((v.height || 280) / GRID) * GRID);

    return {
      ...v,
      x: snappedX,
      y: snappedY,
      width: snappedW,
      height: snappedH,
    };
  });

  const snappedZones = state.zones.map((z) => ({
    ...z,
    x: Math.max(MIN_MARGIN, Math.round(((z.x || 0) + shiftX) / GRID) * GRID),
    y: Math.max(MIN_MARGIN, Math.round(((z.y || 0) + shiftY) / GRID) * GRID),
    width: Math.max(160, Math.round((z.width || 360) / GRID) * GRID),
    height: Math.max(160, Math.round((z.height || 280) / GRID) * GRID),
  }));

  const snappedStickies = state.stickies.map((s) => ({
    ...s,
    x: Math.max(MIN_MARGIN, Math.round(((s.x || 0) + shiftX) / GRID) * GRID),
    y: Math.max(MIN_MARGIN, Math.round(((s.y || 0) + shiftY) / GRID) * GRID),
    width: Math.max(160, Math.round((s.width || 220) / GRID) * GRID),
    height: Math.max(160, Math.round((s.height || 200) / GRID) * GRID),
  }));

  return {
    ...state,
    vignettes: snappedVignettes,
    zones: snappedZones,
    stickies: snappedStickies,
  };
}
