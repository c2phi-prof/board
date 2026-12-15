export type DriveSourceType = 'exclusive-folder' | 'my-drive' | 'prof-c2phi' | 'custom';

export const TARGET_FOLDER_ID = '1ky9XPmYAvkPB_EHrp5Eo_hq0Xqk9cKs4';
export const TARGET_FOLDER_URL =
  'https://drive.google.com/drive/folders/1ky9XPmYAvkPB_EHrp5Eo_hq0Xqk9cKs4?usp=sharing';
export const TARGET_ACCOUNT_EMAIL = 'emmanuel.malfait@gmail.com';
export const TARGET_FOLDER_NAME = 'play';
export const PROF_EMAIL = 'prof.c2phi.fr@gmail.com';
export const DRIVE_CONFIG_FILENAME = 'driveboard-parametres.json';

export interface DriveOwner {
  displayName?: string;
  emailAddress?: string;
  photoLink?: string;
  me?: boolean;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
  iconLink?: string;
  webViewLink?: string;
  modifiedTime?: string;
  size?: string;
  owners?: DriveOwner[];
  description?: string;
  hasThumbnail?: boolean;
  imageMediaMetadata?: {
    width?: number;
    height?: number;
  };
}

export interface DriveFolderCandidate {
  id: string;
  name: string;
  owners?: DriveOwner[];
  modifiedTime?: string;
  shared?: boolean;
  webViewLink?: string;
}

export type CardAccent = 'neutral' | 'cobalt' | 'emerald' | 'amber' | 'coral' | 'slate';

export interface VignetteItem {
  id: string; // Google Drive file ID
  name: string;
  mimeType: string;
  thumbnailLink?: string;
  webViewLink?: string;
  modifiedTime?: string;
  size?: string;
  ownerEmail?: string;
  ownerName?: string;
  // Spatial transform on whiteboard
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  // User annotations & controls
  note: string;
  accent: CardAccent;
  locked: boolean;
  // Calque
  layerId?: string;
  // Sync state against live Drive folder
  missingInDrive?: boolean;
  addedAt: number;
}

export interface BoardZone {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  accent: CardAccent;
  zIndex: number;
  layerId?: string;
}

export interface BoardSticky {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  accent: CardAccent;
  zIndex: number;
  layerId?: string;
}

export type RelationshipType = 'subordinate' | 'reciprocal';

export interface BoardLink {
  id: string;
  fromId: string; // ID source (vignette, zone, sticky)
  toId: string;   // ID cible (vignette, zone, sticky)
  type: RelationshipType; // 'subordinate' (hiérarchique / descendant ➔) ou 'reciprocal' (mutuel / pair ↔)
  label?: string; // Intitulé de la relation
  color?: string; // Couleur personnalisée du lien
  style?: 'curved' | 'straight' | 'step';
  layerId?: string;
  createdAt?: number;
}

export interface BoardLayer {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  locked: boolean;
  order: number;
}

export const DEFAULT_LAYER: BoardLayer = {
  id: 'layer_default',
  name: 'Calque Principal',
  color: '#2563EB',
  visible: true,
  locked: false,
  order: 0,
};

export interface StoryboardScene {
  id: string;
  title: string;
  description?: string;
  // Sélection d'éléments et de liens inclus dans cette étape du scénario
  itemIds: string[];
  linkIds: string[];
  // Calques actifs lors de cette scène (tous si vide ou omis)
  activeLayerIds?: string[];
  // Cadrage caméra / viewport pour cette étape
  viewport?: ViewportState;
  durationSec?: number;
  order: number;
}

export interface Storyboard {
  id: string;
  title: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  scenes: StoryboardScene[];
}

export interface StoryboardExportFile {
  format: 'driveboard-storyboard-bundle';
  version: number;
  exportedAt: number;
  storyboards: Storyboard[];
  layers?: BoardLayer[];
}

export interface BoardSnapshotState {
  vignettes: VignetteItem[];
  zones: BoardZone[];
  stickies: BoardSticky[];
  links: BoardLink[];
  layers: BoardLayer[];
  storyboards: Storyboard[];
  activeStoryboardId?: string | null;
  dismissedFileIds?: string[];
}

export type HistoryCategory =
  | 'scan'
  | 'move'
  | 'transform'
  | 'annotate'
  | 'layout'
  | 'element'
  | 'link'
  | 'layer'
  | 'storyboard'
  | 'restore'
  | 'import';

export interface HistoryEntry {
  id: string;
  timestamp: number;
  actionLabel: string;
  category: HistoryCategory;
  details?: string;
  milestoneName?: string;
  vignetteCount: number;
  state: BoardSnapshotState;
}

export interface BoardStorageRecord {
  sourceKey: string;
  sourceType: DriveSourceType;
  folderId: string | null;
  folderName: string;
  folderOwner?: string;
  lastScanAt: number | null;
  history: HistoryEntry[];
  headIndex: number; // Latest live index in history
}

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}
