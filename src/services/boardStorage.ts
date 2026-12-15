import {
  BoardLayer,
  BoardLink,
  BoardSnapshotState,
  BoardSticky,
  BoardStorageRecord,
  BoardZone,
  CardAccent,
  DEFAULT_LAYER,
  DriveFileItem,
  DriveSourceType,
  HistoryCategory,
  HistoryEntry,
  Storyboard,
  StoryboardExportFile,
  TARGET_FOLDER_ID,
  VignetteItem,
} from '../types/board';
import { findFreeSpotForNewCard } from '../utils/fileHelpers';
import {
  DriveFileMetadataResult,
  extractDriveFileIdFromUrl,
} from './googleDrive';
import { BoardSettings, normalizeBoardSettings } from '../types/settings';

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
    dismissedFileIds: state.dismissedFileIds ? [...state.dismissedFileIds] : [],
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
    dismissedFileIds: [],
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
            dismissedFileIds: Array.isArray(entry.state?.dismissedFileIds)
              ? entry.state.dismissedFileIds
              : [],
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

export function pruneBoardRecord(record: BoardStorageRecord): BoardStorageRecord {
  const safeHistory = pruneHistoryIfNeeded(record.history);
  return {
    ...record,
    history: safeHistory,
    headIndex:
      safeHistory.length > 0
        ? Math.min(Math.max(0, record.headIndex), safeHistory.length - 1)
        : -1,
  };
}

