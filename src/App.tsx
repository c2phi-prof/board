import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Clapperboard,
  CloudCheck,
  CloudUpload,
  ExternalLink,
  Eye,
  FolderCheck,
  FolderGit2,
  FolderTree,
  Grid2x2,
  Hand,
  History,
  Layers,
  LayoutGrid,
  Link as LinkIcon,
  Lock,
  LogOut,
  Magnet,
  Maximize2,
  Minimize2,
  MousePointer2,
  Paintbrush,
  PanelTopClose,
  Pin,
  PinOff,
  Redo2,
  RefreshCw,
  Search,
  Settings,
  SquareDashed,
  StickyNote,
  Undo2,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BoardLayer,
  BoardLink,
  BoardSnapshotState,
  BoardSticky,
  BoardStorageRecord,
  BoardZone,
  CardAccent,
  DEFAULT_LAYER,
  DRIVE_CONFIG_FILENAME,
  DriveFileItem,
  DriveFolderCandidate,
  HistoryCategory,
  RelationshipType,
  Storyboard,
  StoryboardScene,
  TARGET_ACCOUNT_EMAIL,
  TARGET_FOLDER_ID,
  TARGET_FOLDER_NAME,
  TARGET_FOLDER_URL,
  VignetteItem,
  ViewportState,
} from './types/board';
import {
  BoardSettings,
  DEFAULT_BACKGROUND,
  DEFAULT_SETTINGS,
  loadBoardSettings,
  saveBoardSettings,
} from './types/settings';
import {
  clearCachedToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  DriveAuthExpiredError,
  DriveConfigFileMeta,
  DriveInsufficientScopeError,
  getFolderMetadata,
  loadDriveConfigJson,
  saveDriveConfigJson,
  scanDriveFolder,
  verifyDriveFilesCoverMetadata,
} from './services/googleDrive';
import {
  ExtractedDocCover,
  extractDocCoversBatch,
} from './services/docCoverExtractor';
import {
  appendHistorySnapshot,
  buildCloudConfigPayload,
  buildSourceStorageKey,
  cloneSnapshotState,
  createEmptyState,
  exportBoardHistoryJson,
  generateId,
  loadBoardRecord,
  mergeLayersWithoutDuplicates,
  mergeStoryboardsWithoutDuplicates,
  parseImportedBoardJson,
  persistBoardRecord,
  pruneBoardRecord,
  reconcileDriveScanWithState,
  syncDriveFilesMetadataIntoState,
} from './services/boardStorage';
import {
  arrangeVignettesGrid,
  formatRelativeTime,
  sanitizeAndOrganizeElements,
} from './utils/fileHelpers';
import { AuthGate } from './components/AuthGate';
import { VignetteCard } from './components/VignetteCard';
import { ZoneBox } from './components/ZoneBox';
import { StickyCard } from './components/StickyCard';
import { HistoryTimelinePanel } from './components/HistoryTimelinePanel';
import { DocumentPreviewModal } from './components/DocumentPreviewModal';
import { SettingsModal } from './components/SettingsModal';
import { BackgroundCustomizerModal } from './components/BackgroundCustomizerModal';
import { CanvasLinksOverlay } from './components/CanvasLinksOverlay';
import { MindMapModal } from './components/MindMapModal';
import { StoryboardModal } from './components/StoryboardModal';
import { StoryboardPlayerBar } from './components/StoryboardPlayerBar';
import { SubdirectoryExplorerDrawer } from './components/SubdirectoryExplorerDrawer';
import {
  DriveSaveConfirmModal,
  DriveSaveConfirmMode,
} from './components/DriveSaveConfirmModal';

type ToolMode = 'select' | 'pan' | 'link';

interface InteractionState {
  type:
    | 'pan'
    | 'marquee'
    | 'drag-vignettes'
    | 'resize-vignette'
    | 'rotate-vignette'
    | 'drag-zone'
    | 'resize-zone'
    | 'drag-sticky'
    | 'resize-sticky';
  startClientX: number;
  startClientY: number;
  startViewport?: ViewportState;
  targetId?: string;
  initialVignettes?: Map<
    string,
    { x: number; y: number; width: number; height: number; rotation: number }
  >;
  initialZone?: { x: number; y: number; width: number; height: number };
  initialSticky?: { x: number; y: number; width: number; height: number };
  centerClientX?: number;
  centerClientY?: number;
  startAngleDeg?: number;
  moved: boolean;
  switchToSelectOnClick?: boolean;
  switchToPanOnClick?: boolean;
}

interface MarqueeRect {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export default function App() {
  // Settings & Preferences state
  const [settings, setSettings] = useState<BoardSettings>(() => loadBoardSettings());
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isBackgroundModalOpen, setIsBackgroundModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Command panels are hidden by default as requested: canvas is 100% clean
  const [areBordersHidden, setAreBordersHidden] = useState(true);
  const autoHideTimerRef = useRef<number | null>(null);

  // Authentication state
  const [authInitialized, setAuthInitialized] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Exclusive target folder state
  const [activeFolder, setActiveFolder] = useState<DriveFolderCandidate | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [coverVerifyNonce, setCoverVerifyNonce] = useState(0);
  const [extractedCoversById, setExtractedCoversById] = useState<
    Record<string, ExtractedDocCover>
  >({});

  // Board Record & Time-Travel History state
  const [record, setRecord] = useState<BoardStorageRecord | null>(null);
  const [viewingIndex, setViewingIndex] = useState<number>(-1);
  const [draftState, setDraftState] = useState<BoardSnapshotState>(createEmptyState());
  const [isTransforming, setIsTransforming] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [, setClockTick] = useState(0);

