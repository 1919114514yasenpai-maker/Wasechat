/**
 * High-reliability client-side video compression & Backblaze B2 upload module.
 * - Compresses videos cleanly (720p/480p perceptual bitrate) without hanging on iPadOS/iOS Safari.
 * - Routes uploads to local /api/upload-video (Express dev/server) or Cloudflare Worker
 *   (when deployed on static Firebase Hosting like wasechat-c6d1f.web.app).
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
const DEFAULT_CLOUDFLARE_VIDEO_BASE = 'https://wasechat-video.1919114514yasenpai.workers.dev';
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isVideoFile(file: File | null | undefined): boolean {
  if (!file) return false;
  if (typeof file.type === 'string' && file.type.toLowerCase().startsWith('video/')) {
    return true;
  }
  return VIDEO_EXT_REGEX.test(file.name || '');
}

export interface VideoUploadMetadata {
  visibility?: 'public' | 'private';
  roomId?: string;
  peerId?: string;
  participantUids?: string[];
}

export interface VideoPlaybackContext {
  roomId?: string;
  messageId?: string;
  tweetId?: string;
}

const RELATIVE_VIDEO_PROXY_REGEX =
  /^\/api\/(?:private-)?video-proxy\?key=(?:videos(?:%2F|\/)[A-Za-z0-9_.\-]+|private_videos(?:%2F|\/)[A-Za-z0-9_\-]+(?:%2F|\/)[A-Za-z0-9_.\-]+)(?:&ticket=[A-Za-z0-9_\-.%]+)?$/i;
const HTTPS_VIDEO_PROXY_REGEX =
  /^https:\/\/[a-z0-9.-]+(?::\d+)?\/(?:api\/)?(?:private-)?video-proxy\?key=(?:videos(?:%2F|\/)[A-Za-z0-9_.\-]+|private_videos(?:%2F|\/)[A-Za-z0-9_\-]+(?:%2F|\/)[A-Za-z0-9_.\-]+)(?:&ticket=[A-Za-z0-9_\-.%]+)?$/i;
const PUBLIC_OR_PRIVATE_VIDEO_KEY_REGEX =
  /^(?:videos\/[A-Za-z0-9_.\-]{1,200}|private_videos\/[A-Za-z0-9_\-]{1,128}\/[A-Za-z0-9_.\-]{1,200})$/;

export function isVideoMediaSrc(src: unknown): src is string {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (RELATIVE_VIDEO_PROXY_REGEX.test(trimmed)) {
    return true;
  }
  if (HTTPS_VIDEO_PROXY_REGEX.test(trimmed)) {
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
  if (/^\/api\/(?:private-)?video-proxy\?/.test(trimmed)) return trimmed;
  if (trimmed.startsWith('blob:')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function parseVideoProxyUrlKey(rawSrc: unknown): {
  fileKey: string;
  isPrivate: boolean;
  origin: string | null;
  ticket: string | null;
  pathname: string;
} | null {
  if (typeof rawSrc !== 'string') return null;
  const trimmed = rawSrc.trim();
  if (!RELATIVE_VIDEO_PROXY_REGEX.test(trimmed) && !HTTPS_VIDEO_PROXY_REGEX.test(trimmed)) {
    return null;
  }
  try {
    const isRelative = trimmed.startsWith('/');
    const parsed = new URL(trimmed, 'https://wasechat.local');
    const rawKey = parsed.searchParams.get('key') || '';
    if (!rawKey || rawKey.includes('..') || !PUBLIC_OR_PRIVATE_VIDEO_KEY_REGEX.test(rawKey)) {
      return null;
    }
    const isPrivate = rawKey.startsWith('private_videos/') || parsed.pathname.includes('private-video-proxy');
    if (isPrivate && !rawKey.startsWith('private_videos/')) return null;
    if (!isPrivate && !rawKey.startsWith('videos/')) return null;
    const rawTicket = parsed.searchParams.get('ticket');
    return {
      fileKey: rawKey,
      isPrivate,
      origin: isRelative ? null : parsed.origin,
      ticket: rawTicket && /^[A-Za-z0-9_\-.]{16,1024}$/.test(rawTicket) ? rawTicket : null,
      pathname: parsed.pathname,
    };
  } catch {
    return null;
  }
}

export function isProtectedVideoProxySrc(src: unknown): boolean {
  return parseVideoProxyUrlKey(src) !== null;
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

function pickSupportedRecorderMime(): { mimeType: string; cleanMime: string; extension: string } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', cleanMime: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1', cleanMime: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/mp4', cleanMime: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', cleanMime: 'video/webm', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', cleanMime: 'video/webm', extension: 'webm' },
    { mimeType: 'video/webm', cleanMime: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // ignore unsupported query error
    }
  }
  return null;
}

function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  maxEdgePx: number
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) return { width: 0, height: 0 };
  const longer = Math.max(srcWidth, srcHeight);
  const scale = longer > maxEdgePx ? maxEdgePx / longer : 1;
  const width = Math.max(2, Math.round(srcWidth * scale) & ~1);
  const height = Math.max(2, Math.round(srcHeight * scale) & ~1);
  return { width, height };
}

export async function compressVideoSmart(
  file: File,
  options: CompressVideoOptions = {}
): Promise<CompressedVideoResult> {
  const {
    lowDataMode = false,
    maxEdgePx = lowDataMode ? 640 : 960,
    maxDurationSec = 120,
    onProgress,
  } = options;
  const originalBytes = file.size;

  if (originalBytes > MAX_UPLOAD_BYTES) {
    throw new Error('動画ファイルサイズが大きすぎます (最大50MB)');
  }

  const fallbackExt = inferExtensionFromFile(file);
  const fallbackMime =
    file.type && file.type.startsWith('video/')
      ? file.type.split(';')[0].trim()
      : `video/${fallbackExt === 'mov' ? 'quicktime' : fallbackExt}`;

  const buildOriginalResult = (width = 0, height = 0, durationSec = 0): CompressedVideoResult => {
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
  };

  if (typeof document === 'undefined') {
    return buildOriginalResult();
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.muted = true;
  video.src = objectUrl;

  let audioCtx: AudioContext | null = null;
  let capturedStream: MediaStream | null = null;
  let rafId = 0;

  const cleanup = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore cleanup error
    }
    if (capturedStream) {
      capturedStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      capturedStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => undefined);
      audioCtx = null;
    }
    URL.revokeObjectURL(objectUrl);
  };

  try {
    const metadataLoaded = await new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), 5000);
      video.onloadedmetadata = () => done(true);
      video.onerror = () => done(false);
    });

    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;

    if (durationSec > maxDurationSec) {
      throw new Error(`動画が長すぎます（最大${maxDurationSec}秒まで対応しています）`);
    }

    const recorderSpec = pickSupportedRecorderMime();
    const canCaptureCanvas =
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function';

    if (!metadataLoaded || width <= 0 || height <= 0 || durationSec <= 0 || !recorderSpec || !canCaptureCanvas) {
      return buildOriginalResult(width, height, durationSec);
    }

    const targetEdge = lowDataMode ? Math.min(maxEdgePx, 640) : maxEdgePx;
    // If video is already very small and fits within target resolution, keep original quality cleanly
    if (originalBytes <= 1.0 * 1024 * 1024 && Math.max(width, height) <= targetEdge) {
      return buildOriginalResult(width, height, durationSec);
    }

    const { width: targetW, height: targetH } = computeTargetDimensions(width, height, targetEdge);
    if (targetW <= 0 || targetH <= 0) {
      return buildOriginalResult(width, height, durationSec);
    }

    onProgress?.(2);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      return buildOriginalResult(width, height, durationSec);
    }

    const targetFps = lowDataMode ? 24 : 30;
    const areaRatio = (targetW * targetH) / (960 * 540);
    const videoBitsPerSecond = lowDataMode
      ? Math.round(Math.min(500_000, Math.max(180_000, 320_000 * areaRatio)))
      : Math.round(Math.min(950_000, Math.max(280_000, 650_000 * areaRatio)));
    const audioBitsPerSecond = lowDataMode ? 32_000 : 48_000;

    const canvasStream = canvas.captureStream(targetFps);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Optional WebAudio capture — STRICT 250ms timeout so iPadOS Safari never hangs
    const AudioCtxCtor =
      typeof window !== 'undefined'
        ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;

    let audioAttached = false;
    if (AudioCtxCtor) {
      try {
        audioCtx = new AudioCtxCtor();
        if (audioCtx.state === 'suspended') {
          await Promise.race([audioCtx.resume().catch(() => undefined), sleep(250)]);
        }
        if (audioCtx.state === 'running') {
          const sourceNode = audioCtx.createMediaElementSource(video);
          const destNode = audioCtx.createMediaStreamDestination();
          sourceNode.connect(destNode); // intentionally NOT connected to audioCtx.destination (silent encode)
          const audioTracks = destNode.stream.getAudioTracks();
          if (audioTracks.length > 0) {
            combinedTracks.push(...audioTracks);
            video.muted = false;
            audioAttached = true;
          }
        } else {
          await audioCtx.close().catch(() => undefined);
          audioCtx = null;
        }
      } catch {
        if (audioCtx) {
          await audioCtx.close().catch(() => undefined);
          audioCtx = null;
        }
      }
    }

    if (!audioAttached) {
      video.muted = true;
    }

    capturedStream = new MediaStream(combinedTracks);
    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(capturedStream, {
        mimeType: recorderSpec.mimeType,
        videoBitsPerSecond,
        audioBitsPerSecond,
      });
    } catch {
      return buildOriginalResult(width, height, durationSec);
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const maxEncodeMs = Math.max(20_000, Math.min(180_000, Math.round(durationSec * 1800 + 8000)));

    const encodedBlob = await new Promise<Blob | null>((resolve) => {
      let finished = false;
      let lastDrawTime = 0;
      const frameIntervalMs = 1000 / targetFps;

      const finish = (result: Blob | null) => {
        if (finished) return;
        finished = true;
        clearTimeout(stallTimer);
        clearTimeout(overallTimer);
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        resolve(result);
      };

      recorder.onstop = () => {
        if (chunks.length === 0) {
          finish(null);
          return;
        }
        finish(new Blob(chunks, { type: recorderSpec.cleanMime }));
      };
      recorder.onerror = () => finish(null);

      const stopRecorder = () => {
        if (finished) return;
        try {
          video.pause();
        } catch {
          // ignore
        }
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            finish(null);
          }
        } else {
          finish(null);
        }
      };

      // Watchdog: if Safari blocks playback or stalls without advancing currentTime within 2.5s, fall back cleanly
      const stallTimer = setTimeout(() => {
        if (video.currentTime < 0.02) {
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {
            // ignore
          }
          finish(null);
        }
      }, 2500);

      const overallTimer = setTimeout(() => {
        finish(null);
      }, maxEncodeMs);

      video.onended = () => {
        ctx.drawImage(video, 0, 0, targetW, targetH);
        onProgress?.(98);
        stopRecorder();
      };

      const drawLoop = (now: number) => {
        if (finished) return;
        if (now - lastDrawTime >= frameIntervalMs * 0.85) {
          lastDrawTime = now;
          try {
            ctx.drawImage(video, 0, 0, targetW, targetH);
          } catch {
            // ignore single frame error
          }
          if (durationSec > 0) {
            const pct = Math.min(95, Math.max(2, Math.round((video.currentTime / durationSec) * 95)));
            onProgress?.(pct);
          }
        }
        if (video.ended || (durationSec > 0 && video.currentTime >= durationSec - 0.04)) {
          stopRecorder();
          return;
        }
        rafId = requestAnimationFrame(drawLoop);
      };

      try {
        recorder.start(250);
      } catch {
        finish(null);
        return;
      }

      const startPlayback = async () => {
        try {
          await Promise.race([video.play(), sleep(2500)]);
        } catch {
          // If unmuted autoplay was blocked on Safari, mute & retry once immediately
          video.muted = true;
          try {
            await Promise.race([video.play(), sleep(2000)]);
          } catch {
            finish(null);
            return;
          }
        }
        if (!finished) {
          ctx.drawImage(video, 0, 0, targetW, targetH);
          rafId = requestAnimationFrame(drawLoop);
        }
      };

      void startPlayback();
    });

    const keepOriginalThreshold = 45 * 1024 * 1024;
    if (
      !encodedBlob ||
      encodedBlob.size === 0 ||
      encodedBlob.size > MAX_UPLOAD_BYTES ||
      (encodedBlob.size >= originalBytes &&
        originalBytes <= keepOriginalThreshold &&
        ['mp4', 'mov', 'webm', 'm4v'].includes(fallbackExt))
    ) {
      return buildOriginalResult(width, height, durationSec);
    }

    onProgress?.(100);
    return {
      blob: encodedBlob,
      mimeType: recorderSpec.cleanMime,
      extension: recorderSpec.extension,
      originalBytes,
      compressedBytes: encodedBlob.size,
      width: targetW,
      height: targetH,
      durationSec,
      didCompress: true,
    };
  } finally {
    cleanup();
  }
}

function normalizeWorkerUploadEndpoint(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !isLocal) return null;
    if (parsed.pathname === '/' || parsed.pathname === '') {
      parsed.pathname = '/upload-video';
    } else if (!parsed.pathname.endsWith('/upload-video')) {
      parsed.pathname = `${parsed.pathname.replace(/\/+$/, '')}/upload-video`;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function resolveVideoUploadEndpoints(): string[] {
  const envUrl = String(import.meta.env?.VITE_CLOUDFLARE_VIDEO_URL || '').trim();
  const configuredWorker = envUrl ? normalizeWorkerUploadEndpoint(envUrl) : null;
  const defaultWorker = `${DEFAULT_CLOUDFLARE_VIDEO_BASE}/upload-video`;

  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  const isStaticFirebaseHosting =
    host.endsWith('.web.app') || host.endsWith('.firebaseapp.com');

  const list: string[] = [];
  if (configuredWorker) {
    list.push(configuredWorker);
    if (!isStaticFirebaseHosting) list.push('/api/upload-video');
  } else if (isStaticFirebaseHosting) {
    // Static Firebase Hosting rewrites /** to index.html, so send directly to Cloudflare Worker
    list.push(defaultWorker);
  } else {
    list.push('/api/upload-video', defaultWorker);
  }
  return Array.from(new Set(list));
}

class RetryableUploadFallbackError extends Error {
  constructor(message: string) {
    super(message);
  }
}

function sendVideoUploadXhr(
  endpoint: string,
  blob: Blob,
  safeName: string,
  mimeType: string,
  idToken: string,
  appCheckToken?: string,
  onProgress?: (percent: number) => void,
  metadata?: VideoUploadMetadata
): Promise<{ url: string; fileKey: string; bytes: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
    xhr.setRequestHeader('Content-Type', mimeType || 'video/mp4');
    xhr.setRequestHeader('X-Video-Filename', safeName);
    if (metadata?.visibility) {
      xhr.setRequestHeader('X-Video-Visibility', metadata.visibility);
    }
    if (metadata?.roomId) {
      const cleanRoom = metadata.roomId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (cleanRoom) xhr.setRequestHeader('X-Video-Room-Id', cleanRoom);
    }
    if (metadata?.peerId) {
      const cleanPeer = metadata.peerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      if (cleanPeer) xhr.setRequestHeader('X-Video-Peer-Id', cleanPeer);
    }
    if (Array.isArray(metadata?.participantUids) && metadata.participantUids.length > 0) {
      const cleanUids = Array.from(
        new Set(
          metadata.participantUids
            .map((u) => String(u || '').replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 128))
            .filter(Boolean)
        )
      )
        .slice(0, 32)
        .join(',');
      if (cleanUids) xhr.setRequestHeader('X-Video-Participant-Uids', cleanUids);
    }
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
      const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
      const rawText = String(xhr.responseText || '').trim();
      const looksLikeHtml =
        contentType.includes('text/html') ||
        rawText.startsWith('<!doctype') ||
        rawText.startsWith('<html');

      if (looksLikeHtml) {
        reject(
          new RetryableUploadFallbackError(
            '静的ホスティングのため動画サーバー(Cloudflare Worker)への接続が必要です'
          )
        );
        return;
      }

      let parsed: Record<string, unknown> = {};
      try {
        parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch {
        if (xhr.status === 404 || xhr.status === 405 || xhr.status === 503) {
          reject(
            new RetryableUploadFallbackError(
              `動画サーバーが見つかりません (${xhr.status})`
            )
          );
          return;
        }
        reject(new Error(`アップロード失敗 (${xhr.status})`));
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300 && typeof parsed.url === 'string' && parsed.url) {
        onProgress?.(100);
        resolve({
          url: parsed.url,
          fileKey: typeof parsed.fileKey === 'string' ? parsed.fileKey : '',
          bytes: typeof parsed.bytes === 'number' ? parsed.bytes : blob.size,
        });
        return;
      }

      const errMsg =
        typeof parsed.error === 'string' && parsed.error
          ? parsed.error
          : `アップロード失敗 (${xhr.status})`;

      if (xhr.status === 404 || xhr.status === 405 || xhr.status === 503) {
        reject(new RetryableUploadFallbackError(errMsg));
        return;
      }
      reject(new Error(errMsg));
    };

    xhr.onerror = () =>
      reject(
        new RetryableUploadFallbackError(
          '動画サーバーに接続できません（Cloudflare Workerのデプロイ・通信状態を確認してください）'
        )
      );
    xhr.ontimeout = () => reject(new Error('動画のアップロードがタイムアウトしました'));
    xhr.timeout = 120000;
    xhr.send(blob);
  });
}

export async function uploadVideoToB2(
  blob: Blob,
  filename: string,
  idToken: string,
  appCheckToken?: string,
  onProgress?: (percent: number) => void,
  metadata?: VideoUploadMetadata
): Promise<{ url: string; fileKey: string; bytes: number }> {
  const safeName = (filename || `video_${Date.now()}.mp4`).replace(/[^a-zA-Z0-9_.-]/g, '_');
  const mimeType = (blob.type || 'video/mp4').split(';')[0].trim();
  const endpoints = resolveVideoUploadEndpoints();

  let lastError: Error | null = null;
  for (let i = 0; i < endpoints.length; i++) {
    const endpoint = endpoints[i];
    try {
      return await sendVideoUploadXhr(
        endpoint,
        blob,
        safeName,
        mimeType,
        idToken,
        appCheckToken,
        onProgress,
        metadata
      );
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('アップロードに失敗しました');
      if (err instanceof RetryableUploadFallbackError && i < endpoints.length - 1) {
        onProgress?.(0);
        continue;
      }
      if (err instanceof RetryableUploadFallbackError) {
        throw new Error(
          '動画アップロード先(Cloudflare Worker)が未設定または未デプロイです（wasechat-video Workerを作成・デプロイしてください）'
        );
      }
      throw lastError;
    }
  }

  throw lastError || new Error('動画のアップロードに失敗しました');
}

const TICKET_CACHE_TTL_MS = 180_000;
const TICKET_FETCH_TIMEOUT_MS = 12_000;
const videoTicketCache = new Map<string, { url: string; expMs: number }>();
const videoTicketInFlight = new Map<string, Promise<string>>();

export function clearVideoTicketCache(): void {
  videoTicketCache.clear();
  videoTicketInFlight.clear();
}

function buildVideoTicketCacheKey(
  uid: string,
  fileKey: string,
  context?: VideoPlaybackContext
): string {
  return `${uid}|${fileKey}|${context?.roomId || ''}|${context?.messageId || ''}|${context?.tweetId || ''}`;
}

export function invalidateVideoTicketCacheEntry(
  rawSrc: string,
  context?: VideoPlaybackContext
): void {
  const parsed = parseVideoProxyUrlKey(rawSrc);
  if (!parsed) return;
  for (const key of videoTicketCache.keys()) {
    const parts = key.split('|');
    if (
      parts[1] === parsed.fileKey &&
      (!context ||
        (parts[2] === (context.roomId || '') &&
          parts[3] === (context.messageId || '') &&
          parts[4] === (context.tweetId || '')))
    ) {
      videoTicketCache.delete(key);
    }
  }
}

export async function resolveAuthorizedVideoSrc(
  rawSrc: string,
  context?: VideoPlaybackContext,
  forceRefresh = false
): Promise<string> {
  const safe = sanitizeVideoSrc(rawSrc);
  if (!safe) {
    throw new Error('不正な動画URLです');
  }
  const parsed = parseVideoProxyUrlKey(safe);
  if (!parsed) {
    return safe;
  }
  if (parsed.ticket && !forceRefresh) {
    return safe;
  }

  const { fb, getAppCheckToken } = await import('../../firebase/firebase');
  const currentUser = fb.auth.currentUser;
  if (!currentUser) {
    throw new Error('動画の再生にはログインが必要です');
  }

  const cacheKey = buildVideoTicketCacheKey(currentUser.uid, parsed.fileKey, context);
  if (forceRefresh) {
    videoTicketCache.delete(cacheKey);
  }
  const now = Date.now();
  const cached = videoTicketCache.get(cacheKey);
  if (cached && cached.expMs > now + 10_000) {
    return cached.url;
  }

  const pending = videoTicketInFlight.get(cacheKey);
  if (pending) return pending;

  const task = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => {
          controller.abort();
        }, TICKET_FETCH_TIMEOUT_MS)
      : null;
    try {
      const idToken = await currentUser.getIdToken();
      const appCheckToken = await getAppCheckToken().catch(() => '');
      const ticketEndpoint = parsed.origin
        ? `${parsed.origin}${parsed.pathname.startsWith('/api/') ? '/api/video-ticket' : '/video-ticket'}`
        : '/api/video-ticket';

      const baseUrlWithoutTicket = safe.replace(/&ticket=[^&]*/i, '');
      const resp = await fetch(ticketEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
        },
        body: JSON.stringify({
          key: parsed.fileKey,
          url: baseUrlWithoutTicket,
          ...(context?.roomId ? { roomId: context.roomId } : {}),
          ...(context?.messageId ? { messageId: context.messageId } : {}),
          ...(context?.tweetId ? { tweetId: context.tweetId } : {}),
        }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || typeof json?.ticket !== 'string' || !json.ticket) {
        throw new Error(json?.error || `動画の再生認可に失敗しました (${resp.status})`);
      }

      const authorizedUrl =
        typeof json.authorizedUrl === 'string' && sanitizeVideoSrc(json.authorizedUrl)
          ? json.authorizedUrl
          : `${baseUrlWithoutTicket}${baseUrlWithoutTicket.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(json.ticket)}`;

      if (videoTicketCache.size > 300) {
        for (const [k, v] of videoTicketCache.entries()) {
          if (Date.now() > v.expMs) videoTicketCache.delete(k);
        }
        if (videoTicketCache.size > 300) {
          const firstKey = videoTicketCache.keys().next().value;
          if (firstKey) videoTicketCache.delete(firstKey);
        }
      }
      const ttlMs =
        typeof json.expiresInSec === 'number' && Number.isFinite(json.expiresInSec) && json.expiresInSec > 15
          ? Math.min(TICKET_CACHE_TTL_MS, Math.max(15_000, (json.expiresInSec - 20) * 1000))
          : TICKET_CACHE_TTL_MS;
      videoTicketCache.set(cacheKey, { url: authorizedUrl, expMs: Date.now() + ttlMs });
      return authorizedUrl;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('動画の認証リクエストがタイムアウトしました。再度お試しください。');
      }
      throw err;
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
      videoTicketInFlight.delete(cacheKey);
    }
  })();

  videoTicketInFlight.set(cacheKey, task);
  return task;
}


