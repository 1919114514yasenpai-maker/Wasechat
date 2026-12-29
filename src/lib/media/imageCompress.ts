import { inspectImageMetadata, stripImageMetadata } from './exifStrip';

let cachedSupportsWebp: boolean | null = null;

export const supportsWebpEncoding = (): boolean => {
  if (cachedSupportsWebp !== null) return cachedSupportsWebp;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    cachedSupportsWebp = c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    cachedSupportsWebp = false;
  }
  return cachedSupportsWebp;
};

export const estimateDataUrlKb = (src?: string | null): number | null => {
  if (!src || typeof src !== 'string') return null;
  if (src.startsWith('data:')) {
    const commaIdx = src.indexOf(',');
    const b64Len = commaIdx >= 0 ? src.length - commaIdx - 1 : src.length;
    return Math.max(1, Math.round((b64Len * 0.75) / 1024));
  }
  return null;
};

export const compressImage = (base64Str: string, isLowData = false): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;
      const MAX_WIDTH = isLowData ? 400 : 600;
      const MAX_HEIGHT = isLowData ? 400 : 600;

      if (width > height) {
        if (width > MAX_WIDTH) {
          height = Math.round(height * (MAX_WIDTH / width));
          width = MAX_WIDTH;
        }
      } else {
        if (height > MAX_HEIGHT) {
          width = Math.round(width * (MAX_HEIGHT / height));
          height = MAX_HEIGHT;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = isLowData ? 'medium' : 'high';
        ctx.drawImage(img, 0, 0, width, height);
      }
      const mime = supportsWebpEncoding() ? 'image/webp' : 'image/jpeg';
      const quality = isLowData ? 0.40 : 0.54;
      let compressed = canvas.toDataURL(mime, quality);
      if (mime === 'image/webp' && compressed.length > base64Str.length) {
        compressed = canvas.toDataURL('image/jpeg', quality);
      }
      // Defense-in-depth binary strip in case any encoder embeds EXIF/XMP/ICC metadata.
      const sanitizedCompressed = stripImageMetadata(compressed).dataUrl;
      if (!isLowData) {
        setTimeout(() => {
          import('./imageRestore')
            .then((m) => m.saveLocalHdImage(sanitizedCompressed, base64Str))
            .catch(() => {});
        }, 400);
      }
      resolve(sanitizedCompressed);
    };
    img.onerror = () => {
      // Never return unstripped raw bytes even when canvas decoding fails.
      resolve(stripImageMetadata(base64Str).dataUrl);
    };
  });
};

export const compressStickerForLimit = (base64Str: string, maxChars = 68000): Promise<string> => {
  if (!base64Str || !base64Str.startsWith('data:image/')) {
    return Promise.resolve(base64Str);
  }
  const meta = inspectImageMetadata(base64Str);
  if (base64Str.length <= maxChars && meta.orientation === 1) {
    return Promise.resolve(stripImageMetadata(base64Str).dataUrl);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      const attempts: Array<{ maxDim: number; mime: string; quality: number }> = [
        { maxDim: 256, mime: 'image/webp', quality: 0.82 },
        { maxDim: 200, mime: 'image/webp', quality: 0.72 },
        { maxDim: 160, mime: 'image/webp', quality: 0.65 },
        { maxDim: 160, mime: 'image/png', quality: 0.9 },
        { maxDim: 140, mime: 'image/jpeg', quality: 0.72 },
      ];
      let best = stripImageMetadata(base64Str).dataUrl;
      for (const att of attempts) {
        let w = img.naturalWidth || img.width || att.maxDim;
        let h = img.naturalHeight || img.height || att.maxDim;
        if (w > att.maxDim || h > att.maxDim) {
          if (w >= h) {
            h = Math.max(1, Math.round((h * att.maxDim) / w));
            w = att.maxDim;
          } else {
            w = Math.max(1, Math.round((w * att.maxDim) / h));
            h = att.maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        if (att.mime === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        const out = stripImageMetadata(canvas.toDataURL(att.mime, att.quality)).dataUrl;
        if (out.length < best.length) best = out;
        if (out.length <= maxChars) {
          resolve(out);
          return;
        }
      }
      resolve(best);
    };
    img.onerror = () => resolve(stripImageMetadata(base64Str).dataUrl);
  });
};