export function persistBoardRecord(record: BoardStorageRecord): boolean {
  const toSave = pruneBoardRecord(record);
  const safeHistory = toSave.history;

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
 * Resolve the verified cover image URL (`thumbnailLink`) strictly matching a live Google Drive item.
 * - Folders never receive document covers.
 * - Live Drive `thumbnailLink` always replaces stale, expired, or mismatched URLs.
 * - If Google Drive explicitly reports `hasThumbnail === false`, any stale cover URL is cleared.
 */
function resolveVerifiedCoverThumbnail(
  live: DriveFileItem,
  existingThumbnail?: string
): string | undefined {
  if (live.mimeType === 'application/vnd.google-apps.folder') {
    return undefined;
  }
  if (live.thumbnailLink) {
    return live.thumbnailLink;
  }
  if (live.hasThumbnail === false) {
    return undefined;
  }
  // If Drive didn't return a thumbnailLink on this call, clear stale mismatched links unless
  // the existing link explicitly belongs to Google's thumbnail endpoint for this exact file ID.
  if (
    existingThumbnail &&
    existingThumbnail.includes(`id=${encodeURIComponent(live.id)}`)
  ) {
    return existingThumbnail;
  }
  return undefined;
}

/**
 * Reconcile a fresh live Google Drive folder scan (plus optional per-file verified metadata
 * for subdirectory/JSON-imported cards) with the current saved whiteboard state.
 * - Preserves all existing vignettes' x, y, width, height, rotation, zIndex, note, accent, locked, layerId.
 * - Always verifies and refreshes cover images (`thumbnailLink`) & live metadata for every document card.
 * - Adds newly discovered root Drive files cleanly without overlapping existing vignettes.
 * - Flags files that truly disappeared or were trashed in Drive as `missingInDrive: true`.
 */
export function reconcileDriveScanWithState(
  currentState: BoardSnapshotState,
  scannedFiles: DriveFileItem[],
  verifiedMetadataById?: Map<string, DriveFileMetadataResult>
): {
  nextState: BoardSnapshotState;
  addedCount: number;
  updatedCount: number;
  missingCount: number;
  reappearedCount: number;
  coversVerifiedCount: number;
  coversUpdatedCount: number;
  coversPresentCount: number;
  nonFolderCount: number;
  hasStructuralChanges: boolean;
} {
  const scannedById = new Map<string, DriveFileItem>();
  for (const file of scannedFiles) {
    const verified = verifiedMetadataById?.get(file.id);
    scannedById.set(file.id, verified && !verified.trashed ? { ...file, ...verified } : file);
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
  let coversVerifiedCount = 0;
  let coversUpdatedCount = 0;
  let coversPresentCount = 0;
  let nonFolderCount = 0;

  const reconciledExisting: VignetteItem[] = currentState.vignettes.map((existing) => {
    const rootLive = scannedById.get(existing.id);
    const extraLive = verifiedMetadataById?.get(existing.id);
    const live =
      rootLive || (extraLive && !extraLive.trashed ? extraLive : undefined);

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

    const isFolder = live.mimeType === 'application/vnd.google-apps.folder';
    const nextThumbnailLink = resolveVerifiedCoverThumbnail(live, existing.thumbnailLink);
    const coverChanged = (existing.thumbnailLink || undefined) !== nextThumbnailLink;

    if (!isFolder) {
      nonFolderCount++;
      coversVerifiedCount++;
      if (nextThumbnailLink) {
        coversPresentCount++;
      }
      if (coverChanged) {
        coversUpdatedCount++;
      }
    } else if (coverChanged) {
      coversUpdatedCount++;
    }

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
      thumbnailLink: nextThumbnailLink,
      webViewLink: live.webViewLink || existing.webViewLink,
      modifiedTime: live.modifiedTime || existing.modifiedTime,
      size: live.size || existing.size,
      ownerEmail: owner?.emailAddress || existing.ownerEmail,
      ownerName: owner?.displayName || existing.ownerName,
      missingInDrive: false,
    };
  });

  // Add brand-new Drive files from root scan (skipping cards explicitly removed by the user)
  const dismissedSet = new Set<string>(currentState.dismissedFileIds || []);
  const newFiles = scannedFiles.filter(
    (file) => !existingById.has(file.id) && !dismissedSet.has(file.id)
  );
  const addedVignettes: VignetteItem[] = newFiles.map((rawFile, idx) => {
    const file = scannedById.get(rawFile.id) || rawFile;
    const spot = findFreeSpotForNewCard(reconciledExisting, idx);
    const owner = file.owners?.[0];
    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
    const verifiedThumb = resolveVerifiedCoverThumbnail(file);
    if (!isFolder) {
      nonFolderCount++;
      coversVerifiedCount++;
      if (verifiedThumb) {
        coversPresentCount++;
      }
    }
    return {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      thumbnailLink: verifiedThumb,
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
    dismissedFileIds: Array.from(dismissedSet),
  };

  const hasStructuralChanges =
    addedVignettes.length > 0 ||
    updatedCount > 0 ||
    missingCount > 0 ||
    reappearedCount > 0 ||
    (currentState.vignettes.length === 0 && dismissedSet.size === 0);

  return {
    nextState,
    addedCount: addedVignettes.length,
    updatedCount,
    missingCount,
    reappearedCount,
    coversVerifiedCount,
    coversUpdatedCount,
    coversPresentCount,
    nonFolderCount,
    hasStructuralChanges,
  };
}

/**
 * Refresh live metadata & verified cover images (`thumbnailLink`) for existing vignettes
 * whenever files are scanned in a subdirectory or verified after JSON import.
 */
export function syncDriveFilesMetadataIntoState(
  currentState: BoardSnapshotState,
  liveFiles: Array<DriveFileItem & { trashed?: boolean }>
): {
  nextState: BoardSnapshotState;
  updatedCount: number;
  coversUpdatedCount: number;
  verifiedCount: number;
} {
  const byId = new Map<string, DriveFileItem & { trashed?: boolean }>();
  for (const file of liveFiles) {
    if (file?.id && !file.trashed) {
      byId.set(file.id, file);
    }
  }

  let updatedCount = 0;
  let coversUpdatedCount = 0;
  let verifiedCount = 0;

  const nextVignettes = currentState.vignettes.map((existing) => {
    const live = byId.get(existing.id);
    if (!live) return existing;

    verifiedCount++;
    const owner = live.owners?.[0];
    const nextThumb = resolveVerifiedCoverThumbnail(live, existing.thumbnailLink);
    const coverChanged = (existing.thumbnailLink || undefined) !== nextThumb;
    const metaChanged =
      existing.name !== live.name ||
      existing.mimeType !== live.mimeType ||
      existing.modifiedTime !== live.modifiedTime ||
      existing.size !== live.size ||
      Boolean(existing.missingInDrive);

    if (coverChanged) coversUpdatedCount++;
    if (coverChanged || metaChanged) updatedCount++;

    return {
      ...existing,
      name: live.name,
      mimeType: live.mimeType,
      thumbnailLink: nextThumb,
      webViewLink: live.webViewLink || existing.webViewLink,
      modifiedTime: live.modifiedTime || existing.modifiedTime,
      size: live.size || existing.size,
      ownerEmail: owner?.emailAddress || existing.ownerEmail,
      ownerName: owner?.displayName || existing.ownerName,
      missingInDrive: false,
    };
  });

  if (updatedCount === 0) {
    return { nextState: currentState, updatedCount: 0, coversUpdatedCount: 0, verifiedCount };
  }

  return {
    nextState: {
      ...cloneSnapshotState(currentState),
      vignettes: nextVignettes,
    },
    updatedCount,
    coversUpdatedCount,
    verifiedCount,
  };
}

export interface DriveBoardCloudConfigFile {
  format: 'driveboard-cloud-config';
  version: number;
  updatedAt: number;
  folderId: string;
  folderName: string;
  settings: BoardSettings;
  boardRecord: BoardStorageRecord;
}

/**
 * Build a compact, self-contained JSON payload containing both BoardSettings and BoardStorageRecord
 * for automatic online synchronization into Google Drive (`driveboard-parametres.json`).
 */
export function buildCloudConfigPayload(
  folderId: string,
  folderName: string,
  settings: BoardSettings,
  record: BoardStorageRecord,
  liveState?: BoardSnapshotState
): DriveBoardCloudConfigFile {
  const baseRecord = pruneBoardRecord(record);

  // Keep up to the 35 most recent snapshots + all bookmarked milestones + initial snapshot
  // so online Drive JSON uploads remain fast and clean.
  const MAX_CLOUD_HISTORY = 35;
  let compactHistory = baseRecord.history;
  if (compactHistory.length > MAX_CLOUD_HISTORY) {
    const keepIdx = new Set<number>();
    keepIdx.add(0);
    const tailStart = Math.max(0, compactHistory.length - 25);
    for (let i = tailStart; i < compactHistory.length; i++) {
      keepIdx.add(i);
    }
    compactHistory.forEach((entry, idx) => {
      if (entry.milestoneName) keepIdx.add(idx);
    });
    compactHistory = Array.from(keepIdx)
      .sort((a, b) => a - b)
      .map((i) => compactHistory[i]);
  }

  // Ensure the head entry reflects the latest live state when provided
  if (liveState && compactHistory.length > 0) {
    const lastIdx = compactHistory.length - 1;
    compactHistory = compactHistory.map((entry, idx) =>
      idx === lastIdx
        ? {
            ...entry,
            vignetteCount: liveState.vignettes.length,
            state: cloneSnapshotState(liveState),
          }
        : entry
    );
  }

  const compactRecord: BoardStorageRecord = {
    ...baseRecord,
    folderId,
    folderName,
    history: compactHistory,
    headIndex: compactHistory.length > 0 ? compactHistory.length - 1 : -1,
  };

  return {
    format: 'driveboard-cloud-config',
    version: 1,
    updatedAt: Date.now(),
    folderId,
    folderName,
    settings,
    boardRecord: compactRecord,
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

const VALID_ACCENTS: Set<string> = new Set([
  'neutral',
  'cobalt',
  'emerald',
  'amber',
  'coral',
  'slate',
]);

function sanitizeAccent(raw: unknown, fallback: CardAccent = 'neutral'): CardAccent {
  return typeof raw === 'string' && VALID_ACCENTS.has(raw) ? (raw as CardAccent) : fallback;
}

function toFiniteNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function normalizeLayersList(rawLayers: unknown): BoardLayer[] {
  if (!Array.isArray(rawLayers) || rawLayers.length === 0) {
    return [{ ...DEFAULT_LAYER }];
  }
  const seen = new Set<string>();
  const normalized: BoardLayer[] = [];
  rawLayers.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<BoardLayer>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : generateId('lyr');
    if (seen.has(id)) return;
    seen.add(id);
    normalized.push({
      id,
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : `Calque ${idx + 1}`,
      color: typeof obj.color === 'string' && obj.color.trim() ? obj.color.trim() : '#2563EB',
      visible: typeof obj.visible === 'boolean' ? obj.visible : true,
      locked: typeof obj.locked === 'boolean' ? obj.locked : false,
      order: toFiniteNumber(obj.order, idx),
    });
  });

  if (!seen.has(DEFAULT_LAYER.id)) {
    normalized.unshift({ ...DEFAULT_LAYER });
  }
  return normalized.length > 0 ? normalized : [{ ...DEFAULT_LAYER }];
}

function normalizeStoryboardsList(rawStoryboards: unknown): Storyboard[] {
  if (!Array.isArray(rawStoryboards)) return [];
  const result: Storyboard[] = [];
  rawStoryboards.forEach((item, sbIdx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<Storyboard>;
    if (!Array.isArray(obj.scenes)) return;
    const scenes = obj.scenes
      .filter((sc): sc is NonNullable<typeof sc> => Boolean(sc && typeof sc === 'object'))
      .map((sc, scIdx) => ({
        id: typeof sc.id === 'string' && sc.id.trim() ? sc.id.trim() : generateId('scn'),
        title:
          typeof sc.title === 'string' && sc.title.trim()
            ? sc.title.trim()
            : `Scène ${scIdx + 1}`,
        description: typeof sc.description === 'string' ? sc.description : '',
        itemIds: Array.isArray(sc.itemIds)
          ? sc.itemIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          : [],
        linkIds: Array.isArray(sc.linkIds)
          ? sc.linkIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          : [],
        activeLayerIds: Array.isArray(sc.activeLayerIds)
          ? sc.activeLayerIds.filter((id): id is string => typeof id === 'string')
          : undefined,
        viewport:
          sc.viewport && typeof sc.viewport === 'object'
            ? {
                x: toFiniteNumber(sc.viewport.x, 80),
                y: toFiniteNumber(sc.viewport.y, 80),
                zoom: Math.min(2.5, Math.max(0.2, toFiniteNumber(sc.viewport.zoom, 1))),
              }
            : undefined,
        durationSec: toFiniteNumber(sc.durationSec, 5),
        order: toFiniteNumber(sc.order, scIdx),
      }));

    result.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : generateId('stb'),
      title:
        typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim()
          : `Storyboard ${sbIdx + 1}`,
      description: typeof obj.description === 'string' ? obj.description : '',
      createdAt: toFiniteNumber(obj.createdAt, Date.now()),
      updatedAt: toFiniteNumber(obj.updatedAt, Date.now()),
      scenes,
    });
  });
  return result;
}

/**
 * Normalize and validate a BoardSnapshotState imported from JSON so no field is missing or corrupted.
 */
export function normalizeSnapshotState(raw: unknown): BoardSnapshotState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.vignettes)) return null;

  const seenVignetteIds = new Set<string>();
  const vignettes: VignetteItem[] = [];
  obj.vignettes.forEach((v, idx) => {
    if (!v || typeof v !== 'object') return;
    const item = v as Partial<VignetteItem>;
    const rawId =
      (typeof item.id === 'string' && item.id.trim()) ||
      extractDriveFileIdFromUrl(item.webViewLink) ||
      '';
    if (!rawId || seenVignetteIds.has(rawId)) return;
    seenVignetteIds.add(rawId);

    vignettes.push({
      id: rawId,
      name:
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim()
          : `Document ${idx + 1}`,
      mimeType:
        typeof item.mimeType === 'string' && item.mimeType.trim()
          ? item.mimeType.trim()
          : 'application/octet-stream',
      thumbnailLink:
        typeof item.thumbnailLink === 'string' && item.thumbnailLink.trim()
          ? item.thumbnailLink.trim()
          : undefined,
      webViewLink:
        typeof item.webViewLink === 'string' && item.webViewLink.trim()
          ? item.webViewLink.trim()
          : undefined,
      modifiedTime: typeof item.modifiedTime === 'string' ? item.modifiedTime : undefined,
      size: typeof item.size === 'string' ? item.size : undefined,
      ownerEmail: typeof item.ownerEmail === 'string' ? item.ownerEmail : undefined,
      ownerName: typeof item.ownerName === 'string' ? item.ownerName : undefined,
      x: toFiniteNumber(item.x, 80 + (idx % 4) * 280),
      y: toFiniteNumber(item.y, 80 + Math.floor(idx / 4) * 300),
      width: Math.max(160, toFiniteNumber(item.width, 248)),
      height: Math.max(160, toFiniteNumber(item.height, 264)),
      rotation: toFiniteNumber(item.rotation, 0),
      zIndex: toFiniteNumber(item.zIndex, idx + 1),
      note: typeof item.note === 'string' ? item.note : '',
      accent: sanitizeAccent(item.accent, 'neutral'),
      locked: Boolean(item.locked),
      layerId: typeof item.layerId === 'string' && item.layerId.trim() ? item.layerId : undefined,
      missingInDrive: Boolean(item.missingInDrive),
      addedAt: toFiniteNumber(item.addedAt, Date.now()),
    });
  });

  const zones: BoardZone[] = Array.isArray(obj.zones)
    ? obj.zones
        .filter((z): z is Partial<BoardZone> => Boolean(z && typeof z === 'object'))
        .map((z, idx) => ({
          id: typeof z.id === 'string' && z.id.trim() ? z.id.trim() : generateId('zone'),
          title: typeof z.title === 'string' ? z.title : `Zone ${idx + 1}`,
          x: toFiniteNumber(z.x, 80),
          y: toFiniteNumber(z.y, 80),
          width: Math.max(180, toFiniteNumber(z.width, 420)),
          height: Math.max(140, toFiniteNumber(z.height, 300)),
          accent: sanitizeAccent(z.accent, 'cobalt'),
          zIndex: toFiniteNumber(z.zIndex, idx + 1),
          layerId: typeof z.layerId === 'string' ? z.layerId : undefined,
        }))
    : [];

  const stickies: BoardSticky[] = Array.isArray(obj.stickies)
    ? obj.stickies
        .filter((s): s is Partial<BoardSticky> => Boolean(s && typeof s === 'object'))
        .map((s, idx) => ({
          id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : generateId('note'),
          text: typeof s.text === 'string' ? s.text : '',
          x: toFiniteNumber(s.x, 120),
          y: toFiniteNumber(s.y, 120),
          width: Math.max(140, toFiniteNumber(s.width, 220)),
          height: Math.max(110, toFiniteNumber(s.height, 165)),
          rotation: toFiniteNumber(s.rotation, 0),
          accent: sanitizeAccent(s.accent, 'amber'),
          zIndex: toFiniteNumber(s.zIndex, idx + 1),
          layerId: typeof s.layerId === 'string' ? s.layerId : undefined,
        }))
    : [];

  const links: BoardLink[] = Array.isArray(obj.links)
    ? obj.links
        .filter(
          (l): l is Partial<BoardLink> =>
            Boolean(l && typeof l === 'object' && typeof (l as Partial<BoardLink>).fromId === 'string' && typeof (l as Partial<BoardLink>).toId === 'string')
        )
        .map((l) => ({
          id: typeof l.id === 'string' && l.id.trim() ? l.id.trim() : generateId('lnk'),
          fromId: l.fromId as string,
          toId: l.toId as string,
          type: l.type === 'reciprocal' ? 'reciprocal' : 'subordinate',
          label: typeof l.label === 'string' ? l.label : undefined,
          color: typeof l.color === 'string' ? l.color : undefined,
          style:
            l.style === 'straight' || l.style === 'step' || l.style === 'curved'
              ? l.style
              : undefined,
          layerId: typeof l.layerId === 'string' ? l.layerId : undefined,
          createdAt: toFiniteNumber(l.createdAt, Date.now()),
        }))
    : [];

  const layers = normalizeLayersList(obj.layers);
  const storyboards = normalizeStoryboardsList(obj.storyboards);

  return {
    vignettes,
    zones,
    stickies,
    links,
    layers,
    storyboards,
    activeStoryboardId:
      typeof obj.activeStoryboardId === 'string' ? obj.activeStoryboardId : null,
    dismissedFileIds: Array.isArray(obj.dismissedFileIds)
      ? obj.dismissedFileIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [],
  };
}

