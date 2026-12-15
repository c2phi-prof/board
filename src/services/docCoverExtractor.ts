import JSZip from 'jszip';
import { DriveAuthExpiredError } from './googleDrive';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024; // 25 MB safety cap
const MIN_EMBEDDED_IMAGE_BYTES = 1400; // skip 1x1 pixels & tiny bullet icons

const IDB_NAME = 'driveboard_doc_covers_v1';
const IDB_STORE = 'covers';

export type DocCoverSource = 'embedded-image' | 'doc-thumbnail' | 'rendered-page';

export interface ExtractedDocCover {
  url: string;
  source: DocCoverSource;
}

interface StoredCoverRecord {
  cacheKey: string;
  fileId: string;
  modifiedTime: string;
  source: DocCoverSource;
  blob?: Blob;
  remoteUrl?: string;
  updatedAt: number;
}

const memoryCache = new Map<string, ExtractedDocCover | null>();
const inFlightCache = new Map<string, Promise<ExtractedDocCover | null>>();

function buildCacheKey(fileId: string, modifiedTime?: string): string {
  return `${fileId}::${modifiedTime || 'latest'}`;
}

function getExtension(name?: string): string {
  if (!name) return '';
  const idx = name.lastIndexOf('.');
  if (idx === -1) return '';
  return name.slice(idx + 1).toLowerCase();
}

export function isGoogleDocMime(mimeType: string): boolean {
  return mimeType === 'application/vnd.google-apps.document';
}

export function isDocxFile(mimeType: string, name?: string): boolean {
  return (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/vnd.ms-word.document.macroenabled.12' ||
    getExtension(name) === 'docx'
  );
}

export function isLegacyDocFile(mimeType: string, name?: string): boolean {
  return (
    mimeType === 'application/msword' ||
    mimeType === 'application/doc' ||
    mimeType === 'application/vnd.ms-word' ||
    getExtension(name) === 'doc'
  );
}

export function isOdtFile(mimeType: string, name?: string): boolean {
  return (
    mimeType === 'application/vnd.oasis.opendocument.text' ||
    getExtension(name) === 'odt'
  );
}

export function isPptxFile(mimeType: string, name?: string): boolean {
  return (
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    getExtension(name) === 'pptx'
  );
}

/**
 * Returns true if this Drive file is a document format from which we can extract a cover image
 * (Google Docs, Word .docx / .doc, OpenDocument .odt, PowerPoint .pptx).
 */
export function isDocCoverExtractable(mimeType: string, name?: string): boolean {
  if (!mimeType && !name) return false;
  return (
    isGoogleDocMime(mimeType) ||
    isDocxFile(mimeType, name) ||
    isLegacyDocFile(mimeType, name) ||
    isOdtFile(mimeType, name) ||
    isPptxFile(mimeType, name)
  );
}

function guessImageMimeFromPath(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return null;
}

function bytesToBlob(bytes: Uint8Array, mime: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: mime });
}

// --- Lightweight IndexedDB cache so extracted covers persist across reloads without filling localStorage ---

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCoverDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'cacheKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function readCoverFromIdb(cacheKey: string): Promise<StoredCoverRecord | null> {
  const db = await openCoverDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(cacheKey);
      req.onsuccess = () => resolve((req.result as StoredCoverRecord) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCoverToIdb(record: StoredCoverRecord): Promise<void> {
  const db = await openCoverDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getMemoryCachedDocCover(
  fileId: string,
  modifiedTime?: string
): ExtractedDocCover | null | undefined {
  return memoryCache.get(buildCacheKey(fileId, modifiedTime));
}

// --- Authenticated Drive fetch helpers ---

async function fetchDriveArrayBuffer(
  url: string,
  accessToken: string
): Promise<ArrayBuffer | null> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (response.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!response.ok) return null;

  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const len = parseInt(contentLengthHeader, 10);
    if (!Number.isNaN(len) && len > MAX_DOWNLOAD_BYTES) {
      return null;
    }
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_DOWNLOAD_BYTES) {
    return null;
  }
  return buffer;
}

async function fetchDriveText(url: string, accessToken: string): Promise<string | null> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (response.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!response.ok) return null;
  return response.text();
}

