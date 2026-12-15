import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  ExternalLink,
  Eye,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderCheck,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  FolderTree,
  Pin,
  PinOff,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Square,
  SquareDashed,
  X,
} from 'lucide-react';
import {
  BoardLayer,
  DEFAULT_LAYER,
  DriveFileItem,
  DriveFolderCandidate,
  TARGET_ACCOUNT_EMAIL,
  TARGET_FOLDER_ID,
  TARGET_FOLDER_NAME,
  TARGET_FOLDER_URL,
  ViewportState,
  VignetteItem,
} from '../types/board';
import {
  DeepScanFolderItem,
  DeepSubdirectoryScanResult,
  scanRecursiveSubdirectories,
  scanSubdirectoryContents,
  SubdirectoryScanResult,
} from '../services/googleDrive';
import { describeMimeType, formatFileSize, formatShortDate } from '../utils/fileHelpers';

interface BreadcrumbCrumb {
  id: string;
  name: string;
}

interface SubdirectoryExplorerDrawerProps {
  isOpen: boolean;
  isRetracted?: boolean;
  isBordersPinned?: boolean;
  accessToken: string | null;
  rootFolderId: string;
  rootFolderName: string;
  existingVignettes: VignetteItem[];
  layers: BoardLayer[];
  currentViewport: ViewportState;
  onClose: () => void;
  onTogglePin?: () => void;
  onAddVignetteFromDrive: (
    file: DriveFileItem,
    customPos?: { x: number; y: number },
    layerId?: string
  ) => void;
  onAddMultipleVignettes: (files: DriveFileItem[], layerId?: string) => void;
  onCreateZoneForFolder: (
    folderName: string,
    files: DriveFileItem[],
    layerId?: string
  ) => void;
  onCreateMindMapBranchForFolder: (
    folderName: string,
    folderId: string,
    files: DriveFileItem[]
  ) => void;
  onCreateStoryboardForFolder: (
    folderName: string,
    files: DriveFileItem[]
  ) => void;
  onSyncScannedFiles?: (files: DriveFileItem[]) => void;
  onFocusVignette: (id: string) => void;
  onPreviewItem: (file: DriveFileItem) => void;
}

type ExplorerTab = 'browse' | 'recursive';
type TypeFilter = 'all' | 'docs' | 'sheets' | 'slides' | 'media' | 'folders';

