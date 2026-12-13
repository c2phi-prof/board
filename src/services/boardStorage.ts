import {
  BoardLayer,
  BoardLink,
  BoardSnapshotState,
  BoardStorageRecord,
  DEFAULT_LAYER,
  DriveFileItem,
  DriveSourceType,
  HistoryCategory,
  HistoryEntry,
  Storyboard,
  StoryboardExportFile,
  VignetteItem,
} from '../types/board';
import { findFreeSpotForNewCard } from '../utils/fileHelpers';

import {
  TARGET_FOLDER_ID,
} from '../types/board';

const STORAGE_PREFIX = 'driveboard_v1_';
const ACTIVE_CONFIG_KEY = 'driveboard_v1_active_config';
const MAX_HISTORY_ENTRIES = 160;

export interface ActiveBoardConfig {
  sourceType: DriveSourceType;
  customFolderId?: string;
  selectedFolderIds: Partial<Record<DriveSourceType, string>>;
}

export function loadActiveConfig(): ActiveBoardConfig {
  try {
    const raw = localStorage.getItem(ACTIVE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ActiveBoardConfig>;
      return {
        sourceType: parsed.sourceType || 'exclusive-folder',
        customFolderId: parsed.customFolderId || TARGET_FOLDER_ID,
        selectedFolderIds: parsed.selectedFolderIds || {
          'exclusive-folder': TARGET_FOLDER_ID,
        },
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    sourceType: 'exclusive-folder',
    customFolderId: TARGET_FOLDER_ID,
    selectedFolderIds: {
      'exclusive-folder': TARGET_FOLDER_ID,
    },
  };
}

export function saveActiveConfig(config: ActiveBoardConfig): void {
  try {
    localStorage.setItem(ACTIVE_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

export function buildSourceStorageKey(
  sourceType: DriveSourceType,
  folderId: string | null
): string {
  if (folderId) {
    return `${STORAGE_PREFIX}${sourceType}_${folderId}`;
  }
  return `${STORAGE_PREFIX}${sourceType}_default`;
}

export function cloneSnapshotState(state: BoardSnapshotState): BoardSnapshotState {
  return {
    vignettes: state.vignettes.map((v) => ({ ...v })),
    zones: state.zones.map((z) => ({ ...z })),
    stickies: state.stickies.map((s) => ({ ...s })),
    links: (state.links || []).map((l) => ({ ...l })),
    layers: (state.layers && state.layers.length > 0 ? state.layers : [{ ...DEFAULT_LAYER }]).map(
      (ly) => ({ ...ly })
    ),
    storyboards: (state.storyboards || []).map((sb) => ({
      ...sb,
      scenes: (sb.scenes || []).map((sc) => ({
        ...sc,
        itemIds: [...(sc.itemIds || [])],
        linkIds: [...(sc.linkIds || [])],
        activeLayerIds: sc.activeLayerIds ? [...sc.activeLayerIds] : undefined,
        viewport: sc.viewport ? { ...sc.viewport } : undefined,
      })),
    })),
    activeStoryboardId: state.activeStoryboardId ?? null,
  };
}

export function createEmptyState(): BoardSnapshotState {
  return {
    vignettes: [],
    zones: [],
    stickies: [],
    links: [],
    layers: [{ ...DEFAULT_LAYER }],
    storyboards: [],
    activeStoryboardId: null,
  };
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadBoardRecord(
  sourceKey: string,
  sourceType: DriveSourceType,
  folderId: string | null,
  folderName: string,
  folderOwner?: string
): BoardStorageRecord {
  try {
    const raw = localStorage.getItem(sourceKey);
    if (raw) {
      const parsed = JSON.parse(raw) as BoardStorageRecord;
      if (parsed && Array.isArray(parsed.history)) {
        // Upgrade history entries gracefully with links, layers, and storyboards
        const upgradedHistory = parsed.history.map((entry) => ({
          ...entry,
          state: {
            ...entry.state,
            links: entry.state?.links || [],
            layers:
              entry.state?.layers && entry.state.layers.length > 0
                ? entry.state.layers
                : [{ ...DEFAULT_LAYER }],
            storyboards: entry.state?.storyboards || [],
            activeStoryboardId: entry.state?.activeStoryboardId ?? null,
          },
        }));

        return {
          ...parsed,
          folderId: folderId ?? parsed.folderId,
          folderName: folderName || parsed.folderName,
          folderOwner: folderOwner ?? parsed.folderOwner,
          history: upgradedHistory,
          headIndex:
            upgradedHistory.length > 0
              ? Math.min(Math.max(0, parsed.headIndex), upgradedHistory.length - 1)
              : -1,
        };
      }
    }
  } catch {
    // fall through to fresh record
  }

  return {
    sourceKey,
    sourceType,
    folderId,
    folderName,
    folderOwner,
    lastScanAt: null,
    history: [],
    headIndex: -1,
  };
}

function pruneHistoryIfNeeded(history: HistoryEntry[]): HistoryEntry[] {
  if (history.length <= MAX_HISTORY_ENTRIES) return history;

  // Always preserve first entry, last 100 entries, and all bookmarked milestones
  const keepIndices = new Set<number>();
  keepIndices.add(0);
  const recentStart = Math.max(0, history.length - 100);
  for (let i = recentStart; i < history.length; i++) {
    keepIndices.add(i);
  }
  history.forEach((entry, idx) => {
    if (entry.milestoneName) keepIndices.add(idx);
  });

  // Fill remaining budget evenly from older entries
  const remainingBudget = MAX_HISTORY_ENTRIES - keepIndices.size;
  if (remainingBudget > 0 && recentStart > 1) {
    const step = Math.max(1, Math.floor((recentStart - 1) / remainingBudget));
    for (let i = 1; i < recentStart; i += step) {
      keepIndices.add(i);
    }
  }

  return Array.from(keepIndices)
    .sort((a, b) => a - b)
    .map((idx) => history[idx]);
}

export function persistBoardRecord(record: BoardStorageRecord): boolean {
  const safeHistory = pruneHistoryIfNeeded(record.history);
  const toSave: BoardStorageRecord = {
    ...record,
    history: safeHistory,
    headIndex: Math.min(record.headIndex, safeHistory.length - 1),
  };

  try {
    localStorage.setItem(record.sourceKey, JSON.stringify(toSave));
    return true;
  } catch {
    // If localStorage is tight, progressively trim oldest non-milestone snapshots
    let trimmed = [...safeHistory];
    while (trimmed.length > 15) {
      const removableIdx = trimmed.findIndex(
        (entry, idx) => idx > 0 && idx < trimmed.length - 10 && !entry.milestoneName
      );
      if (removableIdx === -1) break;
      trimmed.splice(removableIdx, 1);
      try {
        localStorage.setItem(
          record.sourceKey,
          JSON.stringify({
            ...toSave,
            history: trimmed,
            headIndex: trimmed.length - 1,
          })
        );
        return true;
      } catch {
        // continue trimming
      }
    }
    return false;
  }
}

export function appendHistorySnapshot(
  record: BoardStorageRecord,
  newState: BoardSnapshotState,
  actionLabel: string,
  category: HistoryCategory,
  details?: string,
  milestoneName?: string
): BoardStorageRecord {
  const entry: HistoryEntry = {
    id: generateId('snap'),
    timestamp: Date.now(),
    actionLabel,
    category,
    details,
    milestoneName,
    vignetteCount: newState.vignettes.length,
    state: cloneSnapshotState(newState),
  };

  // Non-destructive append: if user was undone, truncate redo branch only for normal edits,
  // or keep full timeline when restoring from time-travel.
  const baseHistory =
    category === 'restore'
      ? [...record.history]
      : record.headIndex >= 0
      ? record.history.slice(0, record.headIndex + 1)
      : [];

  const nextHistory = pruneHistoryIfNeeded([...baseHistory, entry]);
  const updated: BoardStorageRecord = {
    ...record,
    history: nextHistory,
    headIndex: nextHistory.length - 1,
  };

  persistBoardRecord(updated);
  return updated;
}

/**
 * Reconcile a fresh live Google Drive folder scan with the current saved whiteboard state.
 * - Preserves all existing vignettes' x, y, width, height, rotation, zIndex, note, accent, locked.
 * - Updates live metadata (name, thumbnailLink, modifiedTime, webViewLink, size, mimeType).
 * - Adds newly discovered Drive files cleanly without overlapping existing vignettes.
 * - Flags files that disappeared from Drive as `missingInDrive: true` so the user stays aware
 *   while past history snapshots remain untouched.
 */
export function reconcileDriveScanWithState(
  currentState: BoardSnapshotState,
  scannedFiles: DriveFileItem[]
): {
  nextState: BoardSnapshotState;
  addedCount: number;
  updatedCount: number;
  missingCount: number;
  reappearedCount: number;
  hasStructuralChanges: boolean;
} {
  const scannedById = new Map<string, DriveFileItem>();
  for (const file of scannedFiles) {
    scannedById.set(file.id, file);
  }

  const existingById = new Map<string, VignetteItem>();
  let maxZ = 0;
  for (const v of currentState.vignettes) {
    existingById.set(v.id, v);
    if (v.zIndex > maxZ) maxZ = v.zIndex;
  }

  let updatedCount = 0;
  let missingCount = 0;
  let reappearedCount = 0;

  const reconciledExisting: VignetteItem[] = currentState.vignettes.map((existing) => {
    const live = scannedById.get(existing.id);
    if (!live) {
      if (!existing.missingInDrive) {
        missingCount++;
      }
      return {
        ...existing,
        missingInDrive: true,
      };
    }

    const owner = live.owners?.[0];
    const wasMissing = Boolean(existing.missingInDrive);
    if (wasMissing) reappearedCount++;

    const metadataChanged =
      existing.name !== live.name ||
      existing.modifiedTime !== live.modifiedTime ||
      existing.mimeType !== live.mimeType ||
      existing.size !== live.size;

    if (metadataChanged) {
      updatedCount++;
    }

    return {
      ...existing,
      name: live.name,
      mimeType: live.mimeType,
      thumbnailLink: live.thumbnailLink || existing.thumbnailLink,
      webViewLink: live.webViewLink || existing.webViewLink,
      modifiedTime: live.modifiedTime || existing.modifiedTime,
      size: live.size || existing.size,
      ownerEmail: owner?.emailAddress || existing.ownerEmail,
      ownerName: owner?.displayName || existing.ownerName,
      missingInDrive: false,
    };
  });

  // Add brand-new Drive files
  const newFiles = scannedFiles.filter((file) => !existingById.has(file.id));
  const addedVignettes: VignetteItem[] = newFiles.map((file, idx) => {
    const spot = findFreeSpotForNewCard(reconciledExisting, idx);
    const owner = file.owners?.[0];
    return {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      thumbnailLink: file.thumbnailLink,
      webViewLink: file.webViewLink,
      modifiedTime: file.modifiedTime,
      size: file.size,
      ownerEmail: owner?.emailAddress,
      ownerName: owner?.displayName,
      x: spot.x,
      y: spot.y,
      width: 248,
      height: 264,
      rotation: 0,
      zIndex: maxZ + idx + 1,
      note: '',
      accent: 'neutral',
      locked: false,
      missingInDrive: false,
      addedAt: Date.now(),
    };
  });

  const nextState: BoardSnapshotState = {
    vignettes: [...reconciledExisting, ...addedVignettes],
    zones: currentState.zones.map((z) => ({ ...z })),
    stickies: currentState.stickies.map((s) => ({ ...s })),
    links: (currentState.links || []).map((l) => ({ ...l })),
    layers: (currentState.layers && currentState.layers.length > 0
      ? currentState.layers
      : [{ ...DEFAULT_LAYER }]
    ).map((ly) => ({ ...ly })),
    storyboards: (currentState.storyboards || []).map((sb) => ({
      ...sb,
      scenes: (sb.scenes || []).map((sc) => ({
        ...sc,
        itemIds: [...(sc.itemIds || [])],
        linkIds: [...(sc.linkIds || [])],
        activeLayerIds: sc.activeLayerIds ? [...sc.activeLayerIds] : undefined,
        viewport: sc.viewport ? { ...sc.viewport } : undefined,
      })),
    })),
    activeStoryboardId: currentState.activeStoryboardId ?? null,
  };

  const hasStructuralChanges =
    addedVignettes.length > 0 ||
    updatedCount > 0 ||
    missingCount > 0 ||
    reappearedCount > 0 ||
    currentState.vignettes.length === 0;

  return {
    nextState,
    addedCount: addedVignettes.length,
    updatedCount,
    missingCount,
    reappearedCount,
    hasStructuralChanges,
  };
}

export function exportBoardHistoryJson(record: BoardStorageRecord): void {
  const payload = JSON.stringify(record, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const safeName = (record.folderName || 'tableau').replace(/[^a-zA-Z0-9_-]/g, '_');
  const dateStamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `driveboard-${safeName}-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Export storyboards library along with relevant layers to a standalone JSON file.
 */
export function exportStoryboardsJson(
  storyboards: Storyboard[],
  layers?: BoardLayer[],
  folderName = 'play'
): void {
  const payload: StoryboardExportFile = {
    format: 'driveboard-storyboard-bundle',
    version: 1,
    exportedAt: Date.now(),
    storyboards,
    layers,
  };
  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const safeName = folderName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dateStamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `storyboard-${safeName}-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Parse and validate an imported Storyboard JSON file.
 */
export function parseStoryboardsJson(rawText: string): StoryboardExportFile | null {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed) return null;

    if (parsed.format === 'driveboard-storyboard-bundle' && Array.isArray(parsed.storyboards)) {
      return parsed as StoryboardExportFile;
    }

    if (Array.isArray(parsed.storyboards)) {
      return {
        format: 'driveboard-storyboard-bundle',
        version: 1,
        exportedAt: Date.now(),
        storyboards: parsed.storyboards,
        layers: Array.isArray(parsed.layers) ? parsed.layers : undefined,
      };
    }

    // Direct array of Storyboard objects
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].scenes) {
      return {
        format: 'driveboard-storyboard-bundle',
        version: 1,
        exportedAt: Date.now(),
        storyboards: parsed as Storyboard[],
      };
    }

    // Single Storyboard object
    if (parsed.id && parsed.title && Array.isArray(parsed.scenes)) {
      return {
        format: 'driveboard-storyboard-bundle',
        version: 1,
        exportedAt: Date.now(),
        storyboards: [parsed as Storyboard],
      };
    }
  } catch {
    return null;
  }
  return null;
}