// --- Render crisp first-page cover image from real document HTML text when no embedded image exists ---

function renderTextCoverCanvasBlob(docTitle: string, htmlContent: string): Promise<Blob | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);

  try {
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(htmlContent, 'text/html');
    // Remove style/script noise
    parsedDoc.querySelectorAll('style,script,head').forEach((el) => el.remove());

    const blocks: Array<{ text: string; isHeading: boolean }> = [];
    const candidates = parsedDoc.querySelectorAll('h1,h2,h3,p,li,div');
    const seenLines = new Set<string>();

    candidates.forEach((node) => {
      if (blocks.length >= 14) return;
      // Skip wrapper divs that contain child blocks
      if (node.tagName === 'DIV' && node.querySelector('p,h1,h2,h3,div')) return;
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length < 2 || seenLines.has(text)) return;
      seenLines.add(text);
      blocks.push({
        text,
        isHeading: /^H[1-3]$/.test(node.tagName),
      });
    });

    if (blocks.length === 0) return Promise.resolve(null);

    const width = 496;
    const height = 420;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Promise.resolve(null);

    // Subtle warm paper background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    // Top document header accent strip
    ctx.fillStyle = '#2563EB';
    ctx.fillRect(0, 0, width, 8);

    // Subtle page border sheen
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 8, width, 54);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 62, width, 1);

    // Document badge + title
    ctx.fillStyle = '#1D4ED8';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('DOC', 28, 30);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 18px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    const cleanTitle = docTitle.replace(/\.[^.]+$/, '');
    const truncatedTitle =
      cleanTitle.length > 36 ? `${cleanTitle.slice(0, 35)}…` : cleanTitle;
    ctx.fillText(truncatedTitle, 28, 50);

    let y = 92;
    const maxW = width - 56;

    const wrapAndDraw = (text: string, font: string, color: string, lineHeight: number, maxLines: number) => {
      ctx.font = font;
      ctx.fillStyle = color;
      const words = text.split(' ');
      let line = '';
      let drawnLines = 0;

      for (let i = 0; i < words.length; i++) {
        const testLine = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(testLine).width > maxW && line) {
          ctx.fillText(line, 28, y);
          y += lineHeight;
          drawnLines++;
          line = words[i];
          if (drawnLines >= maxLines || y > height - 24) return;
        } else {
          line = testLine;
        }
      }
      if (line && y <= height - 24) {
        ctx.fillText(line, 28, y);
        y += lineHeight;
      }
    };

    for (const block of blocks) {
      if (y > height - 28) break;
      if (block.isHeading) {
        wrapAndDraw(
          block.text,
          '700 16px system-ui, -apple-system, sans-serif',
          '#1E293B',
          22,
          2
        );
        y += 6;
      } else {
        wrapAndDraw(
          block.text,
          '400 13.5px system-ui, -apple-system, sans-serif',
          '#475569',
          20,
          3
        );
        y += 8;
      }
    }

    // Soft bottom fade
    const grad = ctx.createLinearGradient(0, height - 48, 0, height);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, height - 48, width, 48);

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  } catch {
    return Promise.resolve(null);
  }
}

// --- Format-specific cover extractors ---

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) return null;
    const mime = match[1];
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    if (bytes.byteLength < MIN_EMBEDDED_IMAGE_BYTES) return null;
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

/**
 * 1. Extract cover image from a Google Doc (`application/vnd.google-apps.document`):
 *    - Primary: `export?mimeType=application/zip` (HTML + local `images/*` binaries — 100% cookie-free)
 *    - Fallback: `export?mimeType=text/html` (extracts `<img src="...">` or renders crisp page-1 preview)
 */
