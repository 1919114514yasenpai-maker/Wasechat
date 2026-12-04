import React, { useEffect, useRef, useState } from 'react';
import {
  invalidateVideoTicketCacheEntry,
  isProtectedVideoProxySrc,
  resolveAuthorizedVideoSrc,
  sanitizeVideoSrc,
  type VideoPlaybackContext,
} from '../../lib/media/videoCompress';

interface SecureVideoProps extends Omit<React.VideoHTMLAttributes<HTMLVideoElement>, 'src'> {
  src: string;
  roomId?: string;
  messageId?: string;
  tweetId?: string;
}

export const SecureVideo: React.FC<SecureVideoProps> = ({
  src,
  roomId,
  messageId,
  tweetId,
  className,
  onError,
  ...rest
}) => {
  const safeRawSrc = sanitizeVideoSrc(src);
  const needsTicket = Boolean(safeRawSrc && isProtectedVideoProxySrc(safeRawSrc));

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    safeRawSrc && !needsTicket ? safeRawSrc : null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retrySeq, setRetrySeq] = useState(0);
  const autoRetriedRef = useRef(false);

  useEffect(() => {
    autoRetriedRef.current = false;
  }, [safeRawSrc, roomId, messageId, tweetId]);

  useEffect(() => {
    if (!safeRawSrc) {
      setResolvedSrc(null);
      setErrorMsg('不正な動画URLです');
      return;
    }
    if (!needsTicket) {
      setResolvedSrc(safeRawSrc);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setResolvedSrc(null);
    setErrorMsg(null);
    const context: VideoPlaybackContext = {
      ...(roomId ? { roomId } : {}),
      ...(messageId ? { messageId } : {}),
      ...(tweetId ? { tweetId } : {}),
    };

    resolveAuthorizedVideoSrc(safeRawSrc, context, retrySeq > 0)
      .then((authorizedUrl) => {
        if (!cancelled) {
          setResolvedSrc(authorizedUrl);
          setErrorMsg(null);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setResolvedSrc(null);
          setErrorMsg(err?.message || '動画の読み込みに失敗しました');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [safeRawSrc, needsTicket, roomId, messageId, tweetId, retrySeq]);

  const handleVideoError: React.ReactEventHandler<HTMLVideoElement> = (e) => {
    if (onError) {
      try {
        onError(e);
      } catch {}
    }
    if (safeRawSrc && needsTicket) {
      const context: VideoPlaybackContext = {
        ...(roomId ? { roomId } : {}),
        ...(messageId ? { messageId } : {}),
        ...(tweetId ? { tweetId } : {}),
      };
      invalidateVideoTicketCacheEntry(safeRawSrc, context);
      if (!autoRetriedRef.current) {
        autoRetriedRef.current = true;
        setRetrySeq((s) => s + 1);
        return;
      }
      setResolvedSrc(null);
      setErrorMsg('動画の再生に失敗しました（権限または通信を確認してください）');
    }
  };

  if (errorMsg) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 px-4 py-5 rounded-xl bg-slate-900/90 text-slate-200 text-xs text-center ${className || ''}`}
      >
        <span className="font-bold">{errorMsg}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            autoRetriedRef.current = false;
            if (safeRawSrc && needsTicket) {
              invalidateVideoTicketCacheEntry(safeRawSrc, {
                ...(roomId ? { roomId } : {}),
                ...(messageId ? { messageId } : {}),
                ...(tweetId ? { tweetId } : {}),
              });
            }
            setRetrySeq((s) => s + 1);
          }}
          className="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold border-0 cursor-pointer"
        >
          再読み込み
        </button>
      </div>
    );
  }

  if (!resolvedSrc) {
    return (
      <div
        className={`flex items-center justify-center px-4 py-6 rounded-xl bg-black/80 text-slate-300 text-xs font-bold ${className || ''}`}
      >
        <span>動画を準備中...</span>
      </div>
    );
  }

  return <video src={resolvedSrc} className={className} onError={handleVideoError} {...rest} />;
};