export const SubdirectoryExplorerDrawer: React.FC<SubdirectoryExplorerDrawerProps> = ({
  isOpen,
  isRetracted = false,
  isBordersPinned = false,
  accessToken,
  rootFolderId = TARGET_FOLDER_ID,
  rootFolderName = TARGET_FOLDER_NAME,
  existingVignettes,
  layers,
  currentViewport,
  onClose,
  onTogglePin,
  onAddVignetteFromDrive,
  onAddMultipleVignettes,
  onCreateZoneForFolder,
  onCreateMindMapBranchForFolder,
  onCreateStoryboardForFolder,
  onSyncScannedFiles,
  onFocusVignette,
  onPreviewItem,
}) => {
  // Navigation stack: breadcrumbs
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbCrumb[]>([
    { id: rootFolderId, name: rootFolderName },
  ]);

  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id || rootFolderId;
  const currentFolderName = breadcrumbs[breadcrumbs.length - 1]?.name || rootFolderName;

  const [activeTab, setActiveTab] = useState<ExplorerTab>('browse');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Direct folder contents
  const [folderData, setFolderData] = useState<SubdirectoryScanResult | null>(null);

  // Recursive scan data
  const [deepData, setDeepData] = useState<DeepSubdirectoryScanResult | null>(null);
  const [isDeepScanning, setIsDeepScanning] = useState(false);

  // Filters & selection
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    layers[0]?.id || DEFAULT_LAYER.id
  );
  const [notification, setNotification] = useState<string | null>(null);
  const onSyncScannedFilesRef = React.useRef(onSyncScannedFiles);
  useEffect(() => {
    onSyncScannedFilesRef.current = onSyncScannedFiles;
  }, [onSyncScannedFiles]);

  // Set of IDs already on whiteboard
  const existingIdSet = useMemo(() => {
    return new Set(existingVignettes.map((v) => v.id));
  }, [existingVignettes]);

  const showNotice = (msg: string) => {
    setNotification(msg);
    window.setTimeout(() => setNotification(null), 3500);
  };

  // Fetch current folder contents
  const loadFolderContents = useCallback(
    async (folderId: string) => {
      if (!accessToken) return;
      setIsLoading(true);
      setError(null);
      setSelectedFileIds(new Set());
      try {
        const result = await scanSubdirectoryContents(accessToken, folderId);
        setFolderData(result);
        onSyncScannedFilesRef.current?.([...result.files, ...result.subfolders]);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Impossible de lire ce sous-dossier.';
        setError(msg);
      } finally {
        setIsLoading(false);
      }
    },
    [accessToken]
  );

  // Initial load or when folder changes
  useEffect(() => {
    if (isOpen && accessToken) {
      loadFolderContents(currentFolderId);
    }
  }, [isOpen, accessToken, currentFolderId, loadFolderContents]);

  // Deep recursive scan
  const handleRunDeepScan = useCallback(async () => {
    if (!accessToken) return;
    setIsDeepScanning(true);
    setError(null);
    try {
      const deep = await scanRecursiveSubdirectories(accessToken, rootFolderId, 3);
      setDeepData(deep);
      onSyncScannedFilesRef.current?.(deep.flatFiles);
      showNotice(
        `Scan récursif terminé : ${deep.foldersCount} sous-dossiers et ${deep.filesCount} documents vérifiés.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du scan récursif.';
      setError(msg);
    } finally {
      setIsDeepScanning(false);
    }
  }, [accessToken, rootFolderId]);

  // Navigate to child subfolder
  const handleEnterSubfolder = (subfolderId: string, subfolderName: string) => {
    setBreadcrumbs((prev) => [...prev, { id: subfolderId, name: subfolderName }]);
    setSearchQuery('');
  };

  // Jump to breadcrumb index
  const handleJumpBreadcrumb = (index: number) => {
    if (index >= breadcrumbs.length - 1) return;
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
    setSearchQuery('');
  };

  // Go to parent folder
  const handleGoBack = () => {
    if (breadcrumbs.length <= 1) return;
    setBreadcrumbs((prev) => prev.slice(0, -1));
    setSearchQuery('');
  };

  // Filtered files in direct folder
  const filteredFiles = useMemo(() => {
    if (!folderData) return [];
    let list = folderData.files;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((f) => f.name.toLowerCase().includes(q));
    }

    if (typeFilter !== 'all') {
      list = list.filter((f) => {
        const desc = describeMimeType(f.mimeType);
        if (typeFilter === 'docs') return desc.category === 'doc';
        if (typeFilter === 'sheets') return desc.category === 'sheet';
        if (typeFilter === 'slides') return desc.category === 'slide';
        if (typeFilter === 'media')
          return (
            desc.category === 'image' ||
            desc.category === 'video' ||
            desc.category === 'audio'
          );
        return true;
      });
    }

    return list;
  }, [folderData, searchQuery, typeFilter]);

  // Filtered subfolders
  const filteredSubfolders = useMemo(() => {
    if (!folderData) return [];
    if (!searchQuery.trim()) return folderData.subfolders;
    const q = searchQuery.toLowerCase().trim();
    return folderData.subfolders.filter((f) => f.name.toLowerCase().includes(q));
  }, [folderData, searchQuery]);

  // Filtered recursive files
  const filteredDeepFiles = useMemo(() => {
    if (!deepData) return [];
    let list = deepData.flatFiles;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.parentFolderName.toLowerCase().includes(q)
      );
    }

    if (typeFilter !== 'all') {
      list = list.filter((f) => {
        const desc = describeMimeType(f.mimeType);
        if (typeFilter === 'docs') return desc.category === 'doc';
        if (typeFilter === 'sheets') return desc.category === 'sheet';
        if (typeFilter === 'slides') return desc.category === 'slide';
        if (typeFilter === 'media')
          return (
            desc.category === 'image' ||
            desc.category === 'video' ||
            desc.category === 'audio'
          );
        return true;
      });
    }

    return list;
  }, [deepData, searchQuery, typeFilter]);

  // Multi-select toggle
  const toggleSelectFile = (fileId: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    const targetList = activeTab === 'browse' ? filteredFiles : filteredDeepFiles;
    if (selectedFileIds.size === targetList.length && targetList.length > 0) {
      setSelectedFileIds(new Set());
    } else {
      setSelectedFileIds(new Set(targetList.map((f) => f.id)));
    }
  };

  // Add a single file to canvas
  const handleAddSingle = (file: DriveFileItem) => {
    onAddVignetteFromDrive(file, undefined, selectedLayerId);
    showNotice(`« ${file.name} » ajouté au tableau.`);
  };

  // Add all selected files
  const handleAddSelected = () => {
    const targetPool = activeTab === 'browse' ? filteredFiles : (deepData?.flatFiles || []);
    const itemsToAdd = targetPool.filter((f) => selectedFileIds.has(f.id));
    if (itemsToAdd.length === 0) return;
    onAddMultipleVignettes(itemsToAdd, selectedLayerId);
    showNotice(`${itemsToAdd.length} vignette(s) ajoutée(s) au tableau.`);
    setSelectedFileIds(new Set());
  };

  // Add all un-imported files in current folder
  const handleAddAllInCurrent = () => {
    if (!folderData || folderData.files.length === 0) return;
    const notOnBoard = folderData.files.filter((f) => !existingIdSet.has(f.id));
    if (notOnBoard.length === 0) {
      showNotice('Toutes les fiches de ce sous-dossier sont déjà sur le tableau.');
      return;
    }
    onAddMultipleVignettes(notOnBoard, selectedLayerId);
    showNotice(`${notOnBoard.length} vignette(s) de « ${currentFolderName} » ajoutée(s).`);
  };

  // Create grouping zone for current folder
  const handleCreateZoneForCurrentFolder = () => {
    if (!folderData) return;
    onCreateZoneForFolder(currentFolderName, folderData.files, selectedLayerId);
    showNotice(`Zone « ${currentFolderName} » créée avec ${folderData.files.length} document(s).`);
  };

  // Create Mind Map hierarchy branch for current folder
  const handleCreateMindMapForCurrent = () => {
    if (!folderData) return;
    onCreateMindMapBranchForFolder(currentFolderName, currentFolderId, folderData.files);
    showNotice(`Arborescence hiérarchique créée pour « ${currentFolderName} ».`);
  };

  // Create Storyboard scene for current folder
  const handleCreateStoryboardForCurrent = () => {
    if (!folderData) return;
    onCreateStoryboardForFolder(currentFolderName, folderData.files);
    showNotice(`Scénario storyboard créé pour « ${currentFolderName} ».`);
  };

  // Render document icon
  const renderItemIcon = (mimeType: string) => {
    const desc = describeMimeType(mimeType);
    if (mimeType === 'application/vnd.google-apps.folder') {
      return <Folder className="w-4 h-4 text-amber-600 shrink-0" />;
    }
    if (desc.category === 'sheet') {
      return <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />;
    }
    if (desc.category === 'slide') {
      return <Presentation className="w-4 h-4 text-amber-600 shrink-0" />;
    }
    if (desc.category === 'image') {
      return <FileImage className="w-4 h-4 text-purple-600 shrink-0" />;
    }
    if (desc.category === 'video') {
      return <FileVideo className="w-4 h-4 text-rose-600 shrink-0" />;
    }
    if (desc.category === 'audio') {
      return <FileAudio className="w-4 h-4 text-cyan-600 shrink-0" />;
    }
    return <FileText className="w-4 h-4 text-blue-600 shrink-0" />;
  };

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Explorateur de sous-répertoires Drive"
      className={`fixed top-14 right-0 bottom-0 z-30 w-full sm:w-[460px] md:w-[500px] bg-white border-l border-slate-200 shadow-2xl flex flex-col transition-transform duration-300 ${
        isRetracted ? 'translate-x-full' : 'translate-x-0'
      }`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top Header of the Drawer */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <FolderTree className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">
              Sous-répertoires Drive
            </h2>
            <div className="text-[11px] text-slate-500 font-mono truncate">
              {TARGET_ACCOUNT_EMAIL}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              title={isBordersPinned ? 'Volet verrouillé ouvert' : 'Bloquer/Verrouiller le volet ouvert'}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors min-h-[36px] min-w-[36px] ${
                isBordersPinned
                  ? 'bg-amber-100 text-amber-800'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {isBordersPinned ? (
                <Pin className="w-4 h-4 fill-amber-700 text-amber-700" />
              ) : (
                <PinOff className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => loadFolderContents(currentFolderId)}
            disabled={isLoading}
            title="Actualiser ce répertoire"
            className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-center transition-colors disabled:opacity-50 min-h-[36px] min-w-[36px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Fermer le volet d'exploration"
            className="w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800 flex items-center justify-center transition-colors min-h-[36px] min-w-[36px]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Breadcrumb Navigation Trail */}
      <div className="px-3.5 py-2 bg-white border-b border-slate-100 flex items-center gap-1 overflow-x-auto text-xs shrink-0 select-none">
        {breadcrumbs.length > 1 && (
          <button
            type="button"
            onClick={handleGoBack}
            title="Remonter au dossier parent"
            className="p-1 rounded text-slate-500 hover:bg-slate-100 shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-1 min-w-0 flex-nowrap">
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.id}>
                {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />}
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => handleJumpBreadcrumb(idx)}
                  className={`truncate max-w-[120px] px-1.5 py-0.5 rounded text-xs transition-colors flex items-center gap-1 shrink-0 ${
                    isLast
                      ? 'font-bold text-slate-900 bg-slate-100'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-blue-700'
                  }`}
                  title={crumb.name}
                >
                  {idx === 0 ? (
                    <FolderCheck className="w-3 h-3 text-blue-600 shrink-0" />
                  ) : (
                    <Folder className="w-3 h-3 text-amber-600 shrink-0" />
                  )}
                  <span className="truncate">{crumb.name}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <a
          href={
            currentFolderId === TARGET_FOLDER_ID
              ? TARGET_FOLDER_URL
              : `https://drive.google.com/drive/folders/${currentFolderId}`
          }
          target="_blank"
          rel="noopener noreferrer"
          title="Ouvrir ce dossier sur Google Drive"
          className="ml-auto p-1 text-slate-400 hover:text-blue-600 shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Tabs & Search Header */}
      <div className="p-3 border-b border-slate-100 bg-slate-50/50 space-y-2 shrink-0">
        {/* Tab switchers */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center bg-slate-200/80 p-0.5 rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('browse')}
              className={`px-3 py-1 rounded-md transition-all ${
                activeTab === 'browse'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dossier actif
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('recursive');
                if (!deepData && !isDeepScanning) {
                  handleRunDeepScan();
                }
              }}
              className={`px-3 py-1 rounded-md transition-all flex items-center gap-1 ${
                activeTab === 'recursive'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Scan récursif global</span>
              {isDeepScanning && <RefreshCw className="w-2.5 h-2.5 animate-spin" />}
            </button>
          </div>

          {/* Calque de destination */}
          {layers.length > 1 && (
            <div className="flex items-center gap-1 text-[11px] text-slate-500">
              <span className="hidden sm:inline">Calque :</span>
              <select
                value={selectedLayerId}
                onChange={(e) => setSelectedLayerId(e.target.value)}
                className="bg-white border border-slate-200 rounded px-1.5 py-0.5 text-xs text-slate-800 outline-none"
              >
                {layers.map((ly) => (
                  <option key={ly.id} value={ly.id}>
                    {ly.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Live Search input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === 'browse'
                ? `Rechercher dans « ${currentFolderName} »...`
                : 'Rechercher dans tous les sous-dossiers...'
            }
            className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Type filter chips */}
        <div className="flex items-center gap-1 overflow-x-auto text-[11px] scrollbar-none pt-0.5">
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            className={`px-2 py-0.5 rounded-full transition-colors ${
              typeFilter === 'all'
                ? 'bg-slate-900 text-white font-medium'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tous
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('docs')}
            className={`px-2 py-0.5 rounded-full transition-colors ${
              typeFilter === 'docs'
                ? 'bg-blue-600 text-white font-medium'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Docs
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('sheets')}
            className={`px-2 py-0.5 rounded-full transition-colors ${
              typeFilter === 'sheets'
                ? 'bg-emerald-600 text-white font-medium'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tableurs
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('slides')}
            className={`px-2 py-0.5 rounded-full transition-colors ${
              typeFilter === 'slides'
                ? 'bg-amber-600 text-white font-medium'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Présentations
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('media')}
            className={`px-2 py-0.5 rounded-full transition-colors ${
              typeFilter === 'media'
                ? 'bg-purple-600 text-white font-medium'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Médias
          </button>
        </div>
      </div>

      {/* Notification Toast */}
      {notification && (
        <div className="mx-3 my-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2 animate-fadeIn">
          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="truncate">{notification}</span>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="m-3 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Erreur de lecture</div>
            <div>{error}</div>
            <button
              type="button"
              onClick={() => loadFolderContents(currentFolderId)}
              className="mt-2 text-xs font-semibold text-red-700 underline"
            >
              Réessayer
            </button>
          </div>
        </div>
      )}

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Loading spinner */}
        {isLoading && (
          <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-2">
            <RefreshCw className="w-5 h-5 text-blue-600 animate-spin" />
            <div className="text-xs">Chargement du sous-répertoire...</div>
          </div>
        )}

        {!isLoading && activeTab === 'browse' && folderData && (
          <>
            {/* Quick Actions Panel for Current Folder */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 truncate">
                  Actions sur « {currentFolderName} »
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums font-mono">
                  {folderData.files.length} doc(s) · {folderData.subfolders.length} sous-dossier(s)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleAddAllInCurrent}
                  disabled={folderData.files.length === 0}
                  className="px-2.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40 min-h-[38px]"
                  title="Ajouter tous les documents du dossier sur le tableau blanc"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Tout importer</span>
                </button>

                <button
                  type="button"
                  onClick={handleCreateZoneForCurrentFolder}
                  disabled={folderData.files.length === 0}
                  className="px-2.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40 min-h-[38px]"
                  title="Créer une zone de regroupement spatial dédiée à ce sous-dossier"
                >
                  <SquareDashed className="w-3.5 h-3.5 shrink-0" />
                  <span>Créer une Zone</span>
                </button>

                <button
                  type="button"
                  onClick={handleCreateMindMapForCurrent}
                  disabled={folderData.files.length === 0}
                  className="px-2.5 py-2 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40 min-h-[38px]"
                  title="Relier les documents du dossier au sous-répertoire dans la carte mentale"
                >
                  <FolderGit2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Arborescence</span>
                </button>

                <button
                  type="button"
                  onClick={handleCreateStoryboardForCurrent}
                  disabled={folderData.files.length === 0}
                  className="px-2.5 py-2 rounded-lg border border-purple-300 bg-white hover:bg-purple-50 text-purple-800 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40 min-h-[38px]"
                  title="Créer un scénario/storyboard dédié à ce sous-dossier"
                >
                  <Clapperboard className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                  <span>Storyboard</span>
                </button>
              </div>
            </div>

            {/* Subfolders Section */}
            {filteredSubfolders.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Folder className="w-3.5 h-3.5 text-amber-500" />
                    <span>Sous-dossiers ({filteredSubfolders.length})</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {filteredSubfolders.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-2.5 bg-white border border-slate-200 hover:border-blue-300 rounded-xl flex items-center justify-between gap-3 group transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handleEnterSubfolder(sub.id, sub.name)}
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                      >
                        <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                          <FolderOpen className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 group-hover:text-blue-600 truncate">
                            {sub.name}
                          </div>
                          {sub.modifiedTime && (
                            <div className="text-[10px] text-slate-400">
                              Modifié {formatShortDate(sub.modifiedTime)}
                            </div>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEnterSubfolder(sub.id, sub.name)}
                          className="px-2 py-1 rounded bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-[11px] font-medium transition-colors"
                        >
                          Explorer →
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAddSingle(sub)}
                          title="Ajouter ce sous-dossier comme fiche sur le tableau"
                          className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Documents Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-500" />
                  <span>Documents ({filteredFiles.length})</span>
                </span>

                {filteredFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectAllFiltered}
                    className="text-[11px] font-medium text-blue-600 hover:text-blue-800 flex items-center gap-1"
                  >
                    {selectedFileIds.size === filteredFiles.length ? (
                      <>
                        <CheckSquare className="w-3 h-3" />
                        <span>Tout désélectionner</span>
                      </>
                    ) : (
                      <>
                        <Square className="w-3 h-3" />
                        <span>Tout sélectionner</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {filteredFiles.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 border border-dashed border-slate-200 rounded-xl">
                  Aucun document ne correspond dans ce sous-répertoire.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredFiles.map((file) => {
                    const isOnBoard = existingIdSet.has(file.id);
                    const isSelected = selectedFileIds.has(file.id);

                    return (
                      <div
                        key={file.id}
                        className={`p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2.5 ${
                          isSelected
                            ? 'bg-blue-50/70 border-blue-300'
                            : isOnBoard
                            ? 'bg-white border-slate-200'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {/* Checkbox for batch selection */}
                        <button
                          type="button"
                          onClick={() => toggleSelectFile(file.id)}
                          className="p-0.5 text-slate-400 hover:text-blue-600 shrink-0"
                          title={isSelected ? 'Désélectionner' : 'Sélectionner'}
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>

                        {/* Thumbnail or icon */}
                        <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center overflow-hidden shrink-0">
                          {file.thumbnailLink ? (
                            <img
                              src={file.thumbnailLink}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            renderItemIcon(file.mimeType)
                          )}
                        </div>

                        {/* File Details */}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {file.name}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                            {file.size && <span>{formatFileSize(file.size)}</span>}
                            {file.size && file.modifiedTime && <span>·</span>}
                            {file.modifiedTime && (
                              <span>{formatShortDate(file.modifiedTime)}</span>
                            )}
                          </div>
                        </div>

                        {/* Action buttons */}
                        <div className="flex items-center gap-1 shrink-0">
                          {isOnBoard ? (
                            <button
                              type="button"
                              onClick={() => onFocusVignette(file.id)}
                              title="Déjà sur le tableau. Cliquez pour localiser la vignette"
                              className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                            >
                              <Check className="w-3 h-3" />
                              <span className="hidden sm:inline">Sur la toile</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAddSingle(file)}
                              title="Ajouter au tableau blanc"
                              className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Ajouter</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onPreviewItem(file)}
                            title="Aperçu du document"
                            className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* RECURSIVE SCAN TAB VIEW */}
        {!isLoading && activeTab === 'recursive' && (
          <div className="space-y-3">
            {isDeepScanning && (
              <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-2">
                <RefreshCw className="w-6 h-6 text-purple-600 animate-spin" />
                <div className="text-xs font-medium">
                  Scan récursif de toute l'arborescence en cours...
                </div>
              </div>
            )}

            {!isDeepScanning && deepData && (
              <>
                <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-purple-900">
                      Arborescence globale ({deepData.foldersCount} sous-dossiers)
                    </span>
                    <span className="font-mono text-purple-700 font-semibold tabular-nums">
                      {deepData.filesCount} documents
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRunDeepScan}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-purple-300 text-purple-800 hover:bg-purple-100/70 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Re-scanner
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const notOnBoard = deepData.flatFiles.filter(
                          (f) => !existingIdSet.has(f.id)
                        );
                        if (notOnBoard.length === 0) {
                          showNotice('Tous les documents sont déjà sur le tableau.');
                          return;
                        }
                        onAddMultipleVignettes(notOnBoard, selectedLayerId);
                        showNotice(`${notOnBoard.length} documents importés.`);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Download className="w-3 h-3" />
                      Tout importer ({deepData.filesCount})
                    </button>
                  </div>
                </div>

                {/* Subfolder Jump List */}
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700">
                    Sous-dossiers découverts ({deepData.allFolders.length}) :
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {deepData.allFolders.map((fol) => (
                      <button
                        key={fol.id}
                        type="button"
                        onClick={() => {
                          setActiveTab('browse');
                          setBreadcrumbs([
                            { id: rootFolderId, name: rootFolderName },
                            ...(fol.id !== rootFolderId
                              ? [{ id: fol.id, name: fol.name }]
                              : []),
                          ]);
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs flex items-center gap-1 transition-colors"
                      >
                        <Folder className="w-3 h-3 text-amber-500" />
                        <span className="truncate max-w-[140px]">{fol.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Flat list of all files across subfolders */}
                <div className="space-y-1.5 pt-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Tous les documents ({filteredDeepFiles.length})</span>
                    {filteredDeepFiles.length > 0 && (
                      <button
                        type="button"
                        onClick={handleSelectAllFiltered}
                        className="text-[11px] font-medium text-blue-600 hover:text-blue-800"
                      >
                        {selectedFileIds.size === filteredDeepFiles.length
                          ? 'Désélectionner tout'
                          : 'Sélectionner tout'}
                      </button>
                    )}
                  </div>

                  {filteredDeepFiles.map((file) => {
                    const isOnBoard = existingIdSet.has(file.id);
                    const isSelected = selectedFileIds.has(file.id);

                    return (
                      <div
                        key={file.id}
                        className={`p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2.5 ${
                          isSelected
                            ? 'bg-blue-50/70 border-blue-300'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSelectFile(file.id)}
                          className="p-0.5 text-slate-400 hover:text-blue-600 shrink-0"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>

                        <div className="w-7 h-7 rounded bg-slate-100 flex items-center justify-center overflow-hidden shrink-0">
                          {file.thumbnailLink ? (
                            <img
                              src={file.thumbnailLink}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            renderItemIcon(file.mimeType)
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {file.name}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              📁 {file.parentFolderName}
                            </span>
                            {file.size && <span>{formatFileSize(file.size)}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isOnBoard ? (
                            <button
                              type="button"
                              onClick={() => onFocusVignette(file.id)}
                              className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                            >
                              ✓ Sur toile
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAddSingle(file)}
                              className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                            >
                              + Ajouter
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Sticky Bottom Actions Bar when items are checked */}
      {selectedFileIds.size > 0 && (
        <div className="p-3 bg-slate-900 text-white border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs">
            <span className="font-bold tabular-nums">{selectedFileIds.size}</span> sélectionné(s)
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddSelected}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ajouter au tableau</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFileIds(new Set())}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
