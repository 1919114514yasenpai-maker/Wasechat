/**
 * Client-Side HD Image Restoration & Local Original Cache Engine
 *
 * 1) Local HD Original Cache (IndexedDB):
 *    When the user picks an image on this device, a crisp high-res version (up to 1920px, q=0.92)
 *    is stored in IndexedDB keyed by a fast fingerprint of the compressed Firestore payload.
 *    If the same compressed image is opened on this device, the literal original HD version is restored.
 *
 * 2) On-Device Super-Resolution & JPEG Artifact Restoration (Canvas DSP):
 *    For ANY compressed image (including images received from other users), runs a fast,
 *    100% client-side multi-stage pipeline:
 *      - Staged high-quality 2x upscaling (capped at 1600px max edge for smooth mobile performance)
 *      - Adaptive edge-preserving JPEG deblocking & chroma denoise (smooths flat 8x8 blocks without blurring edges)
 *      - Luminance-only adaptive unsharp masking (recovers text/line crispness without RGB color halos)
 *      - Gentle micro-contrast & vibrance restoration
 */

export type RestoreLevel = 'standard' | 'ultra';

export interface RestoredImageResult {
  url: string;
  originalWidth: number;
  originalHeight: number;
  restoredWidth: number;
  restoredHeight: number;
  source: 'local-original' | 'on-device-sr';
  level: RestoreLevel;
  elapsedMs: number;
}

const DB_NAME = 'wasechat_hd_cache_v1';
const STORE_NAME = 'hd_images';
const MAX_CACHED_ITEMS = 50;
const MAX_MEMORY_CACHE_ITEMS = 24;

// In-memory cache of restored Blob URLs keyed by `${fingerprint}:${level}` (bounded LRU)
const restoredMemoryCache = new Map<string, RestoredImageResult>();

function setRestoredMemoryCache(key: string, value: RestoredImageResult): void {
  if (restoredMemoryCache.has(key)) {
    const prev = restoredMemoryCache.get(key);
    restoredMemoryCache.delete(key);
    if (prev && prev.url !== value.url && prev.url.startsWith('blob:')) {
      try { URL.revokeObjectURL(prev.url); } catch {}
    }
  }
  restoredMemoryCache.set(key, value);
  while (restoredMemoryCache.size > MAX_MEMORY_CACHE_ITEMS) {
    const oldest = restoredMemoryCache.entries().next().value;
    if (!oldest) break;
    const [oldKey, oldVal] = oldest;
    restoredMemoryCache.delete(oldKey);
    if (oldVal?.url && oldVal.url.startsWith('blob:')) {
      try { URL.revokeObjectURL(oldVal.url); } catch {}
    }
  }
}

/** Fast deterministic FNV-1a-based fingerprint for any data URL or URL string */
export function computeImageFingerprint(src: string): string {
  const len = src.length;
  const sample =
    len <= 1024
      ? src
      : src.slice(0, 384) +
        src.slice(Math.floor(len / 2) - 192, Math.floor(len / 2) + 192) +
        src.slice(len - 384);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < sample.length; i++) {
    const c = sample.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${len.toString(36)}_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

function openHdCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), 4500);
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'fp' });
          store.createIndex('savedAt', 'savedAt', { unique: false });
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

/**
 * Save a high-resolution version (up to 1920px, JPEG 0.92) into IndexedDB keyed by the
 * compressed image's fingerprint so the original quality can be instantly restored on this device.
 */