export type ParsedBoardImportResult =
  | {
      ok: true;
      kind: 'history';
      entries: HistoryEntry[];
      headState: BoardSnapshotState;
      settings?: BoardSettings;
      updatedAt?: number;
    }
  | {
      ok: true;
      kind: 'storyboard-bundle';
      bundle: StoryboardExportFile;
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Parse and validate any JSON file imported into DriveBoard:
 * - Combined DriveBoard cloud config (`{ format: 'driveboard-cloud-config', settings, boardRecord }`)
 * - Full BoardStorageRecord (`{ history: [...], headIndex }`)
 * - Single HistoryEntry (`{ state: { vignettes: [...] } }`)
 * - Direct BoardSnapshotState (`{ vignettes: [...] }`)
 * - Storyboard bundle (`{ format: 'driveboard-storyboard-bundle', storyboards, layers }`)
 */
export function parseImportedBoardJson(rawText: string): ParsedBoardImportResult {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { ok: false, error: 'Le fichier JSON est vide.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return {
      ok: false,
      error: 'Syntaxe JSON invalide. Vérifiez que le fichier n’est pas corrompu.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Le fichier JSON ne contient pas de données de tableau valides.' };
  }

  const obj = parsed as Record<string, unknown>;

  // 0. Combined DriveBoard cloud config (`driveboard-parametres.json`)
  if (
    obj.format === 'driveboard-cloud-config' &&
    obj.boardRecord &&
    typeof obj.boardRecord === 'object'
  ) {
    const innerResult = parseImportedBoardJson(JSON.stringify(obj.boardRecord));
    const parsedSettings =
      obj.settings && typeof obj.settings === 'object'
        ? normalizeBoardSettings(obj.settings)
        : undefined;
    const updatedAt = toFiniteNumber(obj.updatedAt, Date.now());
    if (innerResult.ok && innerResult.kind === 'history') {
      return {
        ...innerResult,
        settings: parsedSettings,
        updatedAt,
      };
    }
    if (parsedSettings) {
      const empty = createEmptyState();
      return {
        ok: true,
        kind: 'history',
        entries: [
          {
            id: generateId('imp'),
            timestamp: updatedAt,
            actionLabel: 'Paramètres DriveBoard chargés depuis Drive',
            category: 'import',
            vignetteCount: 0,
            state: empty,
          },
        ],
        headState: empty,
        settings: parsedSettings,
        updatedAt,
      };
    }
  }

  // 1. Full BoardStorageRecord with `history` array
  if (Array.isArray(obj.history)) {
    if (obj.history.length === 0) {
      return { ok: false, error: "Le fichier JSON ne contient aucun état d'historique." };
    }

    const normalizedEntries: HistoryEntry[] = [];
    for (const rawEntry of obj.history) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const e = rawEntry as Partial<HistoryEntry>;
      const state = normalizeSnapshotState(e.state);
      if (!state) continue;
      normalizedEntries.push({
        id: generateId('imp'),
        timestamp: toFiniteNumber(e.timestamp, Date.now()),
        actionLabel:
          typeof e.actionLabel === 'string' && e.actionLabel.trim()
            ? e.actionLabel
            : 'État importé',
        category: (e.category as HistoryCategory) || 'import',
        details: typeof e.details === 'string' ? e.details : undefined,
        milestoneName: typeof e.milestoneName === 'string' ? e.milestoneName : undefined,
        vignetteCount: state.vignettes.length,
        state,
      });
    }

    if (normalizedEntries.length === 0) {
      return { ok: false, error: "Aucun état valide n'a pu être extrait de cet historique JSON." };
    }

    // Respect original headIndex if valid, otherwise default to the most recent entry
    const rawHeadIndex =
      typeof obj.headIndex === 'number' && Number.isInteger(obj.headIndex)
        ? obj.headIndex
        : normalizedEntries.length - 1;
    const clampedHeadIndex = Math.min(
      Math.max(0, rawHeadIndex),
      normalizedEntries.length - 1
    );

    // Move the selected head entry to the end if headIndex wasn't already last
    const orderedEntries =
      clampedHeadIndex === normalizedEntries.length - 1
        ? normalizedEntries
        : [
            ...normalizedEntries.filter((_, i) => i !== clampedHeadIndex),
            normalizedEntries[clampedHeadIndex],
          ];

    return {
      ok: true,
      kind: 'history',
      entries: orderedEntries,
      headState: cloneSnapshotState(orderedEntries[orderedEntries.length - 1].state),
    };
  }

  // 2. Single HistoryEntry (`{ state: { vignettes: [...] } }`)
  if (obj.state && typeof obj.state === 'object') {
    const state = normalizeSnapshotState(obj.state);
    if (state) {
      const entry: HistoryEntry = {
        id: generateId('imp'),
        timestamp: toFiniteNumber(obj.timestamp, Date.now()),
        actionLabel:
          typeof obj.actionLabel === 'string' && obj.actionLabel.trim()
            ? obj.actionLabel
            : 'Import JSON du tableau',
        category: 'import',
        details: `${state.vignettes.length} fiche(s) importée(s)`,
        milestoneName: typeof obj.milestoneName === 'string' ? obj.milestoneName : undefined,
        vignetteCount: state.vignettes.length,
        state,
      };
      return {
        ok: true,
        kind: 'history',
        entries: [entry],
        headState: cloneSnapshotState(state),
      };
    }
  }

  // 3. Direct BoardSnapshotState (`{ vignettes: [...] }`)
  if (Array.isArray(obj.vignettes)) {
    const state = normalizeSnapshotState(obj);
    if (state) {
      const entry: HistoryEntry = {
        id: generateId('imp'),
        timestamp: Date.now(),
        actionLabel: 'Import JSON du tableau',
        category: 'import',
        details: `${state.vignettes.length} fiche(s) importée(s)`,
        vignetteCount: state.vignettes.length,
        state,
      };
      return {
        ok: true,
        kind: 'history',
        entries: [entry],
        headState: cloneSnapshotState(state),
      };
    }
  }

  // 4. Storyboard bundle JSON imported into main importer
  const storyboardBundle = parseStoryboardsJson(cleaned);
  if (storyboardBundle && storyboardBundle.storyboards.length > 0) {
    return {
      ok: true,
      kind: 'storyboard-bundle',
      bundle: storyboardBundle,
    };
  }

  return {
    ok: false,
    error: "Format JSON non reconnu (attendu : sauvegarde DriveBoard ou bundle Storyboard).",
  };
}

