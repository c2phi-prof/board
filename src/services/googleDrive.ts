import {
  DRIVE_CONFIG_FILENAME,
  DriveFileItem,
  DriveFolderCandidate,
  DriveSourceType,
  PROF_EMAIL,
  TARGET_FOLDER_NAME,
} from '../types/board';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Session Google Drive expirée. Veuillez vous reconnecter.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveInsufficientScopeError extends Error {
  constructor(
    message = "Autorisation d'écriture Google Drive requise pour enregistrer le fichier JSON dans le répertoire en ligne."
  ) {
    super(message);
    this.name = 'DriveInsufficientScopeError';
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
  folderId: string,
  options?: { includeConfigFile?: boolean }
): Promise<DriveFileItem[]> {
  const allFiles: DriveFileItem[] = [];
  let pageToken: string | undefined;

  const fields =
    'nextPageToken,files(id,name,mimeType,thumbnailLink,iconLink,webViewLink,modifiedTime,size,owners(displayName,emailAddress,me),description,hasThumbnail,imageMediaMetadata)';

  // Fetch up to 5 pages (500 files max for clean whiteboard performance)
  for (let page = 0; page < 5; page++) {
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

  if (options?.includeConfigFile) {
    return allFiles;
  }

  const configNameLower = DRIVE_CONFIG_FILENAME.toLowerCase();
  return allFiles.filter((file) => file.name.trim().toLowerCase() !== configNameLower);
}

export interface DriveFileMetadataResult extends DriveFileItem {
  trashed?: boolean;
}

/**
 * Fetch fresh metadata (including live thumbnailLink / cover image) for a single Google Drive file ID.
 * Returns null if the file is inaccessible or not found (403/404), while propagating auth expiry (401).
 */
export async function getDriveFileMetadata(
  accessToken: string,
  fileId: string
): Promise<DriveFileMetadataResult | null> {
  if (!fileId || !fileId.trim()) return null;
  const params = new URLSearchParams({
    fields:
      'id,name,mimeType,thumbnailLink,iconLink,webViewLink,modifiedTime,size,owners(displayName,emailAddress,me),description,hasThumbnail,imageMediaMetadata,trashed',
    supportsAllDrives: 'true',
  });

  const response = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (response.status === 401) {
    throw new DriveAuthExpiredError();
  }

  if (response.status === 404 || response.status === 403 || response.status === 400) {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as DriveFileMetadataResult;
}

/**
 * Extract a Google Drive file ID from a webViewLink or Drive URL if needed.
 */
export function extractDriveFileIdFromUrl(url?: string): string | null {
  if (!url) return null;
  const fileMatch = url.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch) return fileMatch[1];
  const folderMatch = url.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];
  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idMatch) return idMatch[1];
  return null;
}

/**
 * Canonical Google Drive cover thumbnail URL strictly tied to a specific Drive document ID.
 */
