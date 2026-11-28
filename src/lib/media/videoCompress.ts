/**
 * High-efficiency client-side video compression & Backblaze B2 upload utilities.
 *
 * Strategy for maximum file-size reduction without visibly degrading quality:
 * 1) Hardware-decoded source playback (<video>) supports iPadOS HEVC .MOV, MP4, and WebM.
 * 2) Adaptive aspect-preserving downscale to 720p max edge (1280px standard / 854px low-data),
 *    strictly even pixel dimensions, and high-quality canvas resampling.
 * 3) Perceptual pixel-area-scaled bitrate (H.264/MP4 preferred for universal iOS/Safari/Chrome
 *    playback, VP9/WebM fallback for maximum bits-per-pixel efficiency) capped at 30fps (24fps low-data).
 * 4) Silent WebAudio capture preserves original audio without playing sound during compression.
 * 5) "Never bloat" safeguard keeps the original if an already-small clip compresses larger.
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

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function pickBestMimeType(hasAudio: boolean): { mimeType: string; extension: string } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates: Array<{ mimeType: string; extension: string }> = hasAudio
    ? [
        { mimeType: 'video/mp4;codecs=avc1.4d001f,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
        { mimeType: 'video/mp4', extension: 'mp4' },
        { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
      ]
    : [
        { mimeType: 'video/mp4;codecs=avc1.4d001f', extension: 'mp4' },
        { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
        { mimeType: 'video/mp4', extension: 'mp4' },
        { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
        { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
        { mimeType: 'video/webm', extension: 'webm' },
      ];

  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {}
  }
  return null;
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
  const {
    lowDataMode = false,
    maxEdgePx = lowDataMode ? 854 : 1280,
    maxDurationSec = 90,
    onProgress,
  } = options;

  const originalBytes = file.size;
  const fallbackExt = inferExtensionFromFile(file);
  const fallbackMime = file.type && file.type.startsWith('video/') ? file.type : `video/${fallbackExt === 'mov' ? 'quicktime' : fallbackExt}`;

  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    return {
      blob: file,
      mimeType: fallbackMime,
      extension: fallbackExt,
      originalBytes,
      compressedBytes: originalBytes,
      width: 0,
      height: 0,
      durationSec: 0,
      didCompress: false,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = objectUrl;

  let audioCtx: AudioContext | null = null;
  let capturedStream: MediaStream | null = null;
  let rafId = 0;
  let vfcId = 0;
  let progressTimer: ReturnType<typeof setInterval> | null = null;

  const cleanup = () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (vfcId && typeof (video as any).cancelVideoFrameCallback === 'function') {
      try {
        (video as any).cancelVideoFrameCallback(vfcId);
      } catch {}
    }
    if (progressTimer) clearInterval(progressTimer);
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {}
    if (capturedStream) {
      capturedStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
    }
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
    URL.revokeObjectURL(objectUrl);
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('動画の読み込みがタイムアウトしました')), 20000);
      video.onloadedmetadata = () => {
        clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('この動画形式はブラウザで読み込めませんでした'));
      };
    });

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const rawDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

    if (rawDuration > maxDurationSec) {
      throw new Error(`動画が長すぎます（最大${maxDurationSec}秒まで対応しています）`);
    }

    const scale = Math.min(1, maxEdgePx / Math.max(srcW, srcH));
    const targetW = makeEven(srcW * scale);
    const targetH = makeEven(srcH * scale);

    // If the file is already small, at/below target resolution, and standard MP4/WebM, keep it untouched
    const alreadyCompactThreshold = lowDataMode ? 1.5 * 1024 * 1024 : 3.2 * 1024 * 1024;
    const isStandardWebVideo = fallbackExt === 'mp4' || fallbackExt === 'webm';
    if (
      originalBytes <= alreadyCompactThreshold &&
      Math.max(srcW, srcH) <= maxEdgePx &&
      isStandardWebVideo
    ) {
      onProgress?.(100);
      return {
        blob: file,
        mimeType: fallbackMime,
        extension: fallbackExt,
        originalBytes,
        compressedBytes: originalBytes,
        width: srcW,
        height: srcH,
        durationSec: rawDuration,
        didCompress: false,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx || typeof canvas.captureStream !== 'function') {
      throw new Error('動画圧縮用Canvasを利用できません');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const targetFps = lowDataMode ? 24 : 30;
    const canvasStream = canvas.captureStream(targetFps);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Silently capture original audio track via WebAudio without playing through speakers
    let hasAudio = false;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        const source = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest);
        const audioTracks = dest.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          tracks.push(audioTracks[0]);
          hasAudio = true;
        }
      }
    } catch {
      video.muted = true;
    }

    // Fallback check for Firefox/Safari if WebAudio didn't yield tracks
    if (!hasAudio) {
      video.muted = true;
    }

    capturedStream = new MediaStream(tracks);
    const chosenCodec = pickBestMimeType(hasAudio) || pickBestMimeType(false);
    if (!chosenCodec) {
      if (originalBytes <= 48 * 1024 * 1024) {
        return {
          blob: file,
          mimeType: fallbackMime,
          extension: fallbackExt,
          originalBytes,
          compressedBytes: originalBytes,
          width: srcW,
          height: srcH,
          durationSec: rawDuration,
          didCompress: false,
        };
      }
      throw new Error('お使いのブラウザは動画の再エンコードに対応していません');
    }

    // Scale perceptual bitrate by pixel area relative to 720p (1280x720 = 921,600 px)
    const pixelRatio = (targetW * targetH) / (1280 * 720);
    const base720pBps = lowDataMode ? 620_000 : 1_050_000;
    const minBps = lowDataMode ? 240_000 : 350_000;
    const maxBps = lowDataMode ? 720_000 : 1_250_000;
    const videoBitsPerSecond = Math.round(
      Math.min(maxBps, Math.max(minBps, base720pBps * Math.pow(pixelRatio, 0.85)))
    );
    const audioBitsPerSecond = lowDataMode ? 48_000 : 80_000;

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(capturedStream, {
        mimeType: chosenCodec.mimeType,
        videoBitsPerSecond,
        ...(hasAudio ? { audioBitsPerSecond } : {}),
      });
    } catch {
      recorder = new MediaRecorder(capturedStream, {
        mimeType: chosenCodec.mimeType,
        videoBitsPerSecond,
      });
    }

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const drawCurrentFrame = () => {
      try {
        ctx.drawImage(video, 0, 0, targetW, targetH);
      } catch {}
    };

    // Draw initial frame cleanly before starting recorder
    video.currentTime = 0;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          drawCurrentFrame();
          resolve();
        }
      };
      video.onseeked = finish;
      setTimeout(finish, 400);
    });

    const compressedBlob = await new Promise<Blob>((resolve, reject) => {
      let stopped = false;
      const maxWaitMs = Math.max(25000, Math.round((rawDuration || 30) * 1000) + 15000);
      const watchdog = setTimeout(() => {
        if (!stopped && recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {}
        }
      }, maxWaitMs);

      recorder.onstop = () => {
        stopped = true;
        clearTimeout(watchdog);
        const out = new Blob(chunks, { type: chosenCodec.mimeType });
        if (out.size === 0) {
          reject(new Error('圧縮後の動画データが空になりました'));
        } else {
          resolve(out);
        }
      };

      recorder.onerror = (ev: any) => {
        stopped = true;
        clearTimeout(watchdog);
        reject(new Error(ev?.error?.message || '動画圧縮エラーが発生しました'));
      };

      const renderLoop = () => {
        if (stopped || video.paused || video.ended) return;
        drawCurrentFrame();
        if (typeof (video as any).requestVideoFrameCallback === 'function') {
          vfcId = (video as any).requestVideoFrameCallback(() => renderLoop());
        } else {
          rafId = requestAnimationFrame(renderLoop);
        }
      };

      video.onended = () => {
        drawCurrentFrame();
        onProgress?.(98);
        setTimeout(() => {
          if (!stopped && recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {}
          }
        }, 120);
      };

      progressTimer = setInterval(() => {
        if (rawDuration > 0 && Number.isFinite(video.currentTime)) {
          const pct = Math.min(97, Math.max(1, Math.round((video.currentTime / rawDuration) * 97)));
          onProgress?.(pct);
        }
      }, 200);

      recorder.start(250);
      video
        .play()
        .then(() => {
          renderLoop();
        })
        .catch((playErr) => {
          stopped = true;
          clearTimeout(watchdog);
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {}
          reject(playErr);
        });
    });

    onProgress?.(100);

    // Never bloat: if original file is smaller and within upload limit, keep original
    if (compressedBlob.size >= originalBytes && originalBytes <= 48 * 1024 * 1024 && isStandardWebVideo) {
      return {
        blob: file,
        mimeType: fallbackMime,
        extension: fallbackExt,
        originalBytes,
        compressedBytes: originalBytes,
        width: srcW,
        height: srcH,
        durationSec: rawDuration,
        didCompress: false,
      };
    }

    return {
      blob: compressedBlob,
      mimeType: chosenCodec.mimeType,
      extension: chosenCodec.extension,
      originalBytes,
      compressedBytes: compressedBlob.size,
      width: targetW,
      height: targetH,
      durationSec: rawDuration,
      didCompress: compressedBlob.size < originalBytes,
    };
  } finally {
    cleanup();
  }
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