/**
 * Deduplicate and merge layers safely when importing JSON bundles.
 */
export function mergeLayersWithoutDuplicates(
  existingLayers: BoardLayer[],
  importedLayers?: BoardLayer[]
): BoardLayer[] {
  const base = normalizeLayersList(existingLayers);
  if (!importedLayers || importedLayers.length === 0) return base;
  const byId = new Map<string, BoardLayer>(base.map((l) => [l.id, l]));
  const result = [...base];

  for (const incoming of importedLayers) {
    if (!incoming || !incoming.id) continue;
    if (byId.has(incoming.id)) {
      continue;
    }
    const nextLayer: BoardLayer = {
      ...incoming,
      order: result.length,
    };
    byId.set(nextLayer.id, nextLayer);
    result.push(nextLayer);
  }
  return result;
}

/**
 * Merge imported storyboards cleanly, ensuring unique IDs if a storyboard ID already exists.
 */
export function mergeStoryboardsWithoutDuplicates(
  existing: Storyboard[],
  imported: Storyboard[]
): { merged: Storyboard[]; added: Storyboard[] } {
  const existingIds = new Set(existing.map((s) => s.id));
  const added: Storyboard[] = imported.map((sb) => {
    const needsNewId = existingIds.has(sb.id);
    const nextId = needsNewId ? generateId('stb') : sb.id;
    existingIds.add(nextId);
    return {
      ...sb,
      id: nextId,
      scenes: sb.scenes.map((sc, idx) => ({
        ...sc,
        id: needsNewId ? generateId('scn') : sc.id || generateId('scn'),
        order: toFiniteNumber(sc.order, idx),
      })),
    };
  });
  return {
    merged: [...existing, ...added],
    added,
  };
}