  // UI & Canvas state (default zoom 100%, default tool is pan/move entire board)
  const [viewport, setViewport] = useState<ViewportState>({ x: 80, y: 80, zoom: 1 });
  const [toolMode, setToolMode] = useState<ToolMode>('pan');
  const [spacePressed, setSpacePressed] = useState(false);
  const [selectedVignetteIds, setSelectedVignetteIds] = useState<string[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedStickyId, setSelectedStickyId] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);

  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [previewItem, setPreviewItem] = useState<VignetteItem | null>(null);
  const [isArrangeMenuOpen, setIsArrangeMenuOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  // Mode de blocage des volets en mode apparence permanente (épinglage / lock)
  const [isBordersPinned, setIsBordersPinned] = useState(false);

  // Arborescence, Liens interactifs & Carte Mentale
  const [isMindMapModalOpen, setIsMindMapModalOpen] = useState(false);
  const [linkingSourceId, setLinkingSourceId] = useState<string | null>(null);
  const [linkingPointerPos, setLinkingPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [selectedLinkIds, setSelectedLinkIds] = useState<string[]>([]);

  // Storyboard, Scénarios & Calques
  const [isStoryboardModalOpen, setIsStoryboardModalOpen] = useState(false);
  const [activePlayingStoryboard, setActivePlayingStoryboard] = useState<Storyboard | null>(null);
  const [activeStoryboardSceneIndex, setActiveStoryboardSceneIndex] = useState(0);

  // Explorateur de sous-répertoires Drive
  const [isSubdirectoryExplorerOpen, setIsSubdirectoryExplorerOpen] = useState(false);

  // Sauvegarde automatique JSON dans le répertoire Google Drive en ligne (« play »)
  const [driveConfigMeta, setDriveConfigMeta] = useState<DriveConfigFileMeta | null>(null);
  const [isSyncingToDrive, setIsSyncingToDrive] = useState(false);
  const [driveSyncError, setDriveSyncError] = useState<string | null>(null);
  const [driveNeedsWritePermission, setDriveNeedsWritePermission] = useState(false);
  const [lastDriveSyncAt, setLastDriveSyncAt] = useState<number | null>(null);
  const [driveConfirmMode, setDriveConfirmMode] = useState<DriveSaveConfirmMode | null>(null);
  const driveConfigFileIdRef = useRef<string | null>(null);
  const isApplyingCloudConfigRef = useRef(false);
  const lastUploadedSignatureRef = useRef<string>('');
  const driveAutoSaveTimerRef = useRef<number | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const interactionRef = useRef<InteractionState | null>(null);
  const viewportRef = useRef<ViewportState>(viewport);
  viewportRef.current = viewport;

  const draftStateRef = useRef<BoardSnapshotState>(draftState);
  draftStateRef.current = draftState;

  const settingsRef = useRef<BoardSettings>(settings);
  settingsRef.current = settings;

  const recordRef = useRef<BoardStorageRecord | null>(record);
  recordRef.current = record;

  const isTimeTraveling =
    record !== null && viewingIndex >= 0 && viewingIndex < record.headIndex;

  // Derived active board state (either live draftState or historical snapshot when time-traveling)
  const displayedState: BoardSnapshotState = useMemo(() => {
    if (record && viewingIndex >= 0 && viewingIndex < record.headIndex) {
      return record.history[viewingIndex]?.state || draftState;
    }
    return draftState;
  }, [record, viewingIndex, draftState]);

  // Save settings when changed
  const handleUpdateSettings = useCallback((newSettings: BoardSettings) => {
    setSettings(newSettings);
    saveBoardSettings(newSettings);
  }, []);

  // Fullscreen API toggle & sync
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Center-scaling zoom helper for the permanent floating zoom slider
  const setZoomCentered = useCallback((nextZoom: number) => {
    const container = canvasRef.current;
    const clamped = Number(Math.min(2.5, Math.max(0.25, nextZoom)).toFixed(3));
    if (!container) {
      setViewport((v) => ({ ...v, zoom: clamped }));
      return;
    }
    const rect = container.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    setViewport((prev) => {
      const scaleRatio = clamped / prev.zoom;
      return {
        zoom: clamped,
        x: Math.round(centerX - (centerX - prev.x) * scaleRatio),
        y: Math.round(centerY - (centerY - prev.y) * scaleRatio),
      };
    });
  }, []);

  // Inactivity auto-retractable borders management
  const resetAutoHideTimer = useCallback(() => {
    if (autoHideTimerRef.current) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }

    if (!settings.autoHideBorders || settings.autoHideDelay === 0 || isBordersPinned) {
      return;
    }

    // Only start timer if panels are currently open and NOT pinned
    if (!areBordersHidden && !isBordersPinned) {
      autoHideTimerRef.current = window.setTimeout(() => {
        // Don't retract if modal or drawer is open or if pinned
        if (
          !isBordersPinned &&
          !isHistoryDrawerOpen &&
          !isSettingsModalOpen &&
          !isBackgroundModalOpen &&
          !isMindMapModalOpen &&
          !isStoryboardModalOpen &&
          !isSubdirectoryExplorerOpen &&
          !driveConfirmMode &&
          !previewItem
        ) {
          setAreBordersHidden(true);
        }
      }, settings.autoHideDelay);
    }
  }, [
    settings.autoHideBorders,
    settings.autoHideDelay,
    areBordersHidden,
    isBordersPinned,
    isHistoryDrawerOpen,
    isSettingsModalOpen,
    isBackgroundModalOpen,
    isMindMapModalOpen,
    isStoryboardModalOpen,
    isSubdirectoryExplorerOpen,
    driveConfirmMode,
    previewItem,
  ]);

  // When pinned, borders are locked in visible state
  const effectiveBordersHidden = areBordersHidden && !isBordersPinned;

  // Toggle pinning/blocking mode for command panels
  const togglePinBorders = useCallback(() => {
    setIsBordersPinned((prev) => {
      const next = !prev;
      if (next) {
        setAreBordersHidden(false);
      }
      return next;
    });
  }, []);

  // When panels are shown and not pinned, start auto-retract timer on inactivity
  useEffect(() => {
    if (!settings.autoHideBorders || isBordersPinned) return;
    if (!areBordersHidden) {
      resetAutoHideTimer();
    }
    return () => {
      if (autoHideTimerRef.current) {
        window.clearTimeout(autoHideTimerRef.current);
      }
    };
  }, [areBordersHidden, isBordersPinned, settings.autoHideBorders, resetAutoHideTimer]);

  // Periodically refresh relative "Enregistré il y a..." label
  useEffect(() => {
    const timer = window.setInterval(() => setClockTick((t) => t + 1), 15000);
    return () => window.clearInterval(timer);
  }, []);

  // Initialize Firebase Auth listener
  useEffect(() => {
    const unsub = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setAuthInitialized(true);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setAccessToken(null);
        setAuthInitialized(true);
      }
    );
    return unsub;
  }, []);

  const handleSignIn = async (forceAccountSelect = false, forceConsent = false) => {
    setIsSigningIn(true);
    setAuthError(null);
    setIsAccountMenuOpen(false);
    try {
      const res = await googleSignIn(forceAccountSelect, TARGET_ACCOUNT_EMAIL, forceConsent);
      setUser(res.user);
      setAccessToken(res.accessToken);
      setDriveNeedsWritePermission(false);
      setDriveSyncError(null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'La connexion Google a été annulée ou a échoué.';
      setAuthError(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    setIsAccountMenuOpen(false);
    await logout();
    setUser(null);
    setAccessToken(null);
    setActiveFolder(null);
    setRecord(null);
    setDraftState(createEmptyState());
    setDriveConfigMeta(null);
    driveConfigFileIdRef.current = null;
    lastUploadedSignatureRef.current = '';
    setDriveNeedsWritePermission(false);
    setDriveSyncError(null);
  };

  // Fit all vignettes cleanly inside the canvas viewport
  const fitBoardToView = useCallback((stateToFit: BoardSnapshotState) => {
    const container = canvasRef.current;
    if (!container) return;
    const items = [
      ...stateToFit.vignettes,
      ...stateToFit.zones,
      ...stateToFit.stickies,
    ];
    if (items.length === 0) {
      setViewport({ x: 40, y: 40, zoom: 1 });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const item of items) {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x + item.width);
      maxY = Math.max(maxY, item.y + item.height);
    }

    const rect = container.getBoundingClientRect();
    const padX = Math.min(64, rect.width * 0.08);
    const padY = Math.min(80, rect.height * 0.1);
    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(200, maxY - minY);
    const scaleX = (rect.width - padX * 2) / contentW;
    const scaleY = (rect.height - padY * 2) / contentH;
    const zoom = Math.min(1.2, Math.max(0.25, Math.min(scaleX, scaleY)));

    const offsetX = (rect.width - contentW * zoom) / 2 - minX * zoom;
    const offsetY = (rect.height - contentH * zoom) / 2 - minY * zoom;

    setViewport({
      x: Math.round(offsetX),
      y: Math.round(offsetY),
      zoom: Number(zoom.toFixed(3)),
    });
  }, []);

  // Center all elements inside canvas viewport strictly at default zoom 100% (zoom = 1)
  const centerBoardAt100 = useCallback((stateToCenter: BoardSnapshotState) => {
    const container = canvasRef.current;
    if (!container) return;
    const items = [
      ...stateToCenter.vignettes,
      ...stateToCenter.zones,
      ...stateToCenter.stickies,
    ];
    if (items.length === 0) {
      setViewport({ x: 80, y: 80, zoom: 1 });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const item of items) {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x + item.width);
      maxY = Math.max(maxY, item.y + item.height);
    }

    const rect = container.getBoundingClientRect();
    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(200, maxY - minY);

    // Zoom is strictly 100% (1) as requested
    let offsetX = (rect.width - contentW) / 2 - minX;
    let offsetY = (rect.height - contentH) / 2 - minY;

    if (offsetX + minX < 80) offsetX = 80 - minX;
    if (offsetY + minY < 80) offsetY = 80 - minY;

    setViewport({
      x: Math.round(offsetX),
      y: Math.round(offsetY),
      zoom: 1,
    });
  }, []);

  /**
   * Commit a new whiteboard mutation to the auto-saved history timeline.
   */
  const commitBoardChange = useCallback(
    (
      nextState: BoardSnapshotState,
      actionLabel: string,
      category: HistoryCategory,
      details?: string
    ) => {
      setDraftState(nextState);
      setRecord((prev) => {
        if (!prev) return prev;
        const updated = appendHistorySnapshot(
          prev,
          nextState,
          actionLabel,
          category,
          details
        );
        setViewingIndex(updated.headIndex);
        setLastSavedAt(Date.now());
        return updated;
      });
    },
    []
  );

  // Link CRUD handlers
  const handleAddLink = useCallback(
    (fromId: string, toId: string, type: RelationshipType, label?: string) => {
      if (fromId === toId) return;
      const existing = (draftState.links || []).some(
        (l) =>
          (l.fromId === fromId && l.toId === toId) ||
          (l.type === 'reciprocal' && l.fromId === toId && l.toId === fromId)
      );
      if (existing) return;

      const newLink: BoardLink = {
        id: generateId('lnk'),
        fromId,
        toId,
        type,
        label,
        color: type === 'subordinate' ? '#2563EB' : '#059669',
        createdAt: Date.now(),
      };

      const next: BoardSnapshotState = {
        ...draftState,
        links: [...(draftState.links || []), newLink],
      };
      const typeLabel = type === 'subordinate' ? 'subordonné' : 'réciproque';
      commitBoardChange(next, `Lien ${typeLabel} ajouté`, 'link');
    },
    [draftState, commitBoardChange]
  );

  const handleUpdateLink = useCallback(
    (updatedLink: BoardLink) => {
      const next: BoardSnapshotState = {
        ...draftState,
        links: (draftState.links || []).map((l) => (l.id === updatedLink.id ? updatedLink : l)),
      };
      commitBoardChange(next, 'Lien modifié', 'link');
    },
    [draftState, commitBoardChange]
  );

  const handleDeleteLink = useCallback(
    (linkId: string) => {
      const next: BoardSnapshotState = {
        ...draftState,
        links: (draftState.links || []).filter((l) => l.id !== linkId),
      };
      setSelectedLinkIds((prev) => prev.filter((id) => id !== linkId));
      commitBoardChange(next, 'Lien supprimé', 'link');
    },
    [draftState, commitBoardChange]
  );

  // Layers handlers
  const handleSaveLayers = useCallback(
    (newLayers: BoardLayer[], label: string) => {
      const next: BoardSnapshotState = {
        ...draftState,
        layers: newLayers,
      };
      commitBoardChange(next, label, 'layer');
    },
    [draftState, commitBoardChange]
  );

  const handleUpdateItemLayer = useCallback(
    (itemId: string, layerId: string) => {
      const next: BoardSnapshotState = {
        ...draftState,
        vignettes: draftState.vignettes.map((v) =>
          v.id === itemId ? { ...v, layerId } : v
        ),
        zones: draftState.zones.map((z) => (z.id === itemId ? { ...z, layerId } : z)),
        stickies: draftState.stickies.map((s) =>
          s.id === itemId ? { ...s, layerId } : s
        ),
        links: (draftState.links || []).map((l) =>
          l.id === itemId ? { ...l, layerId } : l
        ),
      };
      commitBoardChange(next, 'Attribution de calque', 'layer');
    },
    [draftState, commitBoardChange]
  );

  // Storyboard handlers
  const handleSaveStoryboards = useCallback(
    (newStoryboards: Storyboard[], label: string) => {
      const next: BoardSnapshotState = {
        ...draftState,
        storyboards: newStoryboards,
      };
      commitBoardChange(next, label, 'storyboard');
    },
    [draftState, commitBoardChange]
  );

  // Atomic import of storyboards + layers from JSON without stale-closure overwrite
  const handleImportStoryboardsAndLayers = useCallback(
    (
      importedStoryboards: Storyboard[],
      importedLayers?: BoardLayer[],
      label?: string
    ): Storyboard[] => {
      const { merged: mergedStoryboards, added } = mergeStoryboardsWithoutDuplicates(
        draftState.storyboards || [],
        importedStoryboards
      );
      const mergedLayers = mergeLayersWithoutDuplicates(
        draftState.layers || [DEFAULT_LAYER],
        importedLayers
      );
      const next: BoardSnapshotState = {
        ...draftState,
        storyboards: mergedStoryboards,
        layers: mergedLayers,
        activeStoryboardId: added[0]?.id ?? draftState.activeStoryboardId ?? null,
      };
      commitBoardChange(
        next,
        label || `Import JSON de ${added.length} storyboard${added.length > 1 ? 's' : ''}`,
        'import'
      );
      return added;
    },
    [draftState, commitBoardChange]
  );

  // Extract cover images directly from Google Docs / .docx / .doc / .odt / .pptx documents
  const refreshDocCoversForVignettes = useCallback(
    async (
      token: string,
      vignettes: VignetteItem[],
      forceRefresh = false
    ): Promise<number> => {
      if (!token || vignettes.length === 0) return 0;
      try {
        const extractedMap = await extractDocCoversBatch(token, vignettes, {
          forceRefresh,
          concurrency: 4,
        });
        if (extractedMap.size === 0) return 0;
        setExtractedCoversById((prev) => {
          const next = { ...prev };
          extractedMap.forEach((cover, id) => {
            next[id] = cover;
          });
          return next;
        });
        return extractedMap.size;
      } catch (err: unknown) {
        if (err instanceof DriveAuthExpiredError) {
          clearCachedToken();
          setAccessToken(null);
          setAuthError(err.message);
        }
        return 0;
      }
    },
    []
  );

  // Sync live cover images & Drive metadata whenever a subdirectory rescan runs
  const handleSyncScannedDriveFiles = useCallback(
    (scannedFiles: DriveFileItem[]) => {
      if (!scannedFiles || scannedFiles.length === 0) return;
      const synced = syncDriveFilesMetadataIntoState(draftState, scannedFiles);
      const token = getAccessToken() || accessToken;
      if (token) {
        const scannedIdSet = new Set(scannedFiles.map((f) => f.id));
        const matchingCards = synced.nextState.vignettes.filter((v) =>
          scannedIdSet.has(v.id)
        );
        if (matchingCards.length > 0) {
          void refreshDocCoversForVignettes(token, matchingCards, true);
        }
      }
      if (synced.updatedCount === 0) return;

      setDraftState(synced.nextState);
      setRecord((prev) => {
        if (!prev || prev.headIndex < 0 || !prev.history[prev.headIndex]) return prev;
        const nextHistory = prev.history.map((entry, idx) =>
          idx === prev.headIndex
            ? {
                ...entry,
                vignetteCount: synced.nextState.vignettes.length,
                state: cloneSnapshotState(synced.nextState),
              }
            : entry
        );
        const updated: BoardStorageRecord = {
          ...prev,
          lastScanAt: Date.now(),
          history: nextHistory,
        };
        persistBoardRecord(updated);
        return updated;
      });
      setCoverVerifyNonce((n) => n + 1);
      setLastSavedAt(Date.now());
    },
    [draftState, accessToken, refreshDocCoversForVignettes]
  );

  const handleStartStoryboardPlayback = useCallback((storyboard: Storyboard) => {
    setActivePlayingStoryboard(storyboard);
    setActiveStoryboardSceneIndex(0);
    if (storyboard.scenes.length > 0 && storyboard.scenes[0].viewport) {
      setViewport(storyboard.scenes[0].viewport);
    }
  }, []);

  const handleSelectStoryboardScene = useCallback(
    (index: number) => {
      if (!activePlayingStoryboard) return;
      const clamped = Math.max(0, Math.min(index, activePlayingStoryboard.scenes.length - 1));
      setActiveStoryboardSceneIndex(clamped);
      const scene = activePlayingStoryboard.scenes[clamped];
      if (scene?.viewport) {
        setViewport(scene.viewport);
      }
    },
    [activePlayingStoryboard]
  );

  const handleCloseStoryboardPlayer = useCallback(() => {
    setActivePlayingStoryboard(null);
    setActiveStoryboardSceneIndex(0);
  }, []);

  const handleCreateStoryboardFromSelection = useCallback(
    (itemIds: string[], title: string) => {
      const itemSet = new Set(itemIds);
      const connectedLinkIds = (draftState.links || [])
        .filter((l) => itemSet.has(l.fromId) && itemSet.has(l.toId))
        .map((l) => l.id);

      const newStoryboard: Storyboard = {
        id: generateId('stb'),
        title,
        description: `Scénario basé sur ${itemIds.length} fiches`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        scenes: [
          {
            id: generateId('scn'),
            title: 'Scène 1 : Vue sélectionnée',
            description: 'Éléments inclus dans le scénario',
            itemIds,
            linkIds: connectedLinkIds,
            viewport: { ...viewportRef.current },
            durationSec: 5,
            order: 0,
          },
        ],
      };

      const next: BoardSnapshotState = {
        ...draftState,
        storyboards: [...(draftState.storyboards || []), newStoryboard],
        activeStoryboardId: newStoryboard.id,
      };
      commitBoardChange(next, `Storyboard créé — ${title}`, 'storyboard');
      setIsStoryboardModalOpen(true);
    },
    [draftState, commitBoardChange]
  );

  // Unified items map for CanvasLinksOverlay
  const deskItemsMap = useMemo(() => {
    const map = new Map<
      string,
      { x: number; y: number; width: number; height: number; title: string }
    >();
    displayedState.vignettes.forEach((v) => {
      map.set(v.id, {
        x: v.x,
        y: v.y,
        width: v.width,
        height: v.height,
        title: v.name,
      });
    });
    displayedState.zones.forEach((z) => {
      map.set(z.id, {
        x: z.x,
        y: z.y,
        width: z.width,
        height: z.height,
        title: z.title,
      });
    });
    displayedState.stickies.forEach((s) => {
      map.set(s.id, {
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
        title: s.text.slice(0, 20) || 'Note',
      });
    });
    return map;
  }, [displayedState.vignettes, displayedState.zones, displayedState.stickies]);

  const hiddenLayerIds = useMemo(() => {
    const set = new Set<string>();
    const layers = displayedState.layers || [];
    layers.forEach((l) => {
      if (!l.visible) set.add(l.id);
    });
    return set;
  }, [displayedState.layers]);

  const activeSceneItemIds = useMemo(() => {
    if (!activePlayingStoryboard) return null;
    const scene = activePlayingStoryboard.scenes[activeStoryboardSceneIndex];
    return scene ? new Set(scene.itemIds) : null;
  }, [activePlayingStoryboard, activeStoryboardSceneIndex]);

  const activeSceneLinkIds = useMemo(() => {
    if (!activePlayingStoryboard) return null;
    const scene = activePlayingStoryboard.scenes[activeStoryboardSceneIndex];
    return scene ? new Set(scene.linkIds) : null;
  }, [activePlayingStoryboard, activeStoryboardSceneIndex]);

  const focusItemOnCanvas = useCallback(
    (itemId: string) => {
      const item = deskItemsMap.get(itemId);
      const container = canvasRef.current;
      if (!item || !container) return;
      const rect = container.getBoundingClientRect();
      const targetZoom = Math.max(0.85, viewport.zoom);
      setViewport({
        zoom: targetZoom,
        x: Math.round(rect.width / 2 - (item.x + item.width / 2) * targetZoom),
        y: Math.round(rect.height / 2 - (item.y + item.height / 2) * targetZoom),
      });
      setSelectedVignetteIds(displayedState.vignettes.some((v) => v.id === itemId) ? [itemId] : []);
      setSelectedZoneId(displayedState.zones.some((z) => z.id === itemId) ? itemId : null);
      setSelectedStickyId(displayedState.stickies.some((s) => s.id === itemId) ? itemId : null);
    },
    [deskItemsMap, viewport.zoom, displayedState.vignettes, displayedState.zones, displayedState.stickies]
  );

  /**
   * Perform a LIVE scan of the exclusive target Google Drive folder (TARGET_FOLDER_ID: 1ky9XPmYAvkPB_EHrp5Eo_hq0Xqk9cKs4)
   * on each access, and reconcile with saved board history.
   */
  const runDriveScan = useCallback(
    async (folderIdToScan = TARGET_FOLDER_ID, autoFitOnInitial = false) => {
      const token = getAccessToken() || accessToken;
      if (!token) return;

      setIsScanning(true);
      setScanError(null);
      setScanNotice(null);
      setIsReplaying(false);

      try {
        let chosenFolder: DriveFolderCandidate | null = null;
        try {
          chosenFolder = await getFolderMetadata(token, folderIdToScan);
        } catch {
          chosenFolder = {
            id: folderIdToScan,
            name: TARGET_FOLDER_NAME,
            webViewLink: TARGET_FOLDER_URL,
            owners: [{ emailAddress: TARGET_ACCOUNT_EMAIL, displayName: 'Emmanuel Malfait' }],
          };
        }

        setActiveFolder(chosenFolder);

        const storageKey = buildSourceStorageKey('exclusive-folder', chosenFolder.id);
        const ownerEmail =
          chosenFolder.owners?.[0]?.emailAddress || TARGET_ACCOUNT_EMAIL;
        let existingRecord = loadBoardRecord(
          storageKey,
          'exclusive-folder',
          chosenFolder.id,
          chosenFolder.name,
          ownerEmail
        );

        // Check if an online JSON parameters file (`driveboard-parametres.json`) exists in `play`
        let loadedFromDriveNotice = false;
        try {
          const remoteConfig = await loadDriveConfigJson(token, chosenFolder.id);
          if (remoteConfig) {
            driveConfigFileIdRef.current = remoteConfig.meta.id;
            setDriveConfigMeta(remoteConfig.meta);
            const parsedRemote = parseImportedBoardJson(remoteConfig.rawText);
            if (parsedRemote.ok && parsedRemote.kind === 'history') {
              const localHeadTs =
                existingRecord.headIndex >= 0 && existingRecord.history[existingRecord.headIndex]
                  ? existingRecord.history[existingRecord.headIndex].timestamp
                  : 0;
              const remoteTs =
                parsedRemote.updatedAt ||
                parsedRemote.entries[parsedRemote.entries.length - 1]?.timestamp ||
                0;

              if (existingRecord.history.length === 0 || remoteTs > localHeadTs + 1000) {
                isApplyingCloudConfigRef.current = true;
                existingRecord = pruneBoardRecord({
                  ...existingRecord,
                  folderId: chosenFolder.id,
                  folderName: chosenFolder.name,
                  folderOwner: ownerEmail,
                  history: parsedRemote.entries,
                  headIndex: parsedRemote.entries.length - 1,
                });
                persistBoardRecord(existingRecord);

                if (parsedRemote.settings) {
                  const mergedSettings: BoardSettings = {
                    ...parsedRemote.settings,
                    autoSaveToDrive: Boolean(
                      parsedRemote.settings.autoSaveToDrive || settingsRef.current.autoSaveToDrive
                    ),
                    driveAutoSaveConfirmed: Boolean(
                      parsedRemote.settings.driveAutoSaveConfirmed ||
                        settingsRef.current.driveAutoSaveConfirmed
                    ),
                  };
                  setSettings(mergedSettings);
                  saveBoardSettings(mergedSettings);
                }
                loadedFromDriveNotice = true;
                window.setTimeout(() => {
                  isApplyingCloudConfigRef.current = false;
                }, 400);
              }
            }
          }
        } catch (remoteErr: unknown) {
          if (remoteErr instanceof DriveAuthExpiredError) {
            throw remoteErr;
          }
          // Non-fatal: continue with local record if remote JSON cannot be read
        }

        const baseState =
          existingRecord.headIndex >= 0 &&
          existingRecord.history[existingRecord.headIndex]
            ? cloneSnapshotState(
                existingRecord.history[existingRecord.headIndex].state
              )
            : createEmptyState();

        // Live scan of Drive folder contents + cover image verification on every rescan
        const files = await scanDriveFolder(token, chosenFolder.id);
        const verifiedMetadataById = await verifyDriveFilesCoverMetadata(
          token,
          files,
          baseState.vignettes
        );
        const reconciled = reconcileDriveScanWithState(
          baseState,
          files,
          verifiedMetadataById
        );
        const organizedState = sanitizeAndOrganizeElements(reconciled.nextState);

        let updatedRecord: BoardStorageRecord = {
          ...existingRecord,
          folderId: chosenFolder.id,
          folderName: chosenFolder.name,
          folderOwner: ownerEmail,
          lastScanAt: Date.now(),
        };

        const coverSuffix =
          reconciled.nonFolderCount > 0
            ? ` · ${reconciled.coversPresentCount}/${reconciled.nonFolderCount} couverture${
                reconciled.nonFolderCount > 1 ? 's' : ''
              } vérifiée${reconciled.nonFolderCount > 1 ? 's' : ''}${
                reconciled.coversUpdatedCount > 0
                  ? ` (${reconciled.coversUpdatedCount} actualisée${
                      reconciled.coversUpdatedCount > 1 ? 's' : ''
                    })`
                  : ''
              }`
            : '';

        if (updatedRecord.history.length === 0) {
          updatedRecord = appendHistorySnapshot(
            updatedRecord,
            organizedState,
            `Scan initial — ${chosenFolder.name}`,
            'scan',
            `${files.length} document${files.length > 1 ? 's' : ''} détecté${
              files.length > 1 ? 's' : ''
            }${coverSuffix}`
          );
          setScanNotice(
            `Scan terminé : ${files.length} document${
              files.length > 1 ? 's' : ''
            } chargé${files.length > 1 ? 's' : ''}${coverSuffix}`
          );
        } else if (reconciled.hasStructuralChanges) {
          const parts: string[] = [];
          if (reconciled.addedCount > 0)
            parts.push(
              `+${reconciled.addedCount} nouveau${reconciled.addedCount > 1 ? 'x' : ''}`
            );
          if (reconciled.updatedCount > 0)
            parts.push(`${reconciled.updatedCount} mis à jour`);
          if (reconciled.reappearedCount > 0)
            parts.push(
              `${reconciled.reappearedCount} restauré${
                reconciled.reappearedCount > 1 ? 's' : ''
              }`
            );
          if (reconciled.missingCount > 0)
            parts.push(
              `${reconciled.missingCount} absent${
                reconciled.missingCount > 1 ? 's' : ''
              } de Drive`
            );

          const summary = parts.join(' · ');
          updatedRecord = appendHistorySnapshot(
            updatedRecord,
            organizedState,
            `Scan Drive (${summary})`,
            'scan',
            `${files.length} fichier${files.length > 1 ? 's' : ''} dans « ${
              chosenFolder.name
            } »${coverSuffix}`
          );
          setScanNotice(`Synchronisé : ${summary}${coverSuffix}`);
        } else {
          // Always persist freshly verified cover images & metadata into the head snapshot
          if (
            updatedRecord.headIndex >= 0 &&
            updatedRecord.history[updatedRecord.headIndex]
          ) {
            updatedRecord = {
              ...updatedRecord,
              history: updatedRecord.history.map((entry, idx) =>
                idx === updatedRecord.headIndex
                  ? {
                      ...entry,
                      vignetteCount: organizedState.vignettes.length,
                      state: cloneSnapshotState(organizedState),
                    }
                  : entry
              ),
            };
          }
          persistBoardRecord(updatedRecord);
          setScanNotice(
            `${
              loadedFromDriveNotice ? 'Paramètres JSON chargés depuis Drive · ' : ''
            }Répertoire « ${chosenFolder.name} » à jour (${files.length} fichier${
              files.length > 1 ? 's' : ''
            })${coverSuffix}`
          );
        }

        setRecord(updatedRecord);
        setDraftState(organizedState);
        setViewingIndex(updatedRecord.headIndex);
        setCoverVerifyNonce((n) => n + 1);
        setLastSavedAt(Date.now());
        setSelectedVignetteIds([]);
        setSelectedZoneId(null);
        setSelectedStickyId(null);

        // Extract cover images directly from Google Docs / .docx / .doc files in background
        void refreshDocCoversForVignettes(
          token,
          organizedState.vignettes,
          !autoFitOnInitial
        );

        if (autoFitOnInitial) {
          window.setTimeout(() => centerBoardAt100(organizedState), 60);
        }
      } catch (err: unknown) {
        if (err instanceof DriveAuthExpiredError) {
          clearCachedToken();
          setAccessToken(null);
          setAuthError(err.message);
        } else {
          setScanError(
            err instanceof Error
              ? err.message
              : `Erreur lors de la lecture du répertoire ${folderIdToScan}.`
          );
        }
      } finally {
        setIsScanning(false);
      }
    },
    [accessToken, centerBoardAt100, fitBoardToView, refreshDocCoversForVignettes]
  );

  // Automatic live scan of TARGET_FOLDER_ID on each access
  useEffect(() => {
    if (!accessToken) return;
    if (settings.autoScanOnAccess) {
      runDriveScan(TARGET_FOLDER_ID, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Compute a compact signature for detecting real changes to upload to Google Drive
  const buildCloudSyncSignature = useCallback(
    (s: BoardSettings, r: BoardStorageRecord | null): string => {
      const head = r && r.headIndex >= 0 ? r.history[r.headIndex] : null;
      return JSON.stringify({
        s,
        headId: head?.id || '',
        headTs: head?.timestamp || 0,
        len: r?.history.length || 0,
        vCount: head?.vignetteCount || 0,
        lastScanAt: r?.lastScanAt || 0,
      });
    },
    []
  );

  // Upload `driveboard-parametres.json` into the user's online `play` Google Drive folder
  const performDriveConfigSave = useCallback(
    async (
      overrideSettings?: BoardSettings,
      overrideRecord?: BoardStorageRecord | null,
      overrideState?: BoardSnapshotState,
      showNotice = false,
      overrideToken?: string | null
    ): Promise<boolean> => {
      const token = overrideToken || getAccessToken() || accessToken;
      if (!token) return false;

      const effectiveSettings = overrideSettings || settingsRef.current;
      const folderId = activeFolder?.id || TARGET_FOLDER_ID;
      const folderName = activeFolder?.name || TARGET_FOLDER_NAME;
      const ownerEmail =
        activeFolder?.owners?.[0]?.emailAddress || TARGET_ACCOUNT_EMAIL;

      const effectiveState = overrideState || draftStateRef.current;
      const effectiveRecord: BoardStorageRecord =
        overrideRecord ||
        recordRef.current || {
          sourceKey: buildSourceStorageKey('exclusive-folder', folderId),
          sourceType: 'exclusive-folder',
          folderId,
          folderName,
          folderOwner: ownerEmail,
          lastScanAt: Date.now(),
          history: [
            {
              id: generateId('snap'),
              timestamp: Date.now(),
              actionLabel: 'Sauvegarde paramètres JSON',
              category: 'scan',
              vignetteCount: effectiveState.vignettes.length,
              state: cloneSnapshotState(effectiveState),
            },
          ],
          headIndex: 0,
        };

      setIsSyncingToDrive(true);
      setDriveSyncError(null);
      try {
        const payload = buildCloudConfigPayload(
          folderId,
          folderName,
          effectiveSettings,
          effectiveRecord,
          effectiveState
        );
        const jsonText = JSON.stringify(payload, null, 2);
        const savedMeta = await saveDriveConfigJson(
          token,
          folderId,
          jsonText,
          driveConfigFileIdRef.current
        );
        driveConfigFileIdRef.current = savedMeta.id;
        setDriveConfigMeta(savedMeta);
        setLastDriveSyncAt(Date.now());
        setDriveNeedsWritePermission(false);
        setDriveSyncError(null);
        lastUploadedSignatureRef.current = buildCloudSyncSignature(
          effectiveSettings,
          effectiveRecord
        );
        if (showNotice) {
          setScanNotice(
            `Paramètres JSON enregistrés (${DRIVE_CONFIG_FILENAME}) dans le répertoire « ${folderName} » sur Google Drive.`
          );
        }
        return true;
      } catch (err: unknown) {
        if (err instanceof DriveAuthExpiredError) {
          clearCachedToken();
          setAccessToken(null);
          setAuthError(err.message);
        } else if (err instanceof DriveInsufficientScopeError) {
          setDriveNeedsWritePermission(true);
          setDriveSyncError(err.message);
        } else {
          setDriveSyncError(
            err instanceof Error
              ? err.message
              : "Impossible d'enregistrer les paramètres JSON sur Google Drive."
          );
        }
        return false;
      } finally {
        setIsSyncingToDrive(false);
      }
    },
    [accessToken, activeFolder, buildCloudSyncSignature]
  );

  // Explicit confirmation handlers before writing/enabling automatic JSON backup in Drive
  const handleRequestToggleAutoSaveToDrive = useCallback(
    (enable: boolean) => {
      if (!enable) {
        handleUpdateSettings({
          ...settingsRef.current,
          autoSaveToDrive: false,
        });
        setScanNotice('Sauvegarde automatique sur Google Drive désactivée.');
        return;
      }
      setDriveConfirmMode('enable-autosave');
    },
    [handleUpdateSettings]
  );

  const handleRequestSaveNowToDrive = useCallback(() => {
    setDriveConfirmMode('manual-save');
  }, []);

  const handleConfirmDriveSave = useCallback(async () => {
    const mode = driveConfirmMode;
    if (!mode) return;

    if (mode === 'enable-autosave') {
      const nextSettings: BoardSettings = {
        ...settingsRef.current,
        autoSaveToDrive: true,
        driveAutoSaveConfirmed: true,
      };
      handleUpdateSettings(nextSettings);
      await performDriveConfigSave(nextSettings, recordRef.current, draftStateRef.current, true);
      setDriveConfirmMode(null);
      return;
    }

    await performDriveConfigSave(
      settingsRef.current,
      recordRef.current,
      draftStateRef.current,
      true
    );
    setDriveConfirmMode(null);
  }, [driveConfirmMode, handleUpdateSettings, performDriveConfigSave]);

  const handleGrantDriveWritePermission = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setDriveSyncError(null);
    try {
      const res = await googleSignIn(false, TARGET_ACCOUNT_EMAIL, true);
      setUser(res.user);
      setAccessToken(res.accessToken);
      setDriveNeedsWritePermission(false);
      if (settingsRef.current.autoSaveToDrive && settingsRef.current.driveAutoSaveConfirmed) {
        await performDriveConfigSave(
          settingsRef.current,
          recordRef.current,
          draftStateRef.current,
          true,
          res.accessToken
        );
      }
    } catch (err: unknown) {
      setDriveSyncError(
        err instanceof Error
          ? err.message
          : "Impossible d'obtenir l'autorisation d'écriture Google Drive."
      );
    } finally {
      setIsSigningIn(false);
    }
  }, [performDriveConfigSave]);

  // Manually reload `driveboard-parametres.json` from the online `play` folder
  const handleLoadFromDriveConfig = useCallback(async () => {
    const token = getAccessToken() || accessToken;
    if (!token) return;
    const folderId = activeFolder?.id || TARGET_FOLDER_ID;
    const folderName = activeFolder?.name || TARGET_FOLDER_NAME;
    const ownerEmail =
      activeFolder?.owners?.[0]?.emailAddress || TARGET_ACCOUNT_EMAIL;

    setIsSyncingToDrive(true);
    setDriveSyncError(null);
    setScanError(null);
    try {
      const remote = await loadDriveConfigJson(token, folderId);
      if (!remote) {
        setScanNotice(
          `Aucun fichier ${DRIVE_CONFIG_FILENAME} trouvé dans « ${folderName} ».`
        );
        return;
      }

      driveConfigFileIdRef.current = remote.meta.id;
      setDriveConfigMeta(remote.meta);

      const parsed = parseImportedBoardJson(remote.rawText);
      if (!parsed.ok || parsed.kind !== 'history') {
        setDriveSyncError(
          parsed.ok
            ? 'Format de sauvegarde Drive non reconnu.'
            : parsed.error
        );
        return;
      }

      isApplyingCloudConfigRef.current = true;
      let finalHeadState = cloneSnapshotState(parsed.headState);
      if (finalHeadState.vignettes.length > 0) {
        const verifiedMap = await verifyDriveFilesCoverMetadata(
          token,
          [],
          finalHeadState.vignettes
        );
        const synced = syncDriveFilesMetadataIntoState(
          finalHeadState,
          Array.from(verifiedMap.values())
        );
        finalHeadState = synced.nextState;
      }

      const loadedEntries = parsed.entries.map((entry, idx) =>
        idx === parsed.entries.length - 1
          ? {
              ...entry,
              vignetteCount: finalHeadState.vignettes.length,
              state: cloneSnapshotState(finalHeadState),
            }
          : entry
      );

      const restoredRecord = pruneBoardRecord({
        sourceKey: buildSourceStorageKey('exclusive-folder', folderId),
        sourceType: 'exclusive-folder',
        folderId,
        folderName,
        folderOwner: ownerEmail,
        lastScanAt: Date.now(),
        history: loadedEntries,
        headIndex: loadedEntries.length - 1,
      });

      persistBoardRecord(restoredRecord);
      setRecord(restoredRecord);
      setDraftState(finalHeadState);
      setViewingIndex(restoredRecord.headIndex);
      setCoverVerifyNonce((n) => n + 1);
      setLastSavedAt(Date.now());

      if (parsed.settings) {
        const nextSettings: BoardSettings = {
          ...parsed.settings,
          autoSaveToDrive: Boolean(
            parsed.settings.autoSaveToDrive || settingsRef.current.autoSaveToDrive
          ),
          driveAutoSaveConfirmed: Boolean(
            parsed.settings.driveAutoSaveConfirmed ||
              settingsRef.current.driveAutoSaveConfirmed
          ),
        };
        setSettings(nextSettings);
        saveBoardSettings(nextSettings);
        lastUploadedSignatureRef.current = buildCloudSyncSignature(
          nextSettings,
          restoredRecord
        );
      }

      if (finalHeadState.vignettes.length > 0) {
        void refreshDocCoversForVignettes(token, finalHeadState.vignettes, false);
      }

      setScanNotice(
        `Paramètres JSON rechargés depuis « ${folderName} » (${finalHeadState.vignettes.length} fiche${
          finalHeadState.vignettes.length > 1 ? 's' : ''
        }).`
      );
      window.setTimeout(() => {
        isApplyingCloudConfigRef.current = false;
      }, 400);
    } catch (err: unknown) {
      isApplyingCloudConfigRef.current = false;
      if (err instanceof DriveAuthExpiredError) {
        clearCachedToken();
        setAccessToken(null);
        setAuthError(err.message);
      } else {
        setDriveSyncError(
          err instanceof Error
            ? err.message
            : 'Erreur lors du chargement des paramètres depuis Google Drive.'
        );
      }
    } finally {
      setIsSyncingToDrive(false);
    }
  }, [accessToken, activeFolder, buildCloudSyncSignature, refreshDocCoversForVignettes]);

  // Automatic debounced synchronization to Google Drive (`driveboard-parametres.json`)
  useEffect(() => {
    if (
      !settings.autoSaveToDrive ||
      !settings.driveAutoSaveConfirmed ||
      !accessToken ||
      !record ||
      isTimeTraveling ||
      isTransforming ||
      driveNeedsWritePermission ||
      isApplyingCloudConfigRef.current
    ) {
      return;
    }

    const signature = buildCloudSyncSignature(settings, record);
    if (signature === lastUploadedSignatureRef.current) {
      return;
    }

    if (driveAutoSaveTimerRef.current) {
      window.clearTimeout(driveAutoSaveTimerRef.current);
    }

    driveAutoSaveTimerRef.current = window.setTimeout(() => {
      void performDriveConfigSave(settings, record, draftStateRef.current, false);
    }, 1800);

    return () => {
      if (driveAutoSaveTimerRef.current) {
        window.clearTimeout(driveAutoSaveTimerRef.current);
      }
    };
  }, [
    settings,
    record,
    accessToken,
    isTimeTraveling,
    isTransforming,
    driveNeedsWritePermission,
    buildCloudSyncSignature,
    performDriveConfigSave,
  ]);

  // Animated Time-Travel Replay loop with configurable speed
  useEffect(() => {
    if (!isReplaying || !record || record.history.length < 2) return;
    const intervalMap = {
      slow: 1200,
      normal: 750,
      fast: 400,
    };
    const speedMs = intervalMap[settings.replaySpeed] || 750;

    const timer = window.setInterval(() => {
      setViewingIndex((prev) => {
        if (prev >= record.history.length - 1) {
          setIsReplaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [isReplaying, record, settings.replaySpeed]);

  // Undo & Redo handlers
  const handleUndo = useCallback(() => {
    if (!record || record.history.length === 0) return;
    setIsReplaying(false);
    setViewingIndex((prev) => Math.max(0, prev - 1));
  }, [record]);

  const handleRedo = useCallback(() => {
    if (!record || record.history.length === 0) return;
    setIsReplaying(false);
    setViewingIndex((prev) => Math.min(record.history.length - 1, prev + 1));
  }, [record]);

  // Keyboard shortcuts (including 'F' for Fullscreen)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.code === 'Space' && !isEditingInput) {
        e.preventDefault();
        setSpacePressed(true);
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditingInput) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !isEditingInput) {
        e.preventDefault();
        handleRedo();
      }

      if (e.key.toLowerCase() === 'f' && !isEditingInput && !(e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        toggleFullscreen();
      }

      if (e.key === 'Escape') {
        setSelectedVignetteIds([]);
        setSelectedZoneId(null);
        setSelectedStickyId(null);
        setIsArrangeMenuOpen(false);
        setIsAccountMenuOpen(false);
        setIsReplaying(false);
        setIsSettingsModalOpen(false);
      }

      if (!isEditingInput && (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'm')) {
        setAreBordersHidden((prev) => !prev);
      }

      if (!isEditingInput && e.key.toLowerCase() === 'v') {
        setToolMode('select');
      }
      if (!isEditingInput && e.key.toLowerCase() === 'h') {
        setToolMode('pan');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndo, handleRedo, toggleFullscreen]);

  // Wheel Zoom on Canvas
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = canvasRef.current;
    if (!container) return;

    if (settings.hideDuringInteraction) {
      setAreBordersHidden(true);
    }

    const rect = container.getBoundingClientRect();
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.09 : 0.915;
    setViewport((prev) => {
      const nextZoom = Number(
        Math.min(2.5, Math.max(0.25, prev.zoom * zoomFactor)).toFixed(3)
      );
      const scaleRatio = nextZoom / prev.zoom;
      return {
        zoom: nextZoom,
        x: Math.round(pointerX - (pointerX - prev.x) * scaleRatio),
        y: Math.round(pointerY - (pointerY - prev.y) * scaleRatio),
      };
    });
  };

  // Multi-Touch Pinch-to-Zoom gesture on smartphone
  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;

    let initialDist = 0;
    let initialCenter = { x: 0, y: 0 };
    let initialViewportTouch: ViewportState = { ...viewportRef.current };
    let isPinching = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2 && settings.enablePinchToZoom) {
        e.preventDefault();
        isPinching = true;
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        initialDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        initialCenter = {
          x: (t1.clientX + t2.clientX) / 2,
          y: (t1.clientY + t2.clientY) / 2,
        };
        initialViewportTouch = { ...viewportRef.current };
        if (settings.hideDuringInteraction) {
          setAreBordersHidden(true);
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (isPinching && e.touches.length === 2) {
        e.preventDefault();
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const curDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        if (initialDist > 10) {
          const scale = curDist / initialDist;
          const nextZoom = Math.min(2.5, Math.max(0.25, initialViewportTouch.zoom * scale));
          const rect = canvasEl.getBoundingClientRect();
          const worldX =
            (initialCenter.x - rect.left - initialViewportTouch.x) / initialViewportTouch.zoom;
          const worldY =
            (initialCenter.y - rect.top - initialViewportTouch.y) / initialViewportTouch.zoom;
          const curCenter = {
            x: (t1.clientX + t2.clientX) / 2,
            y: (t1.clientY + t2.clientY) / 2,
          };
          const nextX = curCenter.x - rect.left - worldX * nextZoom;
          const nextY = curCenter.y - rect.top - worldY * nextZoom;
          setViewport({
            zoom: Number(nextZoom.toFixed(3)),
            x: Math.round(nextX),
            y: Math.round(nextY),
          });
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        isPinching = false;
      }
    };

    canvasEl.addEventListener('touchstart', onTouchStart, { passive: false });
    canvasEl.addEventListener('touchmove', onTouchMove, { passive: false });
    canvasEl.addEventListener('touchend', onTouchEnd);
    canvasEl.addEventListener('touchcancel', onTouchEnd);

    return () => {
      canvasEl.removeEventListener('touchstart', onTouchStart);
      canvasEl.removeEventListener('touchmove', onTouchMove);
      canvasEl.removeEventListener('touchend', onTouchEnd);
      canvasEl.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [settings.enablePinchToZoom, settings.hideDuringInteraction]);

  // Pointer interaction handler for 60fps manipulation
  useEffect(() => {
    const snap = (val: number) =>
      settings.snapGridSize > 0
        ? Math.round(val / settings.snapGridSize) * settings.snapGridSize
        : Math.round(val);

    const handlePointerMove = (e: PointerEvent) => {
      const active = interactionRef.current;
      if (!active) return;

      const dxClient = e.clientX - active.startClientX;
      const dyClient = e.clientY - active.startClientY;
      const distance = Math.hypot(dxClient, dyClient);

      if (
        (active.type === 'pan' && (active.switchToSelectOnClick || active.switchToPanOnClick)) &&
        !active.moved
      ) {
        if (distance <= 4) {
          return;
        }
        active.moved = true;
      } else if (active.type === 'marquee') {
        if (distance > 6) {
          active.moved = true;
        }
      } else if (distance > 2) {
        active.moved = true;
      }

      if (active.type === 'pan' && active.startViewport) {
        setViewport({
          ...active.startViewport,
          x: Math.round(active.startViewport.x + dxClient),
          y: Math.round(active.startViewport.y + dyClient),
        });
        return;
      }

      if (active.type === 'marquee') {
        const container = canvasRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const curX = (e.clientX - rect.left - viewport.x) / viewport.zoom;
        const curY = (e.clientY - rect.top - viewport.y) / viewport.zoom;
        setMarquee((prev) => (prev ? { ...prev, currentX: curX, currentY: curY } : null));
        return;
      }

      const dx = dxClient / viewport.zoom;
      const dy = dyClient / viewport.zoom;

      if (active.type === 'drag-vignettes' && active.initialVignettes) {
        const initials = active.initialVignettes;
        setDraftState((prev) => ({
          ...prev,
          vignettes: prev.vignettes.map((v) => {
            const init = initials.get(v.id);
            if (!init || v.locked) return v;
            return {
              ...v,
              x: snap(init.x + dx),
              y: snap(init.y + dy),
            };
          }),
        }));
      } else if (
        active.type === 'resize-vignette' &&
        active.targetId &&
        active.initialVignettes
      ) {
        const init = active.initialVignettes.get(active.targetId);
        if (!init) return;
        const nextW = Math.max(160, Math.min(680, snap(init.width + dx)));
        const nextH = Math.max(170, Math.min(760, snap(init.height + dy)));
        setDraftState((prev) => ({
          ...prev,
          vignettes: prev.vignettes.map((v) =>
            v.id === active.targetId ? { ...v, width: nextW, height: nextH } : v
          ),
        }));
      } else if (
        active.type === 'rotate-vignette' &&
        active.targetId &&
        active.centerClientX !== undefined &&
        active.centerClientY !== undefined &&
        active.initialVignettes
      ) {
        if (!settings.allowCardRotation) return;
        const init = active.initialVignettes.get(active.targetId);
        if (!init) return;
        const currentAngle =
          (Math.atan2(
            e.clientY - active.centerClientY,
            e.clientX - active.centerClientX
          ) *
            180) /
          Math.PI;
        const deltaAngle = currentAngle - (active.startAngleDeg || 0);
        let nextRot = Math.round(init.rotation + deltaAngle);
        if (Math.abs(nextRot) <= 3) nextRot = 0;
        setDraftState((prev) => ({
          ...prev,
          vignettes: prev.vignettes.map((v) =>
            v.id === active.targetId ? { ...v, rotation: nextRot } : v
          ),
        }));
      } else if (active.type === 'drag-zone' && active.targetId && active.initialZone) {
        const init = active.initialZone;
        setDraftState((prev) => ({
          ...prev,
          zones: prev.zones.map((z) =>
            z.id === active.targetId
              ? { ...z, x: snap(init.x + dx), y: snap(init.y + dy) }
              : z
          ),
        }));
      } else if (active.type === 'resize-zone' && active.targetId && active.initialZone) {
        const init = active.initialZone;
        setDraftState((prev) => ({
          ...prev,
          zones: prev.zones.map((z) =>
            z.id === active.targetId
              ? {
                  ...z,
                  width: Math.max(220, snap(init.width + dx)),
                  height: Math.max(180, snap(init.height + dy)),
                }
              : z
          ),
        }));
      } else if (active.type === 'drag-sticky' && active.targetId && active.initialSticky) {
        const init = active.initialSticky;
        setDraftState((prev) => ({
          ...prev,
          stickies: prev.stickies.map((s) =>
            s.id === active.targetId
              ? { ...s, x: snap(init.x + dx), y: snap(init.y + dy) }
              : s
          ),
        }));
      } else if (active.type === 'resize-sticky' && active.targetId && active.initialSticky) {
        const init = active.initialSticky;
        setDraftState((prev) => ({
          ...prev,
          stickies: prev.stickies.map((s) =>
            s.id === active.targetId
              ? {
                  ...s,
                  width: Math.max(160, snap(init.width + dx)),
                  height: Math.max(120, snap(init.height + dy)),
                }
              : s
          ),
        }));
      }
    };

    const handlePointerUp = () => {
      const active = interactionRef.current;
      if (!active) return;
      interactionRef.current = null;
      setIsTransforming(false);

      if (active.type === 'marquee') {
        if (!active.moved) {
          setMarquee(null);
          if (active.switchToPanOnClick) {
            setToolMode('pan');
          }
          return;
        }
        setMarquee((currentRect) => {
          if (currentRect) {
            const left = Math.min(currentRect.startX, currentRect.currentX);
            const right = Math.max(currentRect.startX, currentRect.currentX);
            const top = Math.min(currentRect.startY, currentRect.currentY);
            const bottom = Math.max(currentRect.startY, currentRect.currentY);

            if (right - left > 6 && bottom - top > 6) {
              const hits = draftStateRef.current.vignettes
                .filter(
                  (v) =>
                    v.x + v.width >= left &&
                    v.x <= right &&
                    v.y + v.height >= top &&
                    v.y <= bottom
                )
                .map((v) => v.id);
              setSelectedVignetteIds(hits);
            }
          }
          return null;
        });
        return;
      }

      if (!active.moved) {
        if (active.type === 'pan' && active.switchToSelectOnClick) {
          setToolMode('select');
        } else if (active.type === 'pan' && active.switchToPanOnClick) {
          setSelectedVignetteIds([]);
          setSelectedZoneId(null);
          setSelectedStickyId(null);
          setSelectedLinkIds([]);
          setToolMode('pan');
        }
        return;
      }

      const latest = draftStateRef.current;

      if (active.type === 'drag-vignettes' && active.initialVignettes) {
        const count = active.initialVignettes.size;
        const singleId = count === 1 ? Array.from(active.initialVignettes.keys())[0] : null;
        const singleItem = singleId
          ? latest.vignettes.find((v) => v.id === singleId)
          : null;
        commitBoardChange(
          latest,
          count === 1 && singleItem
            ? `Déplacement — ${singleItem.name}`
            : `Déplacement de ${count} vignettes`,
          'move'
        );
      } else if (active.type === 'resize-vignette' && active.targetId) {
        const item = latest.vignettes.find((v) => v.id === active.targetId);
        commitBoardChange(
          latest,
          item ? `Redimensionnement — ${item.name}` : 'Redimensionnement vignette',
          'transform'
        );
      } else if (active.type === 'rotate-vignette' && active.targetId) {
        const item = latest.vignettes.find((v) => v.id === active.targetId);
        commitBoardChange(
          latest,
          item
            ? `Rotation (${item.rotation}°) — ${item.name}`
            : 'Rotation vignette',
          'transform'
        );
      } else if (active.type === 'drag-zone' && active.targetId) {
        const z = latest.zones.find((item) => item.id === active.targetId);
        commitBoardChange(
          latest,
          z ? `Déplacement zone — ${z.title}` : 'Déplacement de zone',
          'move'
        );
      } else if (active.type === 'resize-zone' && active.targetId) {
        const z = latest.zones.find((item) => item.id === active.targetId);
        commitBoardChange(
          latest,
          z ? `Redimensionnement zone — ${z.title}` : 'Redimensionnement de zone',
          'transform'
        );
      } else if (active.type === 'drag-sticky') {
        commitBoardChange(latest, 'Déplacement d’une note', 'move');
      } else if (active.type === 'resize-sticky') {
        commitBoardChange(latest, 'Redimensionnement d’une note', 'transform');
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [viewport.zoom, viewport.x, viewport.y, settings.snapGridSize, settings.allowCardRotation, commitBoardChange]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsArrangeMenuOpen(false);
    setIsAccountMenuOpen(false);

    if (toolMode === 'link') {
      setLinkingSourceId(null);
      setLinkingPointerPos(null);
      return;
    }

    const isMiddleMouse = e.button === 1;
    const isTouch = e.pointerType === 'touch';
    const shouldPan =
      toolMode === 'pan' ||
      spacePressed ||
      isMiddleMouse ||
      (isTouch && settings.oneFingerPanOnEmpty);

    if (shouldPan) {
      if (settings.hideDuringInteraction) {
        setAreBordersHidden(true);
      }
      interactionRef.current = {
        type: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startViewport: { ...viewport },
        moved: false,
        switchToPanOnClick: toolMode === 'select' && !spacePressed && !isMiddleMouse,
      };
      setIsTransforming(true);
      return;
    }

    setSelectedVignetteIds([]);
    setSelectedZoneId(null);
    setSelectedStickyId(null);
    setSelectedLinkIds([]);

    if (isTimeTraveling) {
      interactionRef.current = {
        type: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startViewport: { ...viewport },
        moved: false,
        switchToPanOnClick: toolMode === 'select' && !spacePressed && !isMiddleMouse,
      };
      setIsTransforming(true);
      return;
    }

    const container = canvasRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const startX = (e.clientX - rect.left - viewport.x) / viewport.zoom;
    const startY = (e.clientY - rect.top - viewport.y) / viewport.zoom;

    setMarquee({ startX, startY, currentX: startX, currentY: startY });
    interactionRef.current = {
      type: 'marquee',
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
      switchToPanOnClick: toolMode === 'select' && !spacePressed && !isMiddleMouse,
    };
  };

  const handleSelectVignette = (id: string, additive: boolean) => {
    if (toolMode === 'link') {
      if (!linkingSourceId) {
        setLinkingSourceId(id);
      } else if (linkingSourceId === id) {
        setLinkingSourceId(null);
        setLinkingPointerPos(null);
      } else {
        handleAddLink(linkingSourceId, id, 'subordinate');
        setLinkingSourceId(null);
        setLinkingPointerPos(null);
      }
      return;
    }
    if (toolMode === 'pan' && !spacePressed) {
      queueMicrotask(() => {
        if (!interactionRef.current) {
          setToolMode('select');
        }
      });
    }
    setSelectedZoneId(null);
    setSelectedStickyId(null);
    setSelectedVignetteIds((prev) => {
      if (additive) {
        return prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      }
      return prev.includes(id) ? prev : [id];
    });
  };

  const handleStartDragVignette = (id: string, e: React.PointerEvent) => {
    if (isTimeTraveling) return;
    if (toolMode === 'link') {
      if (!linkingSourceId) {
        setLinkingSourceId(id);
      } else if (linkingSourceId === id) {
        setLinkingSourceId(null);
        setLinkingPointerPos(null);
      } else {
        handleAddLink(linkingSourceId, id, 'subordinate');
        setLinkingSourceId(null);
        setLinkingPointerPos(null);
      }
      return;
    }
    if (toolMode === 'pan' || spacePressed) {
      interactionRef.current = {
        type: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startViewport: { ...viewportRef.current },
        moved: false,
        switchToSelectOnClick: toolMode === 'pan' && !spacePressed,
      };
      setIsTransforming(true);
      return;
    }
    if (settings.hideDuringInteraction) {
      setAreBordersHidden(true);
    }

    const currentSelection = selectedVignetteIds.includes(id)
      ? selectedVignetteIds
      : [id];

    const maxZ = draftState.vignettes.reduce((m, v) => Math.max(m, v.zIndex), 0);
    const initialMap = new Map<
      string,
      { x: number; y: number; width: number; height: number; rotation: number }
    >();

    const updatedVignettes = draftState.vignettes.map((v) => {
      if (currentSelection.includes(v.id)) {
        initialMap.set(v.id, {
          x: v.x,
          y: v.y,
          width: v.width,
          height: v.height,
          rotation: v.rotation,
        });
        return { ...v, zIndex: maxZ + 1 };
      }
      return v;
    });

    setDraftState((prev) => ({ ...prev, vignettes: updatedVignettes }));
    setIsTransforming(true);
    interactionRef.current = {
      type: 'drag-vignettes',
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialVignettes: initialMap,
      moved: false,
    };
  };

  const handleStartResizeVignette = (id: string, e: React.PointerEvent) => {
    if (isTimeTraveling) return;
    if (settings.hideDuringInteraction) {
      setAreBordersHidden(true);
    }
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target || target.locked) return;
    const initialMap = new Map([
      [
        id,
        {
          x: target.x,
          y: target.y,
          width: target.width,
          height: target.height,
          rotation: target.rotation,
        },
      ],
    ]);
    setIsTransforming(true);
    interactionRef.current = {
      type: 'resize-vignette',
      targetId: id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialVignettes: initialMap,
      moved: false,
    };
  };

  const handleStartRotateVignette = (id: string, e: React.PointerEvent) => {
    if (isTimeTraveling || !settings.allowCardRotation) return;
    if (settings.hideDuringInteraction) {
      setAreBordersHidden(true);
    }
    const target = draftState.vignettes.find((v) => v.id === id);
    const container = canvasRef.current;
    if (!target || target.locked || !container) return;

    const rect = container.getBoundingClientRect();
    const centerClientX =
      rect.left + viewport.x + (target.x + target.width / 2) * viewport.zoom;
    const centerClientY =
      rect.top + viewport.y + (target.y + target.height / 2) * viewport.zoom;

    const startAngleDeg =
      (Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX) * 180) /
      Math.PI;

    const initialMap = new Map([
      [
        id,
        {
          x: target.x,
          y: target.y,
          width: target.width,
          height: target.height,
          rotation: target.rotation,
        },
      ],
    ]);
    setIsTransforming(true);
    interactionRef.current = {
      type: 'rotate-vignette',
      targetId: id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      centerClientX,
      centerClientY,
      startAngleDeg,
      initialVignettes: initialMap,
      moved: false,
    };
  };

  const handleUpdateVignetteNote = (id: string, note: string) => {
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target) return;
    const next: BoardSnapshotState = {
      ...draftState,
      vignettes: draftState.vignettes.map((v) => (v.id === id ? { ...v, note } : v)),
    };
    commitBoardChange(next, `Note modifiée — ${target.name}`, 'annotate', note || 'Note effacée');
  };

  const handleUpdateVignetteAccent = (id: string, accent: CardAccent) => {
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target || target.accent === accent) return;
    const next: BoardSnapshotState = {
      ...draftState,
      vignettes: draftState.vignettes.map((v) => (v.id === id ? { ...v, accent } : v)),
    };
    commitBoardChange(next, `Couleur — ${target.name}`, 'annotate');
  };

  const handleToggleVignetteLock = (id: string) => {
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target) return;
    const nextLocked = !target.locked;
    const next: BoardSnapshotState = {
      ...draftState,
      vignettes: draftState.vignettes.map((v) =>
        v.id === id ? { ...v, locked: nextLocked } : v
      ),
    };
    commitBoardChange(
      next,
      `${nextLocked ? 'Verrouillage' : 'Déverrouillage'} — ${target.name}`,
      'annotate'
    );
  };

  const handleResetVignetteRotation = (id: string) => {
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target) return;
    const next: BoardSnapshotState = {
      ...draftState,
      vignettes: draftState.vignettes.map((v) =>
        v.id === id ? { ...v, rotation: 0 } : v
      ),
    };
    commitBoardChange(next, `Redressement (0°) — ${target.name}`, 'transform');
  };

  const handleBringVignetteToFront = (id: string) => {
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target) return;
    const maxZ = draftState.vignettes.reduce((m, v) => Math.max(m, v.zIndex), 0);
    const next: BoardSnapshotState = {
      ...draftState,
      vignettes: draftState.vignettes.map((v) =>
        v.id === id ? { ...v, zIndex: maxZ + 1 } : v
      ),
    };
    commitBoardChange(next, `Premier plan — ${target.name}`, 'layout');
  };

  const handleSendVignetteToBack = (id: string) => {
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target) return;
    const minZ = draftState.vignettes.reduce((m, v) => Math.min(m, v.zIndex), 1);
    const next: BoardSnapshotState = {
      ...draftState,
      vignettes: draftState.vignettes.map((v) =>
        v.id === id ? { ...v, zIndex: Math.max(1, minZ - 1) } : v
      ),
    };
    commitBoardChange(next, `Arrière-plan — ${target.name}`, 'layout');
  };

  const handleRemoveVignette = (id: string) => {
    if (isTimeTraveling) return;
    const target = draftState.vignettes.find((v) => v.id === id);
    if (!target) return;
    const nextDismissed = Array.from(
      new Set([...(draftState.dismissedFileIds || []), id])
    );
    const next: BoardSnapshotState = {
      ...draftState,
      vignettes: draftState.vignettes.filter((v) => v.id !== id),
      links: (draftState.links || []).filter((l) => l.fromId !== id && l.toId !== id),
      dismissedFileIds: nextDismissed,
    };
    setSelectedVignetteIds((prev) => prev.filter((item) => item !== id));
    if (previewItem?.id === id) {
      setPreviewItem(null);
    }
    commitBoardChange(
      next,
      `Fiche retirée — ${target.name}`,
      'element',
      'Retirée du tableau (le fichier Google Drive est conservé)'
    );
  };

  const getCanvasCenterWorld = () => {
    const container = canvasRef.current;
    if (!container) return { x: 240, y: 180 };
    const rect = container.getBoundingClientRect();
    return {
      x: Math.round((rect.width / 2 - viewport.x) / viewport.zoom),
      y: Math.round((rect.height / 2 - viewport.y) / viewport.zoom),
    };
  };

  const handleAddZone = () => {
    if (isTimeTraveling) return;
    const center = getCanvasCenterWorld();
    const newZone: BoardZone = {
      id: generateId('zone'),
      title: `Zone ${draftState.zones.length + 1}`,
      x: center.x - 240,
      y: center.y - 170,
      width: 480,
      height: 340,
      accent: 'cobalt',
      zIndex: draftState.zones.length + 1,
    };
    const next: BoardSnapshotState = {
      ...draftState,
      zones: [...draftState.zones, newZone],
    };
    setSelectedZoneId(newZone.id);
    setSelectedVignetteIds([]);
    setSelectedStickyId(null);
    commitBoardChange(next, `Nouvelle zone — ${newZone.title}`, 'element');
  };

  const handleAddSticky = () => {
    if (isTimeTraveling) return;
    const center = getCanvasCenterWorld();
    const newSticky: BoardSticky = {
      id: generateId('note'),
      text: '',
      x: center.x - 110,
      y: center.y - 80,
      width: 220,
      height: 165,
      rotation: 0,
      accent: 'amber',
      zIndex: draftState.stickies.length + 1,
    };
    const next: BoardSnapshotState = {
      ...draftState,
      stickies: [...draftState.stickies, newSticky],
    };
    setSelectedStickyId(newSticky.id);
    setSelectedVignetteIds([]);
    setSelectedZoneId(null);
    commitBoardChange(next, 'Nouvelle note adhésive', 'element');
  };

  // Subdirectory Explorer handlers
  const handleAddVignetteFromDrive = useCallback(
    (file: DriveFileItem, customPos?: { x: number; y: number }, layerId?: string) => {
      const existing = draftState.vignettes.find((v) => v.id === file.id);
      if (existing) {
        setSelectedVignetteIds([existing.id]);
        focusItemOnCanvas(existing.id);
        return;
      }

      const center = customPos || getCanvasCenterWorld();
      const maxZ = draftState.vignettes.reduce((acc, v) => Math.max(acc, v.zIndex), 0);
      const owner = file.owners?.[0];

      const newVignette: VignetteItem = {
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        thumbnailLink: file.thumbnailLink,
        webViewLink: file.webViewLink,
        modifiedTime: file.modifiedTime,
        size: file.size,
        ownerEmail: owner?.emailAddress,
        ownerName: owner?.displayName,
        x: center.x - 124,
        y: center.y - 132,
        width: 248,
        height: 264,
        rotation: 0,
        zIndex: maxZ + 1,
        note: '',
        accent: (file.mimeType === 'application/vnd.google-apps.folder' ? 'amber' : 'neutral') as CardAccent,
        locked: false,
        layerId: layerId || DEFAULT_LAYER.id,
        missingInDrive: false,
        addedAt: Date.now(),
      };

      const next: BoardSnapshotState = {
        ...draftState,
        vignettes: [...draftState.vignettes, newVignette],
        dismissedFileIds: (draftState.dismissedFileIds || []).filter(
          (id) => id !== file.id
        ),
      };
      setSelectedVignetteIds([newVignette.id]);
      commitBoardChange(next, `Vignette ajoutée — ${file.name}`, 'element');
    },
    [draftState, commitBoardChange, focusItemOnCanvas]
  );

  const handleAddMultipleVignettes = useCallback(
    (files: DriveFileItem[], layerId?: string) => {
      if (files.length === 0) return;
      const existingSet = new Set(draftState.vignettes.map((v) => v.id));
      const notOnBoard = files.filter((f) => !existingSet.has(f.id));
      if (notOnBoard.length === 0) return;

      const center = getCanvasCenterWorld();
      let maxZ = draftState.vignettes.reduce((acc, v) => Math.max(acc, v.zIndex), 0);
      const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(notOnBoard.length))));

      const addedVignettes: VignetteItem[] = notOnBoard.map((file, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const owner = file.owners?.[0];
        maxZ++;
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
          x: center.x - 200 + col * 270,
          y: center.y - 140 + row * 290,
          width: 248,
          height: 264,
          rotation: 0,
          zIndex: maxZ,
          note: '',
          accent: (file.mimeType === 'application/vnd.google-apps.folder' ? 'amber' : 'neutral') as CardAccent,
          locked: false,
          layerId: layerId || DEFAULT_LAYER.id,
          missingInDrive: false,
          addedAt: Date.now(),
        };
      });

      const addedIdSet = new Set(addedVignettes.map((v) => v.id));
      const next: BoardSnapshotState = {
        ...draftState,
        vignettes: [...draftState.vignettes, ...addedVignettes],
        dismissedFileIds: (draftState.dismissedFileIds || []).filter(
          (id) => !addedIdSet.has(id)
        ),
      };
      setSelectedVignetteIds(addedVignettes.map((v) => v.id));
      commitBoardChange(
        next,
        `${addedVignettes.length} fiches importées depuis sous-répertoire`,
        'element'
      );
    },
    [draftState, commitBoardChange]
  );

  const handleCreateZoneForFolder = useCallback(
    (folderName: string, files: DriveFileItem[], layerId?: string) => {
      const center = getCanvasCenterWorld();
      const existingSet = new Set(draftState.vignettes.map((v) => v.id));
      const notOnBoard = files.filter((f) => !existingSet.has(f.id));
      const allTargetFiles = files;

      const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(Math.max(1, allTargetFiles.length)))));
      const rows = Math.ceil(Math.max(1, allTargetFiles.length) / cols);

      const zoneWidth = Math.max(560, cols * 270 + 60);
      const zoneHeight = Math.max(380, rows * 290 + 90);

      const zoneX = center.x - Math.round(zoneWidth / 2);
      const zoneY = center.y - Math.round(zoneHeight / 2);

      const newZone: BoardZone = {
        id: generateId('zone'),
        title: `📁 ${folderName}`,
        x: zoneX,
        y: zoneY,
        width: zoneWidth,
        height: zoneHeight,
        accent: 'emerald',
        zIndex: draftState.zones.length + 1,
        layerId: layerId || DEFAULT_LAYER.id,
      };

      let maxZ = draftState.vignettes.reduce((acc, v) => Math.max(acc, v.zIndex), 0);

      const newlyAdded: VignetteItem[] = notOnBoard.map((file, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const owner = file.owners?.[0];
        maxZ++;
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
          x: zoneX + 30 + col * 270,
          y: zoneY + 60 + row * 290,
          width: 248,
          height: 264,
          rotation: 0,
          zIndex: maxZ,
          note: `Dossier : ${folderName}`,
          accent: 'emerald',
          locked: false,
          layerId: layerId || DEFAULT_LAYER.id,
          missingInDrive: false,
          addedAt: Date.now(),
        };
      });

      const newlyAddedSet = new Set(newlyAdded.map((v) => v.id));
      const next: BoardSnapshotState = {
        ...draftState,
        zones: [...draftState.zones, newZone],
        vignettes: [...draftState.vignettes, ...newlyAdded],
        dismissedFileIds: (draftState.dismissedFileIds || []).filter(
          (id) => !newlyAddedSet.has(id)
        ),
      };
      setSelectedZoneId(newZone.id);
      setSelectedVignetteIds(newlyAdded.map((v) => v.id));
      commitBoardChange(
        next,
        `Zone « ${folderName} » créée (${allTargetFiles.length} documents)`,
        'element'
      );
    },
    [draftState, commitBoardChange]
  );

  const handleCreateMindMapBranchForFolder = useCallback(
    (folderName: string, folderId: string, files: DriveFileItem[]) => {
      const center = getCanvasCenterWorld();
      let nextVignettes = [...draftState.vignettes];
      let maxZ = nextVignettes.reduce((acc, v) => Math.max(acc, v.zIndex), 0);

      let folderCard = nextVignettes.find((v) => v.id === folderId);
      if (!folderCard) {
        maxZ++;
        folderCard = {
          id: folderId,
          name: `📁 ${folderName}`,
          mimeType: 'application/vnd.google-apps.folder',
          x: center.x - 124,
          y: center.y - 220,
          width: 248,
          height: 264,
          rotation: 0,
          zIndex: maxZ,
          note: `Répertoire source : ${folderName}`,
          accent: 'amber' as CardAccent,
          locked: false,
          layerId: DEFAULT_LAYER.id,
          missingInDrive: false,
          addedAt: Date.now(),
        };
        nextVignettes.push(folderCard);
      }

      const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(Math.max(1, files.length)))));
      const newLinks: BoardLink[] = [];

      files.forEach((file, idx) => {
        let childCard = nextVignettes.find((v) => v.id === file.id);
        if (!childCard) {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const owner = file.owners?.[0];
          maxZ++;
          childCard = {
            id: file.id,
            name: file.name,
            mimeType: file.mimeType,
            thumbnailLink: file.thumbnailLink,
            webViewLink: file.webViewLink,
            modifiedTime: file.modifiedTime,
            size: file.size,
            ownerEmail: owner?.emailAddress,
            ownerName: owner?.displayName,
            x: center.x - 240 + col * 270,
            y: center.y + 100 + row * 290,
            width: 248,
            height: 264,
            rotation: 0,
            zIndex: maxZ,
            note: `Sous-élément de ${folderName}`,
            accent: 'cobalt' as CardAccent,
            locked: false,
            layerId: DEFAULT_LAYER.id,
            missingInDrive: false,
            addedAt: Date.now(),
          };
          nextVignettes.push(childCard);
        }

        const linkExists = (draftState.links || []).some(
          (l) => l.fromId === folderCard!.id && l.toId === childCard!.id
        );
        if (!linkExists) {
          newLinks.push({
            id: generateId('lnk'),
            fromId: folderCard.id,
            toId: childCard.id,
            type: 'subordinate',
            label: 'Contenu',
            color: '#2563EB',
            createdAt: Date.now(),
          });
        }
      });

      const activeBoardIdSet = new Set(nextVignettes.map((v) => v.id));
      const next: BoardSnapshotState = {
        ...draftState,
        vignettes: nextVignettes,
        links: [...(draftState.links || []), ...newLinks],
        dismissedFileIds: (draftState.dismissedFileIds || []).filter(
          (id) => !activeBoardIdSet.has(id)
        ),
      };
      commitBoardChange(
        next,
        `Arborescence créée — ${folderName} (${files.length} liens)`,
        'link'
      );
      setIsMindMapModalOpen(true);
    },
    [draftState, commitBoardChange]
  );

  const handleCreateStoryboardForFolder = useCallback(
    (folderName: string, files: DriveFileItem[]) => {
      let nextVignettes = [...draftState.vignettes];
      const existingIds = new Set(nextVignettes.map((v) => v.id));
      const notOnBoard = files.filter((f) => !existingIds.has(f.id));
      const center = getCanvasCenterWorld();
      let maxZ = nextVignettes.reduce((acc, v) => Math.max(acc, v.zIndex), 0);

      const added: VignetteItem[] = notOnBoard.map((file, idx) => {
        maxZ++;
        return {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          thumbnailLink: file.thumbnailLink,
          webViewLink: file.webViewLink,
          modifiedTime: file.modifiedTime,
          size: file.size,
          ownerEmail: file.owners?.[0]?.emailAddress,
          ownerName: file.owners?.[0]?.displayName,
          x: center.x - 200 + (idx % 3) * 270,
          y: center.y - 120 + Math.floor(idx / 3) * 290,
          width: 248,
          height: 264,
          rotation: 0,
          zIndex: maxZ,
          note: `Scénario : ${folderName}`,
          accent: 'neutral' as CardAccent,
          locked: false,
          layerId: DEFAULT_LAYER.id,
          missingInDrive: false,
          addedAt: Date.now(),
        };
      });

      nextVignettes = [...nextVignettes, ...added];
      const targetIds = files.map((f) => f.id);

      const newStoryboard: Storyboard = {
        id: generateId('stb'),
        title: `Scénario : ${folderName}`,
        description: `Exploration des documents du sous-dossier ${folderName}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        scenes: [
          {
            id: generateId('scn'),
            title: `Vue d'ensemble : ${folderName}`,
            description: `${files.length} document(s) de ${folderName}`,
            itemIds: targetIds,
            linkIds: [],
            viewport: { ...viewportRef.current },
            durationSec: 6,
            order: 0,
          },
        ],
      };

      const activeBoardIdSet = new Set(nextVignettes.map((v) => v.id));
      const next: BoardSnapshotState = {
        ...draftState,
        vignettes: nextVignettes,
        storyboards: [...(draftState.storyboards || []), newStoryboard],
        activeStoryboardId: newStoryboard.id,
        dismissedFileIds: (draftState.dismissedFileIds || []).filter(
          (id) => !activeBoardIdSet.has(id)
        ),
      };
      commitBoardChange(next, `Scénario créé pour ${folderName}`, 'storyboard');
      setIsStoryboardModalOpen(true);
    },
    [draftState, commitBoardChange]
  );

  const handleAutoArrange = (mode: 'grid' | 'date' | 'type') => {
    setIsArrangeMenuOpen(false);
    if (isTimeTraveling || draftState.vignettes.length === 0) return;
    const arranged = arrangeVignettesGrid(draftState.vignettes, mode);
    const next: BoardSnapshotState = sanitizeAndOrganizeElements({
      ...draftState,
      vignettes: arranged,
    });
    const labelMap = {
      grid: 'Alignement sur la grille magnétique',
      date: 'Tri chronologique des vignettes',
      type: 'Regroupement par type de document',
    };
    commitBoardChange(next, labelMap[mode], 'layout');
    window.setTimeout(() => centerBoardAt100(next), 60);
  };

  const handleSelectHistoryIndex = (index: number) => {
    if (!record) return;
    const clamped = Math.min(Math.max(0, index), record.history.length - 1);
    setViewingIndex(clamped);
    setSelectedVignetteIds([]);
    setSelectedZoneId(null);
    setSelectedStickyId(null);
  };

  const handleRestoreHistoryIndex = (index: number) => {
    if (!record) return;
    const targetEntry = record.history[index];
    if (!targetEntry) return;
    setIsReplaying(false);
    const restoredState = cloneSnapshotState(targetEntry.state);
    commitBoardChange(
      restoredState,
      `Restauration de l'état #${index + 1}`,
      'restore',
      targetEntry.milestoneName || targetEntry.actionLabel
    );
  };

  const handleReturnToPresent = () => {
    if (!record) return;
    setIsReplaying(false);
    setViewingIndex(record.headIndex);
  };

  const handleToggleReplay = () => {
    if (!record || record.history.length < 2) return;
    if (isReplaying) {
      setIsReplaying(false);
      return;
    }
    if (viewingIndex >= record.history.length - 1) {
      setViewingIndex(0);
    }
    setIsReplaying(true);
  };

  const handleSetMilestoneName = (entryId: string, name: string) => {
    setRecord((prev) => {
      if (!prev) return prev;
      const nextHistory = prev.history.map((entry) =>
        entry.id === entryId ? { ...entry, milestoneName: name || undefined } : entry
      );
      const updated = { ...prev, history: nextHistory };
      persistBoardRecord(updated);
      return updated;
    });
  };

  const handleImportHistoryJson = async (file: File) => {
    setScanError(null);
    setScanNotice(null);
    setIsReplaying(false);

    try {
      const text = await file.text();
      const parsed = parseImportedBoardJson(text);

      if (!parsed.ok) {
        setScanError(parsed.error);
        return;
      }

      // If user imported a Storyboard bundle JSON into the History importer, import it cleanly
      if (parsed.kind === 'storyboard-bundle') {
        const added = handleImportStoryboardsAndLayers(
          parsed.bundle.storyboards,
          parsed.bundle.layers,
          `Import JSON de ${parsed.bundle.storyboards.length} storyboard${
            parsed.bundle.storyboards.length > 1 ? 's' : ''
          }`
        );
        setScanNotice(
          `Storyboards importés (+${added.length}${
            parsed.bundle.layers?.length ? ` · ${parsed.bundle.layers.length} calques` : ''
          })`
        );
        return;
      }

      const folderId = activeFolder?.id || TARGET_FOLDER_ID;
      const folderName = activeFolder?.name || TARGET_FOLDER_NAME;
      const ownerEmail =
        activeFolder?.owners?.[0]?.emailAddress || TARGET_ACCOUNT_EMAIL;

      const baseRecord: BoardStorageRecord =
        record ||
        loadBoardRecord(
          buildSourceStorageKey('exclusive-folder', folderId),
          'exclusive-folder',
          folderId,
          folderName,
          ownerEmail
        );

      let finalHeadState = cloneSnapshotState(parsed.headState);
      let coversVerifiedCount = 0;
      let coversUpdatedCount = 0;

      // Immediately verify and refresh cover images against live Google Drive documents
      const token = getAccessToken() || accessToken;
      if (token && finalHeadState.vignettes.length > 0) {
        setIsScanning(true);
        try {
          const verifiedMap = await verifyDriveFilesCoverMetadata(
            token,
            [],
            finalHeadState.vignettes
          );
          const synced = syncDriveFilesMetadataIntoState(
            finalHeadState,
            Array.from(verifiedMap.values())
          );
          finalHeadState = synced.nextState;
          coversVerifiedCount = synced.verifiedCount;
          coversUpdatedCount = synced.coversUpdatedCount;
        } catch (err: unknown) {
          if (err instanceof DriveAuthExpiredError) {
            clearCachedToken();
            setAccessToken(null);
            setAuthError(err.message);
          }
        } finally {
          setIsScanning(false);
        }
      }

      const importedEntries = parsed.entries.map((entry, idx) =>
        idx === parsed.entries.length - 1
          ? {
              ...entry,
              vignetteCount: finalHeadState.vignettes.length,
              state: cloneSnapshotState(finalHeadState),
            }
          : entry
      );

      const mergedRecord = pruneBoardRecord({
        ...baseRecord,
        lastScanAt: coversVerifiedCount > 0 ? Date.now() : baseRecord.lastScanAt,
        history: [...baseRecord.history, ...importedEntries],
        headIndex: baseRecord.history.length + importedEntries.length - 1,
      });

      persistBoardRecord(mergedRecord);
      setRecord(mergedRecord);
      setDraftState(finalHeadState);
      setViewingIndex(mergedRecord.headIndex);
      setCoverVerifyNonce((n) => n + 1);
      setLastSavedAt(Date.now());
      setSelectedVignetteIds([]);
      setSelectedZoneId(null);
      setSelectedStickyId(null);

      if (parsed.settings) {
        const mergedSettings: BoardSettings = {
          ...parsed.settings,
          autoSaveToDrive: Boolean(
            settingsRef.current.autoSaveToDrive && settingsRef.current.driveAutoSaveConfirmed
          ),
          driveAutoSaveConfirmed: Boolean(settingsRef.current.driveAutoSaveConfirmed),
        };
        handleUpdateSettings(mergedSettings);
      }

      if (token && finalHeadState.vignettes.length > 0) {
        void refreshDocCoversForVignettes(token, finalHeadState.vignettes, false);
      }

      const coverMsg =
        coversVerifiedCount > 0
          ? ` · ${coversVerifiedCount} couverture${
              coversVerifiedCount > 1 ? 's' : ''
            } vérifiée${coversVerifiedCount > 1 ? 's' : ''}${
              coversUpdatedCount > 0 ? ` (${coversUpdatedCount} actualisée${coversUpdatedCount > 1 ? 's' : ''})` : ''
            }`
          : '';

      setScanNotice(
        `JSON importé (+${importedEntries.length} état${
          importedEntries.length > 1 ? 's' : ''
        }, ${finalHeadState.vignettes.length} fiche${
          finalHeadState.vignettes.length > 1 ? 's' : ''
        })${coverMsg}`
      );
    } catch {
      setScanError("Impossible de lire ce fichier d'historique JSON.");
    }
  };

  const matchingVignettes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return displayedState.vignettes.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.note.toLowerCase().includes(q)
    );
  }, [searchQuery, displayedState.vignettes]);

  const focusVignetteOnCanvas = (item: VignetteItem) => {
    const container = canvasRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const targetZoom = Math.max(0.85, viewport.zoom);
    setViewport({
      zoom: targetZoom,
      x: Math.round(rect.width / 2 - (item.x + item.width / 2) * targetZoom),
      y: Math.round(rect.height / 2 - (item.y + item.height / 2) * targetZoom),
    });
    setSelectedVignetteIds([item.id]);
    setIsSearchOpen(false);
    setSearchQuery('');
  };