export function getDriveCoverThumbnailUrl(fileId: string, width = 640): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${width}`;
}

/**
 * Verify live Drive metadata and cover images (`thumbnailLink`) for:
 * 1. All files discovered in the root folder scan (re-querying individual metadata for non-folder
 *    files missing a thumbnailLink in the list response), and
 * 2. All existing cards on the whiteboard not present in the root listing (e.g. subdirectory cards
 *    or cards imported from a JSON backup).
 */
export async function verifyDriveFilesCoverMetadata(
  accessToken: string,
  rootFiles: DriveFileItem[],
  cardIdsToVerify: Array<{ id: string; mimeType?: string }>
): Promise<Map<string, DriveFileMetadataResult>> {
  const verifiedMap = new Map<string, DriveFileMetadataResult>();
  const idsNeedingDirectLookup: string[] = [];
  const queuedSet = new Set<string>();

  for (const file of rootFiles) {
    verifiedMap.set(file.id, { ...file, trashed: false });
    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
    if (!isFolder && !file.thumbnailLink && !queuedSet.has(file.id)) {
      queuedSet.add(file.id);
      idsNeedingDirectLookup.push(file.id);
    }
  }

  for (const card of cardIdsToVerify) {
    if (!card.id) continue;
    const inRoot = verifiedMap.get(card.id);
    const isFolder = (inRoot?.mimeType || card.mimeType) === 'application/vnd.google-apps.folder';
    if ((!inRoot || (!isFolder && !inRoot.thumbnailLink)) && !queuedSet.has(card.id)) {
      queuedSet.add(card.id);
      idsNeedingDirectLookup.push(card.id);
    }
  }

  // Query individual file metadata in bounded concurrent batches so rescans stay fast & reliable
  const CONCURRENCY = 6;
  for (let i = 0; i < idsNeedingDirectLookup.length; i += CONCURRENCY) {
    const batch = idsNeedingDirectLookup.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((id) => getDriveFileMetadata(accessToken, id))
    );
    results.forEach((meta, idx) => {
      const targetId = batch[idx];
      if (meta) {
        verifiedMap.set(targetId, meta);
      }
    });
  }

  return verifiedMap;
}

/**
 * Upgrade Google Drive thumbnail URL resolution cleanly (from s220 to s640).
 */
export function getHighResThumbnailUrl(thumbnailLink?: string): string | null {
  if (!thumbnailLink) return null;
  if (/=s\d+(-[a-z]+)?$/i.test(thumbnailLink)) {
    return thumbnailLink.replace(/=s\d+(-[a-z]+)?$/i, '=s640');
  }
  if (/([?&]sz=)s\d+/i.test(thumbnailLink)) {
    return thumbnailLink.replace(/([?&]sz=)s\d+/i, '$1s640');
  }
  return thumbnailLink;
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

export interface DriveConfigFileMeta {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

/**
 * Locate the dedicated JSON parameters & board configuration file inside the target Drive folder.
 */
export async function findDriveConfigFile(
  accessToken: string,
  folderId: string,
  fileName = DRIVE_CONFIG_FILENAME
): Promise<DriveConfigFileMeta | null> {
  const escapedName = fileName.replace(/'/g, "\\'");
  const params = new URLSearchParams({
    q: `'${folderId}' in parents and name = '${escapedName}' and trashed = false`,
    fields: 'files(id,name,modifiedTime,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '5',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await driveFetch<{ files?: DriveConfigFileMeta[] }>(
    `${DRIVE_API_BASE}/files?${params.toString()}`,
    accessToken
  );

  return res.files && res.files.length > 0 ? res.files[0] : null;
}

/**
 * Download and return the raw JSON text of `driveboard-parametres.json` from the online Drive folder.
 */
export async function loadDriveConfigJson(
  accessToken: string,
  folderId: string,
  fileName = DRIVE_CONFIG_FILENAME
): Promise<{ meta: DriveConfigFileMeta; rawText: string } | null> {
  const meta = await findDriveConfigFile(accessToken, folderId, fileName);
  if (!meta) return null;

  const response = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(meta.id)}?alt=media&supportsAllDrives=true`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (response.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Impossible de lire ${fileName} sur Google Drive (${response.status}).`);
  }

  const rawText = await response.text();
  return { meta, rawText };
}

function parseDriveWriteError(status: number, bodyText: string): Error {
  if (status === 401) {
    return new DriveAuthExpiredError();
  }
  if (status === 403) {
    const lower = bodyText.toLowerCase();
    if (
      lower.includes('insufficient') ||
      lower.includes('scope') ||
      lower.includes('permission') ||
      lower.includes('forbidden')
    ) {
      return new DriveInsufficientScopeError();
    }
    return new DriveInsufficientScopeError();
  }
  try {
    const parsed = JSON.parse(bodyText);
    if (parsed?.error?.message) {
      return new Error(parsed.error.message);
    }
  } catch {
    // ignore JSON parse error
  }
  return new Error(`Erreur lors de l'enregistrement sur Google Drive (${status}).`);
}

/**
 * Create or update `driveboard-parametres.json` directly inside the user's online Google Drive folder.
 * Uses PATCH media upload when the file already exists, or POST multipart upload when creating it.
 */
export async function saveDriveConfigJson(
  accessToken: string,
  folderId: string,
  jsonContent: string,
  existingFileId?: string | null,
  fileName = DRIVE_CONFIG_FILENAME
): Promise<DriveConfigFileMeta> {
  const fields = 'id,name,modifiedTime,webViewLink';
  let targetFileId = existingFileId || null;

  if (!targetFileId) {
    const existing = await findDriveConfigFile(accessToken, folderId, fileName);
    if (existing) {
      targetFileId = existing.id;
    }
  }

  // 1. Update existing JSON file in place
  if (targetFileId) {
    const patchRes = await fetch(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(
        targetFileId
      )}?uploadType=media&supportsAllDrives=true&fields=${encodeURIComponent(fields)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonContent,
      }
    );

    if (patchRes.ok) {
      return (await patchRes.json()) as DriveConfigFileMeta;
    }

    if (patchRes.status !== 404) {
      const errText = await patchRes.text().catch(() => '');
      throw parseDriveWriteError(patchRes.status, errText);
    }
    // If 404 (file was manually deleted in Drive), fall through and recreate it cleanly
  }

  // 2. Create new JSON file inside target folder via multipart/related upload
  const boundary = `driveboard_json_${Date.now().toString(36)}`;
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: [folderId],
    description:
      'Paramètres et configuration DriveBoard sauvegardés automatiquement (disposition, liens, calques, storyboards).',
  };

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    jsonContent,
    `--${boundary}--`,
  ].join('\r\n');

  const createRes = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&supportsAllDrives=true&fields=${encodeURIComponent(
      fields
    )}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw parseDriveWriteError(createRes.status, errText);
  }

  return (await createRes.json()) as DriveConfigFileMeta;
}