async function extractFromGoogleDoc(
  accessToken: string,
  fileId: string,
  fileName: string
): Promise<{ blob?: Blob; remoteUrl?: string; source: DocCoverSource } | null> {
  // Try ZIP export first — gives exact document reading order + raw image bytes
  const zipUrl = `${DRIVE_API_BASE}/files/${encodeURIComponent(
    fileId
  )}/export?mimeType=${encodeURIComponent('application/zip')}`;

  let htmlFromZip: string | null = null;
  try {
    const zipBuffer = await fetchDriveArrayBuffer(zipUrl, accessToken);
    if (zipBuffer) {
      const zip = await JSZip.loadAsync(zipBuffer);
      const entryNames = Object.keys(zip.files);

      // Read HTML file to find the first image in reading order
      const htmlPath = entryNames.find((p) => /\.html?$/i.test(p) && !zip.files[p].dir);
      if (htmlPath) {
        htmlFromZip = await zip.files[htmlPath].async('string');
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlFromZip, 'text/html');
        const imgs = Array.from(doc.querySelectorAll('img'));

        for (const img of imgs) {
          const src = (img.getAttribute('src') || '').trim();
          if (!src) continue;

          if (src.startsWith('data:image/')) {
            const blob = dataUrlToBlob(src);
            if (blob) return { blob, source: 'embedded-image' };
            continue;
          }

          // Resolve relative path inside ZIP (e.g. "images/image1.png")
          const normalized = src.replace(/^\.?\//, '');
          const matchedEntry =
            zip.files[normalized] ||
            zip.files[decodeURIComponent(normalized)] ||
            entryNames
              .filter((p) => !zip.files[p].dir && p.endsWith(normalized))
              .map((p) => zip.files[p])[0];

          if (matchedEntry) {
            const mime = guessImageMimeFromPath(matchedEntry.name) || 'image/png';
            const bytes = await matchedEntry.async('uint8array');
            if (bytes.byteLength >= MIN_EMBEDDED_IMAGE_BYTES) {
              return { blob: bytesToBlob(bytes, mime), source: 'embedded-image' };
            }
          }
        }
      }

      // If HTML didn't match a path directly, inspect `images/*` entries directly
      const imageEntries = entryNames
        .filter((p) => !zip.files[p].dir && guessImageMimeFromPath(p) !== null)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

      for (const imgPath of imageEntries) {
        const mime = guessImageMimeFromPath(imgPath) || 'image/png';
        const bytes = await zip.files[imgPath].async('uint8array');
        if (bytes.byteLength >= MIN_EMBEDDED_IMAGE_BYTES) {
          return { blob: bytesToBlob(bytes, mime), source: 'embedded-image' };
        }
      }
    }
  } catch (err) {
    if (err instanceof DriveAuthExpiredError) throw err;
    // Continue to text/html fallback
  }

  // Fallback: text/html export (handles >10MB zips or direct remote image URLs)
  let htmlText = htmlFromZip;
  if (!htmlText) {
    const htmlUrl = `${DRIVE_API_BASE}/files/${encodeURIComponent(
      fileId
    )}/export?mimeType=${encodeURIComponent('text/html')}`;
    htmlText = await fetchDriveText(htmlUrl, accessToken);
  }

  if (htmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');
    const imgs = Array.from(doc.querySelectorAll('img'));

    for (const img of imgs) {
      const src = (img.getAttribute('src') || '').trim();
      if (!src) continue;
      if (src.startsWith('data:image/')) {
        const blob = dataUrlToBlob(src);
        if (blob) return { blob, source: 'embedded-image' };
      } else if (/^https?:\/\//i.test(src)) {
        return { remoteUrl: src, source: 'embedded-image' };
      }
    }

    // No embedded image inside the doc: render crisp page-1 preview from the real doc text
    const renderedBlob = await renderTextCoverCanvasBlob(fileName, htmlText);
    if (renderedBlob) {
      return { blob: renderedBlob, source: 'rendered-page' };
    }
  }

  return null;
}

/**
 * Helper to resolve a relative OOXML target path (e.g. `media/image1.png` relative to `word/`).
 */
function resolveOoxmlTarget(baseDir: string, target: string): string {
  const cleanTarget = target.replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleanTarget.startsWith('../')) {
    return cleanTarget.replace(/^\.\.\//, '');
  }
  return baseDir ? `${baseDir}/${cleanTarget}` : cleanTarget;
}

/**
 * Extract relationship IDs in document reading order from an OOXML XML string (`document.xml`, `header1.xml`, `slide1.xml`).
 */