/**
 * Parse and validate an imported Storyboard JSON file (also supports full DriveBoard JSON exports).
 */
export function parseStoryboardsJson(rawText: string): StoryboardExportFile | null {
  try {
    const cleaned = rawText.replace(/^\uFEFF/, '').trim();
    if (!cleaned) return null;
    const parsed = JSON.parse(cleaned);
    if (!parsed) return null;

    if (parsed.format === 'driveboard-storyboard-bundle' && Array.isArray(parsed.storyboards)) {
      const storyboards = normalizeStoryboardsList(parsed.storyboards);
      if (storyboards.length === 0) return null;
      return {
        format: 'driveboard-storyboard-bundle',
        version: toFiniteNumber(parsed.version, 1),
        exportedAt: toFiniteNumber(parsed.exportedAt, Date.now()),
        storyboards,
        layers: Array.isArray(parsed.layers) ? normalizeLayersList(parsed.layers) : undefined,
      };
    }

    if (Array.isArray(parsed.storyboards)) {
      const storyboards = normalizeStoryboardsList(parsed.storyboards);
      if (storyboards.length === 0) return null;
      return {
        format: 'driveboard-storyboard-bundle',
        version: 1,
        exportedAt: Date.now(),
        storyboards,
        layers: Array.isArray(parsed.layers) ? normalizeLayersList(parsed.layers) : undefined,
      };
    }

    // Extract storyboards & layers from a full BoardStorageRecord export
    if (Array.isArray(parsed.history) && parsed.history.length > 0) {
      const headIdx =
        typeof parsed.headIndex === 'number' &&
        parsed.headIndex >= 0 &&
        parsed.headIndex < parsed.history.length
          ? parsed.headIndex
          : parsed.history.length - 1;
      const headState = parsed.history[headIdx]?.state;
      if (headState && Array.isArray(headState.storyboards)) {
        const storyboards = normalizeStoryboardsList(headState.storyboards);
        if (storyboards.length > 0) {
          return {
            format: 'driveboard-storyboard-bundle',
            version: 1,
            exportedAt: Date.now(),
            storyboards,
            layers: Array.isArray(headState.layers)
              ? normalizeLayersList(headState.layers)
              : undefined,
          };
        }
      }
    }

    // Direct array of Storyboard objects
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.scenes) {
      const storyboards = normalizeStoryboardsList(parsed);
      if (storyboards.length === 0) return null;
      return {
        format: 'driveboard-storyboard-bundle',
        version: 1,
        exportedAt: Date.now(),
        storyboards,
      };
    }

    // Single Storyboard object
    if (parsed.id && parsed.title && Array.isArray(parsed.scenes)) {
      const storyboards = normalizeStoryboardsList([parsed]);
      if (storyboards.length === 0) return null;
      return {
        format: 'driveboard-storyboard-bundle',
        version: 1,
        exportedAt: Date.now(),
        storyboards,
      };
    }
  } catch {
    return null;
  }
  return null;
}