export async function saveLocalHdImage(
  compressedDataUrl: string,
  originalDataUrl: string
): Promise<void> {
  if (!compressedDataUrl || !originalDataUrl) return;
  try {
    const fp = computeImageFingerprint(compressedDataUrl);
    const img = await loadHtmlImage(originalDataUrl);
    const maxEdge = 1920;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (!w || !h) return;

    let hdDataUrl = originalDataUrl;
    if (w > maxEdge || h > maxEdge || originalDataUrl.length > 1_800_000) {
      if (w >= h && w > maxEdge) {
        h = Math.round((h * maxEdge) / w);
        w = maxEdge;
      } else if (h > maxEdge) {
        w = Math.round((w * maxEdge) / h);
        h = maxEdge;
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        hdDataUrl = c.toDataURL('image/jpeg', 0.92);
      }
    }

    const db = await openHdCacheDb();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put({ fp, dataUrl: hdDataUrl, width: w, height: h, savedAt: Date.now() });

        // Prune oldest items if over limit
        const countReq = store.count();
        countReq.onsuccess = () => {
          if (countReq.result > MAX_CACHED_ITEMS) {
            const idx = store.index('savedAt');
            let toDelete = countReq.result - MAX_CACHED_ITEMS;
            const cursorReq = idx.openCursor();
            cursorReq.onsuccess = () => {
              const cursor = cursorReq.result;
              if (cursor && toDelete > 0) {
                cursor.delete();
                toDelete--;
                cursor.continue();
              }
            };
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {
    // Non-fatal: cache is best-effort
  }
}

export async function findLocalHdImage(
  compressedDataUrl: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!compressedDataUrl) return null;
  try {
    const fp = computeImageFingerprint(compressedDataUrl);
    const db = await openHdCacheDb();
    if (!db) return null;
    return await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(fp);
        req.onsuccess = () => {
          const rec = req.result;
          if (rec && typeof rec.dataUrl === 'string') {
            resolve({ dataUrl: rec.dataUrl, width: rec.width || 0, height: rec.height || 0 });
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * Multi-stage client-side super-resolution & JPEG restoration:
 * 1) Staged high-quality 2x upscale (capped at 1600px)
 * 2) Edge-preserving bilateral-style JPEG deblocking & chroma denoise
 * 3) Luminance-only adaptive unsharp masking (crisp details without color halos)
 * 4) Subtle micro-contrast & vibrance recovery
 */
export async function restoreImageOnDevice(
  src: string,
  level: RestoreLevel = 'standard'
): Promise<RestoredImageResult> {
  const start = performance.now();
  const fp = computeImageFingerprint(src);
  const cacheKey = `${fp}:${level}`;
  const cached = restoredMemoryCache.get(cacheKey);
  if (cached) {
    // Refresh recency in LRU map
    restoredMemoryCache.delete(cacheKey);
    restoredMemoryCache.set(cacheKey, cached);
    return cached;
  }

  const img = await loadHtmlImage(src);
  const origW = img.naturalWidth || img.width || 1;
  const origH = img.naturalHeight || img.height || 1;

  // 1. Check if we have the literal original HD image cached locally on this device
  const localHd = await findLocalHdImage(src);
  if (localHd && localHd.dataUrl) {
    const result: RestoredImageResult = {
      url: localHd.dataUrl,
      originalWidth: origW,
      originalHeight: origH,
      restoredWidth: localHd.width || origW,
      restoredHeight: localHd.height || origH,
      source: 'local-original',
      level,
      elapsedMs: Math.max(1, Math.round(performance.now() - start)),
    };
    setRestoredMemoryCache(cacheKey, result);
    return result;
  }

  // 2. Compute target super-resolution dimensions (2x upscale, capped at 1600px max edge)
  const MAX_EDGE = level === 'ultra' ? 1680 : 1440;
  let targetW = origW * 2;
  let targetH = origH * 2;
  const maxSide = Math.max(targetW, targetH);
  if (maxSide > MAX_EDGE) {
    const ratio = MAX_EDGE / maxSide;
    targetW = Math.max(origW, Math.round(targetW * ratio));
    targetH = Math.max(origH, Math.round(targetH * ratio));
  }

  // Staged upscale (1.42x -> target) reduces interpolation ringing compared to a single jump
  let stageCanvas = document.createElement('canvas');
  let curW = origW;
  let curH = origH;
  stageCanvas.width = curW;
  stageCanvas.height = curH;
  const initCtx = stageCanvas.getContext('2d');
  if (!initCtx) throw new Error('Canvas context unavailable');
  initCtx.drawImage(img, 0, 0, curW, curH);

  while (curW < targetW || curH < targetH) {
    const nextW = Math.min(targetW, Math.round(curW * 1.45));
    const nextH = Math.min(targetH, Math.round(curH * 1.45));
    const nextCanvas = document.createElement('canvas');
    nextCanvas.width = nextW;
    nextCanvas.height = nextH;
    const nCtx = nextCanvas.getContext('2d');
    if (!nCtx) break;
    nCtx.imageSmoothingEnabled = true;
    nCtx.imageSmoothingQuality = 'high';
    nCtx.drawImage(stageCanvas, 0, 0, nextW, nextH);
    stageCanvas = nextCanvas;
    curW = nextW;
    curH = nextH;
    if (nextW === targetW && nextH === targetH) break;
  }

  const ctx = stageCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const imageData = ctx.getImageData(0, 0, curW, curH);
  const data = imageData.data;
  const totalPixels = curW * curH;

  // Build luminance buffer (BT.709) for edge-aware filtering & luminance-only sharpening
  const lum = new Float32Array(totalPixels);
  for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
    lum[i] = 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2];
  }

  // Stage A: Edge-preserving JPEG deblocking & chroma noise reduction (3x3 adaptive bilateral)
  const deblocked = new Uint8ClampedArray(data.length);
  deblocked.set(data);
  const edgeThreshold = level === 'ultra' ? 22 : 18;
  const chromaBlend = level === 'ultra' ? 0.45 : 0.35;

  for (let y = 1; y < curH - 1; y++) {
    const rowOff = y * curW;
    for (let x = 1; x < curW - 1; x++) {
      const idx = rowOff + x;
      const p = idx * 4;
      const centerY = lum[idx];

      let sumR = data[p] * 2;
      let sumG = data[p + 1] * 2;
      let sumB = data[p + 2] * 2;
      let wSum = 2;

      // 4-connected neighbors for fast, edge-preserving smoothing
      const nIdx0 = idx - 1;
      const nIdx1 = idx + 1;
      const nIdx2 = idx - curW;
      const nIdx3 = idx + curW;

      const d0 = Math.abs(lum[nIdx0] - centerY);
      if (d0 < edgeThreshold) {
        const w = 1 - d0 / edgeThreshold;
        const np = nIdx0 * 4;
        sumR += data[np] * w;
        sumG += data[np + 1] * w;
        sumB += data[np + 2] * w;
        wSum += w;
      }
      const d1 = Math.abs(lum[nIdx1] - centerY);
      if (d1 < edgeThreshold) {
        const w = 1 - d1 / edgeThreshold;
        const np = nIdx1 * 4;
        sumR += data[np] * w;
        sumG += data[np + 1] * w;
        sumB += data[np + 2] * w;
        wSum += w;
      }
      const d2 = Math.abs(lum[nIdx2] - centerY);
      if (d2 < edgeThreshold) {
        const w = 1 - d2 / edgeThreshold;
        const np = nIdx2 * 4;
        sumR += data[np] * w;
        sumG += data[np + 1] * w;
        sumB += data[np + 2] * w;
        wSum += w;
      }
      const d3 = Math.abs(lum[nIdx3] - centerY);
      if (d3 < edgeThreshold) {
        const w = 1 - d3 / edgeThreshold;
        const np = nIdx3 * 4;
        sumR += data[np] * w;
        sumG += data[np + 1] * w;
        sumB += data[np + 2] * w;
        wSum += w;
      }

      const avgR = sumR / wSum;
      const avgG = sumG / wSum;
      const avgB = sumB / wSum;

      deblocked[p] = clampByte(data[p] * (1 - chromaBlend) + avgR * chromaBlend);
      deblocked[p + 1] = clampByte(data[p + 1] * (1 - chromaBlend) + avgG * chromaBlend);
      deblocked[p + 2] = clampByte(data[p + 2] * (1 - chromaBlend) + avgB * chromaBlend);
    }
  }

  // Recompute luminance on deblocked image for clean unsharp masking
  for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
    lum[i] = 0.2126 * deblocked[p] + 0.7152 * deblocked[p + 1] + 0.0722 * deblocked[p + 2];
  }

  // Stage B: Luminance-only adaptive unsharp masking + gentle micro-contrast & vibrance recovery
  const sharpAmount = level === 'ultra' ? 0.92 : 0.62;
  const maxDelta = level === 'ultra' ? 38 : 28;
  const noiseFloor = 2.5;
  const contrastBoost = level === 'ultra' ? 1.055 : 1.035;
  const vibranceBoost = level === 'ultra' ? 1.08 : 1.05;

  for (let y = 1; y < curH - 1; y++) {
    const rowOff = y * curW;
    for (let x = 1; x < curW - 1; x++) {
      const idx = rowOff + x;
      const p = idx * 4;

      // 3x3 Gaussian blur of luminance
      const blurY =
        (lum[idx - curW - 1] +
          2 * lum[idx - curW] +
          lum[idx - curW + 1] +
          2 * lum[idx - 1] +
          4 * lum[idx] +
          2 * lum[idx + 1] +
          lum[idx + curW - 1] +
          2 * lum[idx + curW] +
          lum[idx + curW + 1]) *
        0.0625;

      const diff = lum[idx] - blurY;
      let delta = 0;
      if (Math.abs(diff) > noiseFloor) {
        delta = diff * sharpAmount;
        if (delta > maxDelta) delta = maxDelta;
        else if (delta < -maxDelta) delta = -maxDelta;
      }

      // Apply luminance delta uniformly to RGB (zero chromatic aberration / color fringing)
      let r = deblocked[p] + delta;
      let g = deblocked[p + 1] + delta;
      let b = deblocked[p + 2] + delta;

      // Gentle midtone contrast & vibrance recovery
      r = (r - 128) * contrastBoost + 128;
      g = (g - 128) * contrastBoost + 128;
      b = (b - 128) * contrastBoost + 128;

      const yNew = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = yNew + (r - yNew) * vibranceBoost;
      g = yNew + (g - yNew) * vibranceBoost;
      b = yNew + (b - yNew) * vibranceBoost;

      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
    }
  }

  ctx.putImageData(imageData, 0, 0);

  const blobUrl = await new Promise<string>((resolve) => {
    stageCanvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(URL.createObjectURL(blob));
        } else {
          resolve(stageCanvas.toDataURL('image/jpeg', 0.94));
        }
      },
      'image/jpeg',
      0.94
    );
  });

  const result: RestoredImageResult = {
    url: blobUrl,
    originalWidth: origW,
    originalHeight: origH,
    restoredWidth: curW,
    restoredHeight: curH,
    source: 'on-device-sr',
    level,
    elapsedMs: Math.max(1, Math.round(performance.now() - start)),
  };

  setRestoredMemoryCache(cacheKey, result);
  return result;
}
