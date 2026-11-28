/**
 * High-reliability client-side video helper & Backblaze B2 upload module.
 * Bypasses fragile browser MediaRecorder canvas capture loops to ensure uploads
 * never hang on "Loading video..." across iPadOS, iOS, and desktop browsers.
 */

export interface CompressedVideoResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  durationSec: number;
  didCompress: boolean;
}

export interface CompressVideoOptions {
  lowDataMode?: boolean;
  maxEdgePx?: number;
  maxDurationSec?: number;
  onProgress?: (percent: number) => void;
}

const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v)(?:$|[?#])/i;

export function isVideoFile(file: File | null | undefined): boolean {
  if (!file) return false;
  if (typeof file.type === 'string' && file.type.toLowerCase().startsWith('video/')) {
    return true;
  }
  return VIDEO_EXT_REGEX.test(file.name || '');
}

export function isVideoMediaSrc(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (/^\/api\/video-proxy\?key=videos(?:%2F|\/)[A-Za-z0-9_.\-%]+$/i.test(trimmed)) {
    return true;
  }
  if (/^blob:(https?:\/\/[^/\s]+)?\/[A-Za-z0-9\-]+$/i.test(trimmed)) {
    return true;
  }
  if (/^https:\/\/[^\s]+$/i.test(trimmed) && VIDEO_EXT_REGEX.test(trimmed)) {
    return true;
  }
  return false;
}

export function sanitizeVideoSrc(src: unknown): string | null {
  if (!isVideoMediaSrc(src)) return null;
  const trimmed = src.trim();
  if (trimmed.startsWith('/api/video-proxy?')) return trimmed;
  if (trimmed.startsWith('blob:')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function inferExtensionFromFile(file: File): string {
  const nameMatch = (file.name || '').match(/\.([a-zA-Z0-9]+)$/);
  if (nameMatch) {
    const ext = nameMatch[1].toLowerCase();
    if (ext === 'mp4' || ext === 'mov' || ext === 'webm' || ext === 'm4v') return ext;
  }
  if (file.type === 'video/webm') return 'webm';
  if (file.type === 'video/quicktime') return 'mov';
  return 'mp4';
}

export async function compressVideoSmart(
  file: File,
  options: CompressVideoOptions = {}
): Promise<CompressedVideoResult> {
  const { maxDurationSec = 120, onProgress } = options;
  const originalBytes = file.size;

  if (originalBytes > 50 * 1024 * 1024) {
    throw new Error('動画ファイルサイズが大きすぎます (最大50MB)');
  }

  onProgress?.(30);

  const fallbackExt = inferExtensionFromFile(file);
  const fallbackMime =
    file.type && file.type.startsWith('video/')
      ? file.type
      : `video/${fallbackExt === 'mov' ? 'quicktime' : fallbackExt}`;

  let durationSec = 0;
  let width = 0;
  let height = 0;

  if (typeof document !== 'undefined') {
    try {
      const objectUrl = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.playsInline = true;
      video.src = objectUrl;

      await new Promise<void>((resolve) => {
        const t = setTimeout(() => resolve(), 3000);
        video.onloadedmetadata = () => {
          clearTimeout(t);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(t);
          resolve();
        };
      });

      durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      width = video.videoWidth || 0;
      height = video.videoHeight || 0;

      URL.revokeObjectURL(objectUrl);
    } catch {}
  }

  if (durationSec > maxDurationSec) {
    throw new Error(`動画が長すぎます（最大${maxDurationSec}秒まで対応しています）`);
  }

  onProgress?.(100);

  return {
    blob: file,
    mimeType: fallbackMime,
    extension: fallbackExt,
    originalBytes,
    compressedBytes: originalBytes,
    width,
    height,
    durationSec,
    didCompress: false,
  };
}

export async function uploadVideoToB2(
  blob: Blob,
  filename: string,
  idToken: string,
  appCheckToken?: string,
  onProgress?: (percent: number) => void
): Promise<{ url: string; fileKey: string; bytes: number }> {
  const safeName = (filename || `video_${Date.now()}.mp4`).replace(/[^a-zA-Z0-9_.-]/g, '_');
  const mimeType = (blob.type || 'video/mp4').split(';')[0].trim();

  return await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload-video', true);
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
    xhr.setRequestHeader('Content-Type', mimeType || 'video/mp4');
    xhr.setRequestHeader('X-Video-Filename', safeName);
    if (appCheckToken) {
      xhr.setRequestHeader('X-Firebase-AppCheck', appCheckToken);
    }

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
    }

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && parsed.url) {
          onProgress?.(100);
          resolve({
            url: parsed.url,
            fileKey: parsed.fileKey || '',
            bytes: parsed.bytes || blob.size,
          });
        } else {
          reject(new Error(parsed.error || `アップロード失敗 (${xhr.status})`));
        }
      } catch {
        reject(new Error(`アップロード失敗 (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('通信エラーにより動画をアップロードできませんでした'));
    xhr.ontimeout = () => reject(new Error('動画のアップロードがタイムアウトしました'));
    xhr.timeout = 120000;
    xhr.send(blob);
  });
}