function extractOoxmlImageRelIds(xml: string): string[] {
  const relIds: string[] = [];
  const seen = new Set<string>();
  const regex = /(?:r:embed|r:id)=["'](rId\d+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const id = match[1];
    if (!seen.has(id)) {
      seen.add(id);
      relIds.push(id);
    }
  }
  return relIds;
}

function parseOoxmlRelsMap(relsXml: string): Map<string, string> {
  const map = new Map<string, string>();
  const relTagRegex = /<Relationship\b[^>]*>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = relTagRegex.exec(relsXml)) !== null) {
    const tag = tagMatch[0];
    const idMatch = tag.match(/\bId=["']([^"']+)["']/i);
    const targetMatch = tag.match(/\bTarget=["']([^"']+)["']/i);
    if (idMatch && targetMatch) {
      map.set(idMatch[1], targetMatch[1]);
    }
  }
  return map;
}

/**
 * 2. Extract cover image from a Word `.docx` file via authenticated Drive `?alt=media`.
 *    Priority: first embedded image in `word/document.xml` -> `word/header1.xml` -> `docProps/thumbnail.*` -> `word/media/*`.
 */
async function extractFromDocx(
  accessToken: string,
  fileId: string
): Promise<{ blob: Blob; source: DocCoverSource } | null> {
  const buffer = await fetchDriveArrayBuffer(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  if (!buffer) return null;

  const zip = await JSZip.loadAsync(buffer);

  const tryReadZipImage = async (path: string): Promise<Blob | null> => {
    const entry = zip.files[path];
    if (!entry || entry.dir) return null;
    const mime = guessImageMimeFromPath(entry.name);
    if (!mime) return null;
    const bytes = await entry.async('uint8array');
    if (bytes.byteLength < MIN_EMBEDDED_IMAGE_BYTES) return null;
    return bytesToBlob(bytes, mime);
  };

  // Priority 1: First embedded image in word/document.xml reading order
  const docXmlFile = zip.files['word/document.xml'];
  const docRelsFile = zip.files['word/_rels/document.xml.rels'];
  if (docXmlFile && docRelsFile) {
    const [docXml, relsXml] = await Promise.all([
      docXmlFile.async('string'),
      docRelsFile.async('string'),
    ]);
    const relsMap = parseOoxmlRelsMap(relsXml);
    const relIds = extractOoxmlImageRelIds(docXml);
    for (const rId of relIds) {
      const target = relsMap.get(rId);
      if (!target) continue;
      const fullPath = resolveOoxmlTarget('word', target);
      const blob = await tryReadZipImage(fullPath);
      if (blob) return { blob, source: 'embedded-image' };
    }
  }

  // Priority 2: Cover image inside first-page header (word/header1.xml)
  const headerXmlFile = zip.files['word/header1.xml'];
  const headerRelsFile = zip.files['word/_rels/header1.xml.rels'];
  if (headerXmlFile && headerRelsFile) {
    const [headerXml, relsXml] = await Promise.all([
      headerXmlFile.async('string'),
      headerRelsFile.async('string'),
    ]);
    const relsMap = parseOoxmlRelsMap(relsXml);
    const relIds = extractOoxmlImageRelIds(headerXml);
    for (const rId of relIds) {
      const target = relsMap.get(rId);
      if (!target) continue;
      const fullPath = resolveOoxmlTarget('word', target);
      const blob = await tryReadZipImage(fullPath);
      if (blob) return { blob, source: 'embedded-image' };
    }
  }

  // Priority 3: Word built-in cover thumbnail (docProps/thumbnail.*)
  const entryNames = Object.keys(zip.files);
  const thumbPath = entryNames.find((p) => /^docProps\/thumbnail\.(jpe?g|png|webp)$/i.test(p));
  if (thumbPath) {
    const blob = await tryReadZipImage(thumbPath);
    if (blob) return { blob, source: 'doc-thumbnail' };
  }

  // Priority 4: Any embedded media image inside word/media/*
  const mediaPaths = entryNames
    .filter((p) => p.startsWith('word/media/') && !zip.files[p].dir && guessImageMimeFromPath(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  for (const mediaPath of mediaPaths) {
    const blob = await tryReadZipImage(mediaPath);
    if (blob) return { blob, source: 'embedded-image' };
  }

  return null;
}

/**
 * 3. Extract cover image from OpenDocument `.odt` via authenticated Drive `?alt=media`.
 */
async function extractFromOdt(
  accessToken: string,
  fileId: string
): Promise<{ blob: Blob; source: DocCoverSource } | null> {
  const buffer = await fetchDriveArrayBuffer(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  if (!buffer) return null;

  const zip = await JSZip.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);

  const picturePaths = entryNames
    .filter((p) => p.startsWith('Pictures/') && !zip.files[p].dir && guessImageMimeFromPath(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  for (const picPath of picturePaths) {
    const mime = guessImageMimeFromPath(picPath) || 'image/png';
    const bytes = await zip.files[picPath].async('uint8array');
    if (bytes.byteLength >= MIN_EMBEDDED_IMAGE_BYTES) {
      return { blob: bytesToBlob(bytes, mime), source: 'embedded-image' };
    }
  }

  const thumbEntry = zip.files['Thumbnails/thumbnail.png'];
  if (thumbEntry && !thumbEntry.dir) {
    const bytes = await thumbEntry.async('uint8array');
    if (bytes.byteLength >= MIN_EMBEDDED_IMAGE_BYTES) {
      return { blob: bytesToBlob(bytes, 'image/png'), source: 'doc-thumbnail' };
    }
  }

  return null;
}

/**
 * 4. Extract cover image from PowerPoint `.pptx` via authenticated Drive `?alt=media`.
 */
async function extractFromPptx(
  accessToken: string,
  fileId: string
): Promise<{ blob: Blob; source: DocCoverSource } | null> {
  const buffer = await fetchDriveArrayBuffer(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  if (!buffer) return null;

  const zip = await JSZip.loadAsync(buffer);
  const entryNames = Object.keys(zip.files);

  // Built-in slide 1 cover thumbnail
  const thumbPath = entryNames.find((p) => /^docProps\/thumbnail\.(jpe?g|png|webp)$/i.test(p));
  if (thumbPath) {
    const mime = guessImageMimeFromPath(thumbPath) || 'image/jpeg';
    const bytes = await zip.files[thumbPath].async('uint8array');
    if (bytes.byteLength >= MIN_EMBEDDED_IMAGE_BYTES) {
      return { blob: bytesToBlob(bytes, mime), source: 'doc-thumbnail' };
    }
  }

  // First image on slide 1
  const slide1 = zip.files['ppt/slides/slide1.xml'];
  const slide1Rels = zip.files['ppt/slides/_rels/slide1.xml.rels'];
  if (slide1 && slide1Rels) {
    const [xml, relsXml] = await Promise.all([slide1.async('string'), slide1Rels.async('string')]);
    const relsMap = parseOoxmlRelsMap(relsXml);
    const relIds = extractOoxmlImageRelIds(xml);
    for (const rId of relIds) {
      const target = relsMap.get(rId);
      if (!target) continue;
      const fullPath = target.startsWith('../')
        ? `ppt/${target.replace(/^\.\.\//, '')}`
        : `ppt/slides/${target}`;
      const entry = zip.files[fullPath];
      if (!entry || entry.dir) continue;
      const mime = guessImageMimeFromPath(entry.name);
      if (!mime) continue;
      const bytes = await entry.async('uint8array');
      if (bytes.byteLength >= MIN_EMBEDDED_IMAGE_BYTES) {
        return { blob: bytesToBlob(bytes, mime), source: 'embedded-image' };
      }
    }
  }

  return null;
}

/**
 * 5. Extract embedded PNG or JPEG cover image from legacy binary Word `.doc` (`application/msword`).
 *    Scans the binary buffer cleanly for valid PNG (`89 50 4E 47 ... IEND`) and JPEG (`FF D8 FF ... FF D9`) streams.
 */
function extractEmbeddedImageFromLegacyBinaryDoc(buffer: ArrayBuffer): Blob | null {
  const bytes = new Uint8Array(buffer);
  const len = bytes.length;
  const MIN_LEGACY_BYTES = 2400;

  // Scan for PNG signatures (89 50 4E 47 0D 0A 1A 0A) up to IEND chunk (49 45 4E 44 AE 42 60 82)
  for (let i = 0; i < len - 16; i++) {
    if (
      bytes[i] === 0x89 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x4e &&
      bytes[i + 3] === 0x47 &&
      bytes[i + 4] === 0x0d &&
      bytes[i + 5] === 0x0a &&
      bytes[i + 6] === 0x1a &&
      bytes[i + 7] === 0x0a
    ) {
      // Walk PNG chunks cleanly to locate exact IEND end offset
      let pos = i + 8;
      let validEnd = -1;
      while (pos + 12 <= len) {
        const chunkLen =
          ((bytes[pos] << 24) >>> 0) +
          (bytes[pos + 1] << 16) +
          (bytes[pos + 2] << 8) +
          bytes[pos + 3];
        const isIend =
          bytes[pos + 4] === 0x49 &&
          bytes[pos + 5] === 0x45 &&
          bytes[pos + 6] === 0x4e &&
          bytes[pos + 7] === 0x44;
        const nextPos = pos + 12 + chunkLen;
        if (nextPos > len || chunkLen > 12 * 1024 * 1024) break;
        if (isIend) {
          validEnd = nextPos;
          break;
        }
        pos = nextPos;
      }

      if (validEnd > i && validEnd - i >= MIN_LEGACY_BYTES) {
        return new Blob([bytes.slice(i, validEnd)], { type: 'image/png' });
      }
    }
  }

  // Scan for JPEG signatures (FF D8 FF E0/E1/E2/DB/EE) up to EOI (FF D9)
  for (let i = 0; i < len - 16; i++) {
    if (
      bytes[i] === 0xff &&
      bytes[i + 1] === 0xd8 &&
      bytes[i + 2] === 0xff &&
      (bytes[i + 3] === 0xe0 ||
        bytes[i + 3] === 0xe1 ||
        bytes[i + 3] === 0xe2 ||
        bytes[i + 3] === 0xdb ||
        bytes[i + 3] === 0xee)
    ) {
      // Search for matching EOI (FF D9) within a sensible JPEG window (up to 6 MB)
      const searchLimit = Math.min(len - 1, i + 6 * 1024 * 1024);
      let endIdx = -1;
      for (let j = i + MIN_LEGACY_BYTES; j < searchLimit; j++) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          endIdx = j + 2;
          break;
        }
      }
      if (endIdx > i && endIdx - i >= MIN_LEGACY_BYTES) {
        return new Blob([bytes.slice(i, endIdx)], { type: 'image/jpeg' });
      }
    }
  }

  return null;
}

async function extractFromLegacyDoc(
  accessToken: string,
  fileId: string
): Promise<{ blob: Blob; source: DocCoverSource } | null> {
  const buffer = await fetchDriveArrayBuffer(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );
  if (!buffer) return null;

  // Some files labeled .doc are actually ZIP/DOCX containers underneath (PK\x03\x04)
  const header = new Uint8Array(buffer.slice(0, 4));
  if (header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const mediaPaths = Object.keys(zip.files)
        .filter((p) => !zip.files[p].dir && guessImageMimeFromPath(p))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      for (const p of mediaPaths) {
        const mime = guessImageMimeFromPath(p) || 'image/png';
        const data = await zip.files[p].async('uint8array');
        if (data.byteLength >= MIN_EMBEDDED_IMAGE_BYTES) {
          return { blob: bytesToBlob(data, mime), source: 'embedded-image' };
        }
      }
    } catch {
      // Fall through to OLE2 binary scan
    }
  }

  const blob = extractEmbeddedImageFromLegacyBinaryDoc(buffer);
  if (blob) {
    return { blob, source: 'embedded-image' };
  }
  return null;
}

// --- Public API ---

export interface DocCoverTarget {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  missingInDrive?: boolean;
}

/**
 * Extract the cover image from a Drive document (Google Doc, .docx, .doc, .odt, .pptx)
 * using authenticated Drive API requests (no third-party cookies required).
 */
export async function extractDocCoverImage(
  accessToken: string,
  item: DocCoverTarget,
  options?: { forceRefresh?: boolean }
): Promise<ExtractedDocCover | null> {
  if (!accessToken || !item.id || item.missingInDrive) return null;
  if (!isDocCoverExtractable(item.mimeType, item.name)) return null;

  const cacheKey = buildCacheKey(item.id, item.modifiedTime);
  const forceRefresh = Boolean(options?.forceRefresh);

  if (!forceRefresh) {
    if (memoryCache.has(cacheKey)) {
      return memoryCache.get(cacheKey) ?? null;
    }
    const existingFlight = inFlightCache.get(cacheKey);
    if (existingFlight) return existingFlight;
  }

  const task = (async (): Promise<ExtractedDocCover | null> => {
    // 1. Check persistent IndexedDB cache unless force-refreshing on rescan
    if (!forceRefresh) {
      const cached = await readCoverFromIdb(cacheKey);
      if (cached) {
        const url = cached.blob
          ? URL.createObjectURL(cached.blob)
          : cached.remoteUrl || null;
        if (url) {
          const result: ExtractedDocCover = { url, source: cached.source };
          memoryCache.set(cacheKey, result);
          return result;
        }
      }
    }

    // 2. Extract directly from the Drive document content
    let extracted: { blob?: Blob; remoteUrl?: string; source: DocCoverSource } | null = null;

    if (isGoogleDocMime(item.mimeType)) {
      extracted = await extractFromGoogleDoc(accessToken, item.id, item.name);
    } else if (isDocxFile(item.mimeType, item.name)) {
      extracted = await extractFromDocx(accessToken, item.id);
    } else if (isLegacyDocFile(item.mimeType, item.name)) {
      extracted = await extractFromLegacyDoc(accessToken, item.id);
    } else if (isOdtFile(item.mimeType, item.name)) {
      extracted = await extractFromOdt(accessToken, item.id);
    } else if (isPptxFile(item.mimeType, item.name)) {
      extracted = await extractFromPptx(accessToken, item.id);
    }

    if (!extracted || (!extracted.blob && !extracted.remoteUrl)) {
      memoryCache.set(cacheKey, null);
      return null;
    }

    // Persist in IndexedDB for instant loads on future visits
    await writeCoverToIdb({
      cacheKey,
      fileId: item.id,
      modifiedTime: item.modifiedTime || 'latest',
      source: extracted.source,
      blob: extracted.blob,
      remoteUrl: extracted.remoteUrl,
      updatedAt: Date.now(),
    });

    const url = extracted.blob
      ? URL.createObjectURL(extracted.blob)
      : (extracted.remoteUrl as string);
    const result: ExtractedDocCover = { url, source: extracted.source };

    // Revoke superseded blob URL if force-refreshed
    const prev = memoryCache.get(cacheKey);
    if (prev?.url && prev.url.startsWith('blob:') && prev.url !== url) {
      URL.revokeObjectURL(prev.url);
    }

    memoryCache.set(cacheKey, result);
    return result;
  })();

  inFlightCache.set(cacheKey, task);
  try {
    return await task;
  } catch (err) {
    if (err instanceof DriveAuthExpiredError) throw err;
    return null;
  } finally {
    inFlightCache.delete(cacheKey);
  }
}

/**
 * Extract cover images in bounded parallel batches for a list of Drive document cards.
 */
export async function extractDocCoversBatch(
  accessToken: string,
  items: DocCoverTarget[],
  options?: { forceRefresh?: boolean; concurrency?: number }
): Promise<Map<string, ExtractedDocCover>> {
  const results = new Map<string, ExtractedDocCover>();
  if (!accessToken || items.length === 0) return results;

  const extractable = items.filter(
    (item) => !item.missingInDrive && isDocCoverExtractable(item.mimeType, item.name)
  );
  if (extractable.length === 0) return results;

  const concurrency = options?.concurrency ?? 4;
  for (let i = 0; i < extractable.length; i += concurrency) {
    const batch = extractable.slice(i, i + concurrency);
    const settled = await Promise.all(
      batch.map((item) => extractDocCoverImage(accessToken, item, options))
    );
    settled.forEach((cover, idx) => {
      if (cover) {
        results.set(batch[idx].id, cover);
      }
    });
  }

  return results;
}
