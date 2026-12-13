import {
  DriveFileItem,
  DriveFolderCandidate,
  DriveSourceType,
  PROF_EMAIL,
  TARGET_FOLDER_NAME,
} from '../types/board';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Session Google Drive expirée. Veuillez vous reconnecter.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (response.status === 401) {
    throw new DriveAuthExpiredError();
  }

  if (!response.ok) {
    let errorDetail = `Erreur Google Drive (${response.status})`;
    try {
      const errBody = await response.json();
      if (errBody?.error?.message) {
        errorDetail = errBody.error.message;
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(errorDetail);
  }

  return response.json() as Promise<T>;
}

/**
 * Extract a Google Drive folder ID from either a full Drive URL or a raw folder ID string.
 */
export function extractFolderIdFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Match /folders/{id}
  const folderUrlMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderUrlMatch) return folderUrlMatch[1];

  // Match ?id={id}
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParamMatch) return idParamMatch[1];

  // Raw folder ID
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Fetch metadata for a single Google Drive folder by ID.
 */
export async function getFolderMetadata(
  accessToken: string,
  folderId: string
): Promise<DriveFolderCandidate> {
  const params = new URLSearchParams({
    fields: 'id,name,owners(displayName,emailAddress,me),modifiedTime,shared,webViewLink,mimeType',
    supportsAllDrives: 'true',
  });
  const data = await driveFetch<DriveFolderCandidate & { mimeType?: string }>(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?${params.toString()}`,
    accessToken
  );

  if (data.mimeType && data.mimeType !== 'application/vnd.google-apps.folder') {
    throw new Error("L'identifiant fourni ne correspond pas à un répertoire Google Drive.");
  }

  return data;
}

/**
 * Discover candidate `play` folders for either the user's own Google Drive
 * or `prof.c2phi.fr@gmail.com`'s Google Drive (owned directly or shared with the user).
 */
export async function discoverPlayFolders(
  accessToken: string,
  sourceType: DriveSourceType,
  signedInEmail?: string | null
): Promise<{
  primaryFolder: DriveFolderCandidate | null;
  candidates: DriveFolderCandidate[];
  allVisibleFolders: DriveFolderCandidate[];
}> {
  const fields =
    'files(id,name,owners(displayName,emailAddress,me),modifiedTime,shared,webViewLink)';

  const normalizedSignedIn = (signedInEmail || '').toLowerCase();
  const isSignedInAsProf = normalizedSignedIn === PROF_EMAIL.toLowerCase();

  let query = '';
  if (sourceType === 'my-drive') {
    query = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and 'me' in owners`;
  } else if (sourceType === 'prof-c2phi') {
    if (isSignedInAsProf) {
      query = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and 'me' in owners`;
    } else {
      // Search folders owned by prof.c2phi.fr@gmail.com (shared with current user)
      query = `mimeType = 'application/vnd.google-apps.folder' and trashed = false and '${PROF_EMAIL}' in owners`;
    }
  } else {
    query = `mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  }

  const params = new URLSearchParams({
    q: query,
    fields,
    orderBy: 'modifiedTime desc',
    pageSize: '100',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const primaryRes = await driveFetch<{ files?: DriveFolderCandidate[] }>(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    accessToken
  );

  let folders = primaryRes.files || [];

  // Fallback for prof-c2phi: if owner query returns nothing (e.g. shared via group or secondary owner),
  // check sharedWithMe folders matching "play" or mentioning prof/c2phi.
  if (sourceType === 'prof-c2phi' && folders.length === 0 && !isSignedInAsProf) {
    const sharedParams = new URLSearchParams({
      q: `mimeType = 'application/vnd.google-apps.folder' and trashed = false and sharedWithMe = true`,
      fields,
      orderBy: 'modifiedTime desc',
      pageSize: '100',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    const sharedRes = await driveFetch<{ files?: DriveFolderCandidate[] }>(
      `${DRIVE_API_BASE}/files?${sharedParams.toString()}`,
      accessToken
    );
    folders = sharedRes.files || [];
  }

  const exactPlayMatches = folders.filter(
    (f) => f.name.trim().toLowerCase() === TARGET_FOLDER_NAME
  );
  const partialPlayMatches = folders.filter(
    (f) =>
      f.name.trim().toLowerCase() !== TARGET_FOLDER_NAME &&
      f.name.trim().toLowerCase().includes(TARGET_FOLDER_NAME)
  );

  const candidates = [...exactPlayMatches, ...partialPlayMatches];
  const primaryFolder = candidates[0] || null;

  return {
    primaryFolder,
    candidates,
    allVisibleFolders: folders,
  };
}

/**
 * Scan all live documents inside a given Google Drive folder (up to 200 items).
 */
export async function scanDriveFolder(
  accessToken: string,
  folderId: string
): Promise<DriveFileItem[]> {
  const allFiles: DriveFileItem[] = [];
  let pageToken: string | undefined;

  const fields =
    'nextPageToken,files(id,name,mimeType,thumbnailLink,iconLink,webViewLink,modifiedTime,size,owners(displayName,emailAddress,me),description,hasThumbnail,imageMediaMetadata)';

  // Fetch up to 2 pages (200 files max for clean whiteboard performance)
  for (let page = 0; page < 2; page++) {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields,
      orderBy: 'folder,modifiedTime desc',
      pageSize: '100',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });

    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const res = await driveFetch<{
      files?: DriveFileItem[];
      nextPageToken?: string;
    }>(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);

    if (res.files?.length) {
      allFiles.push(...res.files);
    }

    if (!res.nextPageToken) break;
    pageToken = res.nextPageToken;
  }

  return allFiles;
}

/**
 * Upgrade Google Drive thumbnail URL resolution cleanly (from s220 to s640).
 */
export function getHighResThumbnailUrl(thumbnailLink?: string): string | null {
  if (!thumbnailLink) return null;
  return thumbnailLink.replace(/=s\d+$/, '=s640');
}

/**
 * Fetch an image file directly via authenticated Drive API as a fallback
 * if Google's thumbnailLink is blocked or unavailable.
 */
export async function fetchAuthenticatedImageBlob(
  accessToken: string,
  fileId: string
): Promise<string | null> {
  try {
    const response = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (!response.ok) return null;
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export interface SubdirectoryScanResult {
  folder: DriveFolderCandidate;
  subfolders: DriveFileItem[];
  files: DriveFileItem[];
}

/**
 * Scan a specific sub-directory in Google Drive, separating subfolders from documents.
 */
export async function scanSubdirectoryContents(
  accessToken: string,
  folderId: string
): Promise<SubdirectoryScanResult> {
  const folder = await getFolderMetadata(accessToken, folderId);
  const items = await scanDriveFolder(accessToken, folderId);

  const subfolders: DriveFileItem[] = [];
  const files: DriveFileItem[] = [];

  for (const item of items) {
    if (item.mimeType === 'application/vnd.google-apps.folder') {
      subfolders.push(item);
    } else {
      files.push(item);
    }
  }

  subfolders.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
  files.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));

  return { folder, subfolders, files };
}

export interface DeepScanFolderItem extends DriveFileItem {
  parentFolderId: string;
  parentFolderName: string;
  depth: number;
}

export interface DeepSubdirectoryScanResult {
  rootFolder: DriveFolderCandidate;
  allFolders: DriveFolderCandidate[];
  flatFiles: DeepScanFolderItem[];
  foldersCount: number;
  filesCount: number;
}

/**
 * Recursively scans nested sub-directories starting from a root folder up to maxDepth.
 */
export async function scanRecursiveSubdirectories(
  accessToken: string,
  rootFolderId: string,
  maxDepth = 3
): Promise<DeepSubdirectoryScanResult> {
  const rootMeta = await getFolderMetadata(accessToken, rootFolderId);
  const allFolders: DriveFolderCandidate[] = [rootMeta];
  const flatFiles: DeepScanFolderItem[] = [];
  const visited = new Set<string>();

  async function traverse(currentId: string, currentName: string, depth: number) {
    if (depth > maxDepth || visited.has(currentId)) return;
    visited.add(currentId);

    const items = await scanDriveFolder(accessToken, currentId);
    const subfolders: DriveFileItem[] = [];

    for (const item of items) {
      if (item.mimeType === 'application/vnd.google-apps.folder') {
        subfolders.push(item);
        allFolders.push({
          id: item.id,
          name: item.name,
          owners: item.owners,
          modifiedTime: item.modifiedTime,
          webViewLink: item.webViewLink,
        });
      } else {
        flatFiles.push({
          ...item,
          parentFolderId: currentId,
          parentFolderName: currentName,
          depth,
        });
      }
    }

    for (const sub of subfolders) {
      await traverse(sub.id, sub.name, depth + 1);
    }
  }

  await traverse(rootFolderId, rootMeta.name, 0);

  return {
    rootFolder: rootMeta,
    allFolders,
    flatFiles,
    foldersCount: allFolders.length,
    filesCount: flatFiles.length,
  };
}