function isDarkHex(hex: string): boolean {
  if (!hex || !hex.startsWith('#')) return false;
  const c = hex.substring(1);
  const rgb = parseInt(c.length === 3 ? c.split('').map((x) => x + x).join('') : c, 16);
  if (isNaN(rgb)) return false;
  const r = (rgb >> 16) & 0xff;
  const g = (rgb >> 8) & 0xff;
  const b = (rgb >> 0) & 0xff;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luma < 128;
}

  const canvasBgStyle = useMemo(() => {
    const custom = settings.customBackground || DEFAULT_BACKGROUND;
    const bgColor = custom.color || '#FAF8F2';
    const pattern = custom.pattern || 'dots';

    if (pattern === 'blank') {
      return {
        backgroundColor: bgColor,
        backgroundImage: 'none',
      };
    }

    const isDark = isDarkHex(bgColor);
    const upperBg = bgColor.toUpperCase();
    const isIvoryOrWarm =
      upperBg === '#FAF8F2' ||
      upperBg === '#F7F3E9' ||
      upperBg === '#FDF5EC' ||
      upperBg === '#FFFDF9' ||
      upperBg === '#F5F2EB';

    if (pattern === 'grid') {
      const line = isDark
        ? 'rgba(255, 255, 255, 0.09)'
        : isIvoryOrWarm
        ? 'rgba(180, 160, 130, 0.35)'
        : 'rgba(0, 0, 0, 0.07)';
      return {
        backgroundColor: bgColor,
        backgroundImage: `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
        backgroundSize: `${Math.max(16, 28 * viewport.zoom)}px ${Math.max(
          16,
          28 * viewport.zoom
        )}px`,
        backgroundPosition: `${viewport.x}px ${viewport.y}px`,
      };
    }

    if (pattern === 'cross') {
      const line = isDark
        ? 'rgba(255, 255, 255, 0.14)'
        : isIvoryOrWarm
        ? 'rgba(180, 160, 130, 0.45)'
        : 'rgba(0, 0, 0, 0.11)';
      return {
        backgroundColor: bgColor,
        backgroundImage: `radial-gradient(circle, ${line} 1.4px, transparent 1.4px)`,
        backgroundSize: `${Math.max(18, 32 * viewport.zoom)}px ${Math.max(
          18,
          32 * viewport.zoom
        )}px`,
        backgroundPosition: `${viewport.x}px ${viewport.y}px`,
      };
    }

    // Default 'dots': warm nuanced dots matching the Ivory theme (harmonious taupe/sand nuance)
    const dotColor = isDark
      ? 'rgba(255, 255, 255, 0.16)'
      : isIvoryOrWarm
      ? 'rgba(175, 155, 125, 0.55)'
      : '#CBD5E1';

    return {
      backgroundColor: bgColor,
      backgroundImage: `radial-gradient(${dotColor} 1.2px, transparent 1.2px)`,
      backgroundSize: `${Math.max(12, 24 * viewport.zoom)}px ${Math.max(
        12,
        24 * viewport.zoom
      )}px`,
      backgroundPosition: `${viewport.x}px ${viewport.y}px`,
    };
  }, [settings.customBackground, viewport.zoom, viewport.x, viewport.y]);

  if (!authInitialized) {
    return (
      <div className="h-screen w-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="text-sm font-medium text-slate-500">
          Initialisation de DriveBoard...
        </div>
      </div>
    );
  }

  if (!accessToken) {
    return (
      <AuthGate
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        errorMessage={authError}
        signedInEmail={user?.email}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
      />
    );
  }

  const effectiveCursor =
    toolMode === 'pan' || spacePressed
      ? isTransforming
        ? 'cursor-grabbing'
        : 'cursor-grab'
      : toolMode === 'link'
      ? 'cursor-crosshair'
      : 'cursor-default';

  const canUndo = Boolean(record && viewingIndex > 0);
  const canRedo = Boolean(
    record && viewingIndex >= 0 && viewingIndex < record.history.length - 1
  );

  const isDifferentAccount =
    user?.email &&
    user.email.trim().toLowerCase() !== TARGET_ACCOUNT_EMAIL.toLowerCase();

  return (
    <div className="h-screen w-screen flex flex-col bg-[#F6F7F9] overflow-hidden select-none relative">
      {/* Top Bar — Clean 3-Zone Architecture with Retractable Behavior */}
      <header
        className={`h-14 px-4 lg:px-6 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-4 z-40 shrink-0 retractable-top ${
          effectiveBordersHidden ? 'is-retracted' : ''
        }`}
      >
        {/* Zone 1: Brand & Exclusive Target Folder Info */}
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            DriveBoard
          </span>

          <div className="h-5 w-px bg-slate-200 hidden sm:block shrink-0" />

          {/* Exclusive Target Folder Badge */}
          <div className="flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-lg text-xs shrink-0 max-w-[340px]">
            <FolderCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="font-semibold text-slate-800 truncate">
              {activeFolder?.name || TARGET_FOLDER_NAME}
            </span>
            <span className="text-slate-400 hidden sm:inline">·</span>
            <span className="font-mono text-[11px] text-slate-500 hidden sm:inline truncate">
              {TARGET_ACCOUNT_EMAIL}
            </span>
            <a
              href={TARGET_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              title="Ouvrir ce dossier dans Google Drive"
              className="p-1 hover:text-blue-700 text-slate-500 transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Zone 2: Quiet Unboxed Sync & Auto-Save Metadata */}
        <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap tabular-nums">
          <span>
            {displayedState.vignettes.length} vignette
            {displayedState.vignettes.length > 1 ? 's' : ''}
          </span>
          {lastSavedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span>Enregistré {formatRelativeTime(lastSavedAt)}</span>
            </>
          )}
          {scanNotice && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-700">{scanNotice}</span>
            </>
          )}
        </div>

        {/* Zone 3: Primary Action, Settings & Account Menu */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Quick Document Search */}
          <div className="relative">
            {isSearchOpen ? (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-blue-400 rounded-lg px-2.5 h-9 w-48 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un doc..."
                  className="w-full bg-transparent text-xs text-slate-900 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(false);
                    setSearchQuery('');
                  }}
                  aria-label="Fermer la recherche"
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                title="Rechercher une vignette sur le tableau"
                aria-label="Rechercher une vignette"
                className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors min-h-[44px] min-w-[44px]"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            {isSearchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute right-0 mt-1.5 w-72 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50 max-h-64 overflow-y-auto">
                {matchingVignettes.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-slate-500">
                    Aucun document correspondant.
                  </div>
                ) : (
                  matchingVignettes.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => focusVignetteOnCanvas(v)}
                      className="w-full px-3 py-2 text-left hover:bg-slate-50 transition-colors"
                    >
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {v.name}
                      </div>
                      {v.note && (
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {v.note}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Fullscreen Quick Button (desktop & tablet) */}
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Quitter le mode plein écran (F)' : 'Passer en mode plein écran (F)'}
            aria-label={isFullscreen ? 'Quitter plein écran' : 'Plein écran'}
            className="hidden sm:flex w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 hover:text-slate-950 items-center justify-center transition-colors min-h-[44px] min-w-[44px]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {/* Arborescence & Carte Mentale Modal Trigger */}
          <button
            type="button"
            onClick={() => setIsMindMapModalOpen(true)}
            title="Arborescence & Carte mentale (liens subordonnés et réciproques)"
            aria-label="Arborescence"
            className="h-9 px-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/60 text-emerald-800 flex items-center gap-1.5 transition-colors text-xs font-semibold min-h-[44px]"
          >
            <FolderGit2 className="w-4 h-4 text-emerald-600" />
            <span className="hidden md:inline">Arborescence</span>
          </button>

          {/* Scénarios & Storyboards Modal Trigger */}
          <button
            type="button"
            onClick={() => setIsStoryboardModalOpen(true)}
            title="Scénarios, Storyboards & Calques de travail"
            aria-label="Storyboards"
            className="h-9 px-2.5 rounded-lg border border-purple-200 bg-purple-50/50 hover:bg-purple-100/60 text-purple-800 flex items-center gap-1.5 transition-colors text-xs font-semibold min-h-[44px]"
          >
            <Clapperboard className="w-4 h-4 text-purple-600" />
            <span className="hidden md:inline">Storyboards</span>
          </button>

          {/* Explorateur de Sous-répertoires Drive Trigger */}
          <button
            type="button"
            onClick={() => setIsSubdirectoryExplorerOpen((o) => !o)}
            title="Explorer et utiliser les sous-répertoires Drive"
            aria-label="Sous-dossiers"
            className={`h-9 px-2.5 rounded-lg border transition-colors flex items-center gap-1.5 text-xs font-semibold min-h-[44px] ${
              isSubdirectoryExplorerOpen
                ? 'bg-emerald-100 border-emerald-300 text-emerald-900 shadow-xs'
                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
            }`}
          >
            <FolderTree className="w-4 h-4 text-emerald-600" />
            <span className="hidden md:inline">Sous-dossiers</span>
          </button>

          {/* Sauvegarde JSON automatique sur Google Drive (« play ») */}
          <button
            type="button"
            disabled={isSyncingToDrive}
            onClick={() => {
              if (settings.autoSaveToDrive && settings.driveAutoSaveConfirmed) {
                handleRequestSaveNowToDrive();
              } else {
                handleRequestToggleAutoSaveToDrive(true);
              }
            }}
            title={
              settings.autoSaveToDrive && settings.driveAutoSaveConfirmed
                ? `Sauvegarde automatique JSON active dans « ${TARGET_FOLDER_NAME} » (cliquer pour sauvegarder maintenant)`
                : `Activer la sauvegarde automatique JSON dans le répertoire « ${TARGET_FOLDER_NAME} »`
            }
            aria-label="Sauvegarde JSON Google Drive"
            className={`h-9 px-2.5 rounded-lg border transition-colors flex items-center gap-1.5 text-xs font-semibold min-h-[44px] disabled:opacity-60 ${
              settings.autoSaveToDrive && settings.driveAutoSaveConfirmed
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/80'
                : 'border-slate-200 hover:bg-slate-50 text-slate-700 hover:text-slate-950'
            }`}
          >
            {settings.autoSaveToDrive && settings.driveAutoSaveConfirmed ? (
              <CloudCheck className={`w-4 h-4 text-emerald-600 ${isSyncingToDrive ? 'animate-pulse' : ''}`} />
            ) : (
              <CloudUpload className="w-4 h-4 text-blue-600" />
            )}
            <span className="hidden lg:inline">
              {isSyncingToDrive
                ? 'Sync...'
                : settings.autoSaveToDrive && settings.driveAutoSaveConfirmed
                ? 'Auto JSON'
                : 'Sauv. Drive'}
            </span>
          </button>

          {/* Settings Menu Trigger */}
          <button
            type="button"
            onClick={() => setIsSettingsModalOpen(true)}
            title="Paramètres complets de l'application"
            aria-label="Paramètres"
            className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 hover:text-slate-950 flex items-center justify-center transition-colors min-h-[44px] min-w-[44px]"
          >
            <Settings className="w-4 h-4" />
          </button>

          {/* Fond d'écran & Couleurs du tableau */}
          <button
            type="button"
            onClick={() => setIsBackgroundModalOpen(true)}
            title="Changer le fond d'écran et les couleurs du tableau"
            aria-label="Fond du tableau"
            className="h-9 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 hover:text-slate-950 flex items-center gap-1.5 transition-colors text-xs font-semibold min-h-[44px]"
          >
            <Paintbrush className="w-4 h-4 text-blue-600" />
            <span className="hidden lg:inline">Fond</span>
          </button>

          {/* Primary Action: Live Rescan of target folder */}
          <button
            type="button"
            disabled={isScanning}
            onClick={() => runDriveScan(TARGET_FOLDER_ID, false)}
            className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 disabled:opacity-60 min-h-[44px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isScanning ? 'Scan...' : 'Rescanner'}</span>
          </button>

          {/* Mode de blocage des volets en mode apparence (Verrouillage / Déverrouillage) */}
          <button
            type="button"
            onClick={togglePinBorders}
            title={
              isBordersPinned
                ? 'Volets verrouillés en mode apparence permanente (cliquez pour débloquer le masquage automatique)'
                : 'Bloquer les volets ouverts (mode apparence verrouillé)'
            }
            aria-label={isBordersPinned ? 'Débloquer les volets' : 'Bloquer les volets'}
            className={`h-9 px-2.5 rounded-lg border transition-colors flex items-center gap-1.5 text-xs font-medium min-h-[44px] ${
              isBordersPinned
                ? 'bg-amber-100 border-amber-300 text-amber-900 font-bold shadow-xs'
                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
            }`}
          >
            {isBordersPinned ? (
              <>
                <Pin className="w-4 h-4 text-amber-700 fill-amber-700" />
                <span className="hidden lg:inline">Bloqué</span>
              </>
            ) : (
              <>
                <PinOff className="w-4 h-4 text-slate-500" />
                <span className="hidden lg:inline">Bloquer</span>
              </>
            )}
          </button>

          {/* Masquer les volets de commande immédiatement */}
          <button
            type="button"
            onClick={() => {
              setIsBordersPinned(false);
              setAreBordersHidden(true);
            }}
            title="Masquer immédiatement les volets de commande"
            aria-label="Masquer les volets"
            className="h-9 px-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900 flex items-center gap-1 text-xs font-medium transition-colors min-h-[44px]"
          >
            <PanelTopClose className="w-4 h-4 text-slate-500" />
            <span className="hidden xl:inline">Masquer</span>
          </button>

          {/* Account Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsAccountMenuOpen((o) => !o)}
              title={user?.email || 'Compte Google'}
              className="h-9 pl-1.5 pr-2 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center gap-1.5 transition-colors min-h-[44px]"
            >
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Profil'}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <div className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">
                  {(user?.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <span className="hidden lg:inline text-xs font-medium text-slate-700 max-w-[130px] truncate">
                {user?.email?.split('@')[0]}
              </span>
            </button>

            {isAccountMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 z-50">
                <div className="px-3 py-2 border-b border-slate-100">
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {user?.displayName || 'Compte Google'}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                    {user?.email}
                  </div>
                </div>

                <a
                  href={TARGET_FOLDER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 mt-1 min-h-[44px]"
                >
                  <FolderCheck className="w-4 h-4 text-blue-600" />
                  <span>Ouvrir « play » sur Drive</span>
                  <ExternalLink className="w-3.5 h-3.5 ml-auto text-slate-400" />
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    setIsBackgroundModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 min-h-[44px]"
                >
                  <Paintbrush className="w-4 h-4 text-slate-500" />
                  <span>Fond du tableau blanc (couleurs, image)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    setIsMindMapModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 min-h-[44px]"
                >
                  <FolderGit2 className="w-4 h-4 text-emerald-600" />
                  <span>Arborescence & Carte mentale</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    setIsStoryboardModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 min-h-[44px]"
                >
                  <Clapperboard className="w-4 h-4 text-purple-600" />
                  <span>Scénarios & Storyboards (calques)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    setIsSubdirectoryExplorerOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 min-h-[44px]"
                >
                  <FolderTree className="w-4 h-4 text-emerald-600" />
                  <span>Explorateur de sous-répertoires Drive</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsAccountMenuOpen(false);
                    setIsSettingsModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 min-h-[44px]"
                >
                  <Settings className="w-4 h-4 text-slate-500" />
                  <span>Paramètres de l'application</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSignIn(true)}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 min-h-[44px]"
                >
                  <UserCheck className="w-4 h-4 text-slate-500" />
                  <span>Se connecter avec {TARGET_ACCOUNT_EMAIL}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 min-h-[44px]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Se déconnecter</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Account Notice if connected with another email */}
      {isDifferentAccount && (
        <div
          className={`bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between gap-3 text-xs text-amber-900 z-30 shrink-0 retractable-top ${
            effectiveBordersHidden ? 'is-retracted' : ''
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 truncate">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">
              Connecté avec <strong>{user?.email}</strong>. Ce tableau est configuré pour le compte{' '}
              <strong className="font-mono">{TARGET_ACCOUNT_EMAIL}</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleSignIn(true)}
            className="min-h-[36px] px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            Basculer sur {TARGET_ACCOUNT_EMAIL}
          </button>
        </div>
      )}

      {/* Write Permission Banner if user session still has readonly scope */}
      {driveNeedsWritePermission && (
        <div
          className={`bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between gap-3 text-xs text-amber-950 z-30 shrink-0 retractable-top ${
            effectiveBordersHidden ? 'is-retracted' : ''
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">
              Autorisez l'accès en écriture Google Drive pour enregistrer automatiquement{' '}
              <code className="font-mono">{DRIVE_CONFIG_FILENAME}</code> dans « {TARGET_FOLDER_NAME} ».
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGrantDriveWritePermission}
              className="min-h-[36px] px-3 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap transition-colors"
            >
              Autoriser l'écriture
            </button>
            <button
              type="button"
              onClick={() => setDriveNeedsWritePermission(false)}
              aria-label="Fermer l'alerte"
              className="p-1.5 rounded text-amber-700 hover:bg-amber-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Interactive Whiteboard Viewport */}
      <main
        ref={canvasRef}
        onWheel={handleWheel}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={(e) => {
          if (linkingSourceId && canvasRef.current) {
            const rect = canvasRef.current.getBoundingClientRect();
            setLinkingPointerPos({
              x: Math.round((e.clientX - rect.left - viewport.x) / viewport.zoom),
              y: Math.round((e.clientY - rect.top - viewport.y) / viewport.zoom),
            });
          }
        }}
        onDoubleClick={(e) => {
          if (e.target === canvasRef.current) {
            setAreBordersHidden((prev) => !prev);
          }
        }}
        className={`relative flex-1 overflow-hidden board-canvas-touch ${effectiveCursor}`}
        style={canvasBgStyle}
      >
        {/* Discrète zone de révélation en haut de l'écran lorsque les volets sont masqués */}
        {effectiveBordersHidden && (
          <div
            onMouseEnter={() => setAreBordersHidden(false)}
            onClick={() => setAreBordersHidden(false)}
            className="fixed top-0 left-0 right-0 h-4 z-40 cursor-pointer group flex items-start justify-center select-none"
            title="Afficher les volets de commande"
            aria-label="Afficher les volets de commande"
          >
            <div className="w-12 h-1 bg-stone-400/30 group-hover:bg-stone-600/60 rounded-full transition-all mt-1 opacity-40 group-hover:opacity-100" />
          </div>
        )}

        {/* Mode Liens Banner Indicator */}
        {toolMode === 'link' && (
          <div
            className="absolute top-4 left-20 z-30 bg-emerald-900/95 text-white backdrop-blur-md px-3.5 py-2 rounded-xl text-xs shadow-md flex items-center gap-2.5 pointer-events-auto border border-emerald-700"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <LinkIcon className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>
              {linkingSourceId
                ? 'Cliquez sur la fiche de destination pour créer le lien subordonné (ou dans le vide pour annuler)'
                : 'Mode Liens : Cliquez sur la première fiche, puis sur la seconde.'}
            </span>
            <button
              type="button"
              onClick={() => {
                setToolMode('select');
                setLinkingSourceId(null);
                setLinkingPointerPos(null);
              }}
              className="ml-2 px-2 py-0.5 rounded bg-emerald-800 hover:bg-emerald-700 text-emerald-100 font-medium"
            >
              Terminer
            </button>
          </div>
        )}

        {/* Left Floating Studio Tool Palette (Retractable) */}
        <div
          className={`absolute top-4 left-4 z-30 bg-white/95 backdrop-blur-md border border-slate-200 rounded-xl shadow-sm p-1.5 flex flex-col gap-1 retractable-side ${
            effectiveBordersHidden ? 'is-retracted' : ''
          }`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setToolMode('select')}
            title="Outil Sélection (V)"
            aria-label="Outil Sélection"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] ${
              toolMode === 'select' && !spacePressed
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <MousePointer2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setToolMode('pan')}
            title="Déplacer la toile (H ou Espace)"
            aria-label="Déplacer la toile"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] ${
              toolMode === 'pan' || spacePressed
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Hand className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setToolMode('link')}
            title="Outil Liens : relier deux fiches en relation subordonnée ou réciproque"
            aria-label="Outil Liens"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] ${
              toolMode === 'link'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <LinkIcon className="w-4 h-4" />
          </button>

          <div className="h-px bg-slate-200 my-0.5 mx-1" />

          <button
            type="button"
            disabled={isTimeTraveling}
            onClick={handleAddZone}
            title="Ajouter une zone de regroupement"
            aria-label="Ajouter une zone"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-35 min-h-[44px] min-w-[44px]"
          >
            <SquareDashed className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={isTimeTraveling}
            onClick={handleAddSticky}
            title="Ajouter une note adhésive"
            aria-label="Ajouter une note"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-35 min-h-[44px] min-w-[44px]"
          >
            <StickyNote className="w-4 h-4" />
          </button>

          {/* Auto-Arrange Popover */}
          <div className="relative">
            <button
              type="button"
              disabled={isTimeTraveling || displayedState.vignettes.length === 0}
              onClick={() => setIsArrangeMenuOpen((o) => !o)}
              title="Organiser automatiquement les vignettes"
              aria-label="Organiser automatiquement"
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors disabled:opacity-35 min-h-[44px] min-w-[44px] ${
                isArrangeMenuOpen
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            {isArrangeMenuOpen && (
              <div className="absolute left-12 top-0 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 z-50">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-500">
                  Réorganiser les vignettes
                </div>
                <button
                  type="button"
                  onClick={() => handleAutoArrange('grid')}
                  className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2 min-h-[40px]"
                >
                  <Grid2x2 className="w-3.5 h-3.5 text-slate-500" />
                  Aligner en grille (A → Z)
                </button>
                <button
                  type="button"
                  onClick={() => handleAutoArrange('date')}
                  className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2 min-h-[40px]"
                >
                  <History className="w-3.5 h-3.5 text-slate-500" />
                  Trier par date de modification
                </button>
                <button
                  type="button"
                  onClick={() => handleAutoArrange('type')}
                  className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2 min-h-[40px]"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-slate-500" />
                  Regrouper par type de fichier
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              handleUpdateSettings({
                ...settings,
                snapGridSize: settings.snapGridSize > 0 ? 0 : 20,
              })
            }
            title={
              settings.snapGridSize > 0
                ? `Grille magnétique active (${settings.snapGridSize} px)`
                : 'Activer la grille magnétique'
            }
            aria-label="Grille magnétique"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] ${
              settings.snapGridSize > 0
                ? 'bg-blue-50 text-blue-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Magnet className="w-4 h-4" />
          </button>

          {/* Bouton Arborescence & Carte Mentale */}
          <button
            type="button"
            onClick={() => setIsMindMapModalOpen(true)}
            title="Arborescence & Carte mentale (liens et hiérarchie)"
            aria-label="Arborescence"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-emerald-700 hover:bg-emerald-50 transition-colors min-h-[44px] min-w-[44px]"
          >
            <FolderGit2 className="w-4 h-4" />
          </button>

          {/* Bouton Scénarios & Storyboards */}
          <button
            type="button"
            onClick={() => setIsStoryboardModalOpen(true)}
            title="Scénarios, Storyboards & Calques"
            aria-label="Storyboards"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-purple-700 hover:bg-purple-50 transition-colors min-h-[44px] min-w-[44px]"
          >
            <Clapperboard className="w-4 h-4" />
          </button>

          {/* Bouton Explorateur de sous-répertoires Drive */}
          <button
            type="button"
            onClick={() => setIsSubdirectoryExplorerOpen((o) => !o)}
            title="Explorateur de sous-répertoires Drive (parcourir et utiliser les éléments)"
            aria-label="Sous-dossiers Drive"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] ${
              isSubdirectoryExplorerOpen
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <FolderTree className="w-4 h-4" />
          </button>

          {/* Bouton Fond d'écran et Couleurs */}
          <button
            type="button"
            onClick={() => setIsBackgroundModalOpen(true)}
            title="Personnaliser le fond du tableau (couleur, motif, image)"
            aria-label="Fond du tableau"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors min-h-[44px] min-w-[44px]"
          >
            <Paintbrush className="w-4 h-4" />
          </button>

          <div className="h-px bg-slate-200 my-0.5 mx-1" />

          <button
            type="button"
            disabled={!canUndo}
            onClick={handleUndo}
            title="Remonter d'un état (Ctrl+Z)"
            aria-label="Annuler"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-30 min-h-[44px] min-w-[44px]"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={handleRedo}
            title="Avancer d'un état (Ctrl+Maj+Z)"
            aria-label="Rétablir"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-30 min-h-[44px] min-w-[44px]"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <div className="h-px bg-slate-200 my-0.5 mx-1" />

          {/* Mode de blocage des volets (Verrouillage / Déverrouillage) */}
          <button
            type="button"
            onClick={togglePinBorders}
            title={
              isBordersPinned
                ? 'Volets verrouillés en mode apparence (cliquez pour débloquer le masquage automatique)'
                : 'Bloquer les volets ouverts (mode apparence verrouillé)'
            }
            aria-label={isBordersPinned ? 'Débloquer les volets' : 'Bloquer les volets'}
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors min-h-[44px] min-w-[44px] ${
              isBordersPinned
                ? 'bg-amber-100 text-amber-800'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
            }`}
          >
            {isBordersPinned ? (
              <Pin className="w-4 h-4 fill-amber-700 text-amber-700" />
            ) : (
              <PinOff className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Layer 0: Fichier de fond d'écran personnalisé (Wallpaper image) */}
        {settings.customBackground?.imageUrl && (
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none transition-opacity duration-300 z-0"
            style={{
              backgroundImage: `url(${settings.customBackground.imageUrl})`,
              backgroundSize:
                settings.customBackground.imageFit === 'repeat'
                  ? 'auto'
                  : settings.customBackground.imageFit,
              backgroundRepeat:
                settings.customBackground.imageFit === 'repeat' ? 'repeat' : 'no-repeat',
              backgroundPosition: 'center center',
              opacity: settings.customBackground.imageOpacity ?? 1,
            }}
          />
        )}

        {/* SEULE COMMANDE APPARENTE PAR DÉFAUT : CURSEUR DE ZOOM SUR UN SEGMENT HORIZONTAL UNIQUE */}
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 select-none flex items-center justify-center pointer-events-auto"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            min="25"
            max="250"
            step="2"
            value={Math.round(viewport.zoom * 100)}
            onChange={(e) => setZoomCentered(Number(e.target.value) / 100)}
            className="minimal-zoom-slider"
            aria-label="Curseur de zoom"
            title={`Zoom : ${Math.round(viewport.zoom * 100)}%`}
          />
        </div>

        {/* Empty / Error / Loading State Overlay */}
        {isScanning && displayedState.vignettes.length === 0 && (
          <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none p-4">
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm px-6 py-5 flex items-center gap-3">
              <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />
              <div className="text-sm font-medium text-slate-800">
                Scan du répertoire « {TARGET_FOLDER_NAME} » en cours...
              </div>
            </div>
          </div>
        )}

        {!isScanning && scanError && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center p-6"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-sm p-6 text-center">
              <h2 className="text-base font-bold text-slate-900">
                Erreur de lecture du répertoire Google Drive
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{scanError}</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => runDriveScan(TARGET_FOLDER_ID, true)}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  Réessayer le scan
                </button>
                <button
                  type="button"
                  onClick={() => handleSignIn(true)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors"
                >
                  Se connecter avec {TARGET_ACCOUNT_EMAIL}
                </button>
              </div>
            </div>
          </div>
        )}

        {!isScanning &&
          !scanError &&
          activeFolder &&
          displayedState.vignettes.length === 0 &&
          displayedState.zones.length === 0 &&
          displayedState.stickies.length === 0 && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-6 pointer-events-none">
              <div className="max-w-sm bg-white border border-slate-200 rounded-2xl shadow-sm p-6 text-center pointer-events-auto">
                <h2 className="text-base font-bold text-slate-900">
                  Le dossier « {activeFolder.name} » est vide
                </h2>
                <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                  Ajoutez des documents dans ce répertoire Google Drive puis cliquez sur
                  « Rescanner » pour les afficher sous forme de vignettes interactives.
                </p>
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => runDriveScan(TARGET_FOLDER_ID, false)}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                  >
                    Rescanner maintenant
                  </button>
                  <a
                    href={TARGET_FOLDER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Ouvrir sur Drive
                  </a>
                </div>
              </div>
            </div>
          )}

        {/* World Transform Container */}
        <div
          style={{
            transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          {/* Layer 0.5: Mind Map Bézier Connections Overlay (Subordinate & Reciprocal Links) */}
          <CanvasLinksOverlay
            links={
              (displayedState.links || []).filter((l) => {
                if (l.layerId && hiddenLayerIds.has(l.layerId)) return false;
                if (activePlayingStoryboard && activeSceneLinkIds && !activeSceneLinkIds.has(l.id)) return false;
                return true;
              })
            }
            itemsMap={deskItemsMap}
            selectedLinkIds={selectedLinkIds}
            hiddenLayerIds={hiddenLayerIds}
            highlightedLinkIds={activeSceneLinkIds}
            linkingSourceId={linkingSourceId}
            linkingPointerPos={linkingPointerPos}
            zoom={viewport.zoom}
            onSelectLink={(id) => {
              if (toolMode === 'pan' && !spacePressed) {
                setToolMode('select');
              }
              setSelectedLinkIds([id]);
            }}
            onUpdateLink={handleUpdateLink}
            onDeleteLink={handleDeleteLink}
          />

          {/* Layer 1: Spatial Grouping Zones */}
          {displayedState.zones
            .filter((zone) => !zone.layerId || !hiddenLayerIds.has(zone.layerId))
            .map((zone) => (
              <ZoneBox
                key={zone.id}
                zone={zone}
                isSelected={selectedZoneId === zone.id}
                isTimeTraveling={isTimeTraveling}
                isTransforming={isTransforming}
                dimmed={Boolean(activePlayingStoryboard && activeSceneItemIds && !activeSceneItemIds.has(zone.id))}
                onSelect={(id) => {
                  if (toolMode === 'pan' && !spacePressed) {
                    queueMicrotask(() => {
                      if (!interactionRef.current) {
                        setToolMode('select');
                      }
                    });
                  }
                  setSelectedZoneId(id);
                  setSelectedVignetteIds([]);
                  setSelectedStickyId(null);
                }}
                onStartDrag={(id, e) => {
                  if (toolMode === 'pan' || spacePressed) {
                    interactionRef.current = {
                      type: 'pan',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startViewport: { ...viewportRef.current },
                      moved: false,
                      switchToSelectOnClick: toolMode === 'pan' && !spacePressed,
                    };
                    setIsTransforming(true);
                    return;
                  }
                  const target = draftState.zones.find((z) => z.id === id);
                  if (!target) return;
                  if (settings.hideDuringInteraction) setAreBordersHidden(true);
                  setIsTransforming(true);
                  interactionRef.current = {
                    type: 'drag-zone',
                    targetId: id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialZone: {
                      x: target.x,
                      y: target.y,
                      width: target.width,
                      height: target.height,
                    },
                    moved: false,
                  };
                }}
                onStartResize={(id, e) => {
                  const target = draftState.zones.find((z) => z.id === id);
                  if (!target) return;
                  if (settings.hideDuringInteraction) setAreBordersHidden(true);
                  setIsTransforming(true);
                  interactionRef.current = {
                    type: 'resize-zone',
                    targetId: id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialZone: {
                      x: target.x,
                      y: target.y,
                      width: target.width,
                      height: target.height,
                    },
                    moved: false,
                  };
                }}
                onRename={(id, title) => {
                  const next: BoardSnapshotState = {
                    ...draftState,
                    zones: draftState.zones.map((z) => (z.id === id ? { ...z, title } : z)),
                  };
                  commitBoardChange(next, `Zone renommée — ${title}`, 'annotate');
                }}
                onUpdateAccent={(id, accent) => {
                  const next: BoardSnapshotState = {
                    ...draftState,
                    zones: draftState.zones.map((z) => (z.id === id ? { ...z, accent } : z)),
                  };
                  commitBoardChange(next, 'Couleur de zone modifiée', 'annotate');
                }}
                onDelete={(id) => {
                  const target = draftState.zones.find((z) => z.id === id);
                  const next: BoardSnapshotState = {
                    ...draftState,
                    zones: draftState.zones.filter((z) => z.id !== id),
                  };
                  setSelectedZoneId(null);
                  commitBoardChange(
                    next,
                    target ? `Zone supprimée — ${target.title}` : 'Zone supprimée',
                    'element'
                  );
                }}
              />
            ))}

          {/* Layer 2: Google Drive Document Vignettes */}
          {displayedState.vignettes
            .filter((vignette) => !vignette.layerId || !hiddenLayerIds.has(vignette.layerId))
            .map((vignette) => (
              <VignetteCard
                key={vignette.id}
                item={vignette}
                isSelected={selectedVignetteIds.includes(vignette.id)}
                isTimeTraveling={isTimeTraveling}
                isDraggingOrTransforming={isTransforming}
                zoom={viewport.zoom}
                accessToken={accessToken}
                coverVerifyNonce={coverVerifyNonce}
                extractedCover={extractedCoversById[vignette.id] || null}
                dimmed={Boolean(activePlayingStoryboard && activeSceneItemIds && !activeSceneItemIds.has(vignette.id))}
                onSelect={handleSelectVignette}
                onStartDrag={handleStartDragVignette}
                onStartResize={handleStartResizeVignette}
                onStartRotate={handleStartRotateVignette}
                onPreview={setPreviewItem}
                onUpdateNote={handleUpdateVignetteNote}
                onUpdateAccent={handleUpdateVignetteAccent}
                onToggleLock={handleToggleVignetteLock}
                onResetRotation={handleResetVignetteRotation}
                onBringToFront={handleBringVignetteToFront}
                onSendToBack={handleSendVignetteToBack}
                onRemove={handleRemoveVignette}
              />
            ))}

          {/* Layer 3: Sticky Notes */}
          {displayedState.stickies
            .filter((sticky) => !sticky.layerId || !hiddenLayerIds.has(sticky.layerId))
            .map((sticky) => (
              <StickyCard
                key={sticky.id}
                sticky={sticky}
                isSelected={selectedStickyId === sticky.id}
                isTimeTraveling={isTimeTraveling}
                isTransforming={isTransforming}
                dimmed={Boolean(activePlayingStoryboard && activeSceneItemIds && !activeSceneItemIds.has(sticky.id))}
                onSelect={(id) => {
                  if (toolMode === 'pan' && !spacePressed) {
                    queueMicrotask(() => {
                      if (!interactionRef.current) {
                        setToolMode('select');
                      }
                    });
                  }
                  setSelectedStickyId(id);
                  setSelectedVignetteIds([]);
                  setSelectedZoneId(null);
                }}
                onStartDrag={(id, e) => {
                  if (toolMode === 'pan' || spacePressed) {
                    interactionRef.current = {
                      type: 'pan',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startViewport: { ...viewportRef.current },
                      moved: false,
                      switchToSelectOnClick: toolMode === 'pan' && !spacePressed,
                    };
                    setIsTransforming(true);
                    return;
                  }
                  const target = draftState.stickies.find((s) => s.id === id);
                  if (!target) return;
                  if (settings.hideDuringInteraction) setAreBordersHidden(true);
                  setIsTransforming(true);
                  interactionRef.current = {
                    type: 'drag-sticky',
                    targetId: id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialSticky: {
                      x: target.x,
                      y: target.y,
                      width: target.width,
                      height: target.height,
                    },
                    moved: false,
                  };
                }}
                onStartResize={(id, e) => {
                  const target = draftState.stickies.find((s) => s.id === id);
                  if (!target) return;
                  if (settings.hideDuringInteraction) setAreBordersHidden(true);
                  setIsTransforming(true);
                  interactionRef.current = {
                    type: 'resize-sticky',
                    targetId: id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    initialSticky: {
                      x: target.x,
                      y: target.y,
                      width: target.width,
                      height: target.height,
                    },
                    moved: false,
                  };
                }}
                onUpdateText={(id, text) => {
                  const next: BoardSnapshotState = {
                    ...draftState,
                    stickies: draftState.stickies.map((s) =>
                      s.id === id ? { ...s, text } : s
                    ),
                  };
                  commitBoardChange(next, 'Note modifiée', 'annotate', text.slice(0, 50));
                }}
                onUpdateAccent={(id, accent) => {
                  const next: BoardSnapshotState = {
                    ...draftState,
                    stickies: draftState.stickies.map((s) =>
                      s.id === id ? { ...s, accent } : s
                    ),
                  };
                  commitBoardChange(next, 'Couleur de note modifiée', 'annotate');
                }}
                onDelete={(id) => {
                  const next: BoardSnapshotState = {
                    ...draftState,
                    stickies: draftState.stickies.filter((s) => s.id !== id),
                  };
                  setSelectedStickyId(null);
                  commitBoardChange(next, 'Note supprimée', 'element');
                }}
              />
            ))}

          {/* Marquee Selection Box */}
          {marquee && (
            <div
              style={{
                left: `${Math.min(marquee.startX, marquee.currentX)}px`,
                top: `${Math.min(marquee.startY, marquee.currentY)}px`,
                width: `${Math.abs(marquee.currentX - marquee.startX)}px`,
                height: `${Math.abs(marquee.currentY - marquee.startY)}px`,
              }}
              className="absolute border border-blue-600 bg-blue-500/10 rounded pointer-events-none z-50"
            />
          )}
        </div>
      </main>

      {/* Time-Travel Scrubber Bar & History Journal Drawer (Retractable) */}
      {record && (
        <HistoryTimelinePanel
          history={record.history}
          activeIndex={viewingIndex}
          headIndex={record.headIndex}
          isDrawerOpen={isHistoryDrawerOpen}
          isReplaying={isReplaying}
          isRetracted={effectiveBordersHidden}
          onToggleDrawer={() => setIsHistoryDrawerOpen((o) => !o)}
          onOpenSubdirectoryExplorer={() => setIsSubdirectoryExplorerOpen((o) => !o)}
          onSelectIndex={handleSelectHistoryIndex}
          onRestoreIndex={handleRestoreHistoryIndex}
          onReturnToPresent={handleReturnToPresent}
          onToggleReplay={handleToggleReplay}
          onSetMilestoneName={handleSetMilestoneName}
          onExportJson={() => exportBoardHistoryJson(record)}
          onImportJson={handleImportHistoryJson}
        />
      )}

      {/* Explorateur de Sous-répertoires Drive Drawer */}
      <SubdirectoryExplorerDrawer
        isOpen={isSubdirectoryExplorerOpen}
        isRetracted={effectiveBordersHidden}
        isBordersPinned={isBordersPinned}
        accessToken={accessToken}
        rootFolderId={TARGET_FOLDER_ID}
        rootFolderName={TARGET_FOLDER_NAME}
        existingVignettes={displayedState.vignettes}
        layers={displayedState.layers || [DEFAULT_LAYER]}
        currentViewport={viewport}
        onClose={() => setIsSubdirectoryExplorerOpen(false)}
        onTogglePin={togglePinBorders}
        onAddVignetteFromDrive={handleAddVignetteFromDrive}
        onAddMultipleVignettes={handleAddMultipleVignettes}
        onCreateZoneForFolder={handleCreateZoneForFolder}
        onCreateMindMapBranchForFolder={handleCreateMindMapBranchForFolder}
        onCreateStoryboardForFolder={handleCreateStoryboardForFolder}
        onSyncScannedFiles={handleSyncScannedDriveFiles}
        onFocusVignette={focusItemOnCanvas}
        onPreviewItem={(file) => {
          const fakeVignette: VignetteItem = {
            id: file.id,
            name: file.name,
            mimeType: file.mimeType,
            thumbnailLink: file.thumbnailLink,
            webViewLink: file.webViewLink,
            modifiedTime: file.modifiedTime,
            size: file.size,
            ownerEmail: file.owners?.[0]?.emailAddress,
            ownerName: file.owners?.[0]?.displayName,
            x: 0,
            y: 0,
            width: 248,
            height: 264,
            rotation: 0,
            zIndex: 1,
            note: '',
            accent: 'neutral',
            locked: false,
            addedAt: Date.now(),
          };
          setPreviewItem(fakeVignette);
        }}
      />

      {/* Storyboard Presentation Player Bar */}
      {activePlayingStoryboard && (
        <StoryboardPlayerBar
          storyboard={activePlayingStoryboard}
          activeSceneIndex={activeStoryboardSceneIndex}
          onSelectScene={handleSelectStoryboardScene}
          onClose={handleCloseStoryboardPlayer}
        />
      )}

      {/* Arborescence & Carte Mentale Modal */}
      <MindMapModal
        isOpen={isMindMapModalOpen}
        onClose={() => setIsMindMapModalOpen(false)}
        vignettes={displayedState.vignettes}
        zones={displayedState.zones}
        stickies={displayedState.stickies}
        links={displayedState.links || []}
        layers={displayedState.layers || [DEFAULT_LAYER]}
        onAddLink={handleAddLink}
        onUpdateLink={handleUpdateLink}
        onDeleteLink={handleDeleteLink}
        onUpdateItemLayer={handleUpdateItemLayer}
        onFocusItem={focusItemOnCanvas}
        onCreateStoryboardFromSelection={handleCreateStoryboardFromSelection}
      />

      {/* Scénarios, Storyboards & Calques Modal */}
      <StoryboardModal
        isOpen={isStoryboardModalOpen}
        onClose={() => setIsStoryboardModalOpen(false)}
        storyboards={displayedState.storyboards || []}
        layers={displayedState.layers || [DEFAULT_LAYER]}
        vignettes={displayedState.vignettes}
        zones={displayedState.zones}
        stickies={displayedState.stickies}
        links={displayedState.links || []}
        currentViewport={viewport}
        onSaveStoryboards={handleSaveStoryboards}
        onSaveLayers={handleSaveLayers}
        onImportBundle={handleImportStoryboardsAndLayers}
        onStartPlayback={handleStartStoryboardPlayback}
        onFocusViewport={(vp) => setViewport(vp)}
      />

      {/* Document Full Preview Modal */}
      <DocumentPreviewModal
        item={previewItem}
        isTimeTraveling={isTimeTraveling}
        onClose={() => setPreviewItem(null)}
        onUpdateNote={handleUpdateVignetteNote}
      />

      {/* Complete Settings Modal */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        settings={settings}
        isFullscreen={isFullscreen}
        driveConfigMeta={driveConfigMeta}
        isSyncingToDrive={isSyncingToDrive}
        driveSyncError={driveSyncError}
        driveNeedsWritePermission={driveNeedsWritePermission}
        lastDriveSyncAt={lastDriveSyncAt}
        onClose={() => setIsSettingsModalOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onToggleFullscreen={toggleFullscreen}
        onResetBoardLayout={() => handleAutoArrange('grid')}
        onOpenBackgroundModal={() => setIsBackgroundModalOpen(true)}
        onRequestToggleAutoSaveToDrive={handleRequestToggleAutoSaveToDrive}
        onRequestSaveNowToDrive={handleRequestSaveNowToDrive}
        onLoadFromDriveConfig={handleLoadFromDriveConfig}
        onGrantDriveWritePermission={handleGrantDriveWritePermission}
      />

      {/* Explicit Confirmation Modal before writing JSON config to Google Drive */}
      <DriveSaveConfirmModal
        mode={driveConfirmMode}
        hasExistingRemoteFile={Boolean(driveConfigMeta)}
        vignetteCount={draftState.vignettes.length}
        layerCount={(draftState.layers || [DEFAULT_LAYER]).length}
        storyboardCount={(draftState.storyboards || []).length}
        linkCount={(draftState.links || []).length}
        isBusy={isSyncingToDrive}
        onConfirm={handleConfirmDriveSave}
        onCancel={() => setDriveConfirmMode(null)}
      />

      {/* Whiteboard Background Color, Pattern & Wallpaper Customizer Modal */}
      <BackgroundCustomizerModal
        isOpen={isBackgroundModalOpen}
        onClose={() => setIsBackgroundModalOpen(false)}
        background={settings.customBackground || DEFAULT_BACKGROUND}
        onChange={(updated) =>
          handleUpdateSettings({
            ...settings,
            customBackground: updated,
          })
        }
      />
    </div>
  );
}
