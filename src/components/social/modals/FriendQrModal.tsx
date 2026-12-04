import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import Icon from '../../common/Icon';
import { sanitizeImageSrc } from '../../../lib/security/quantumCrypto';

export type ParsedQrPayload =
  | { kind: 'token'; token: string }
  | { kind: 'legacy_static'; userId: string }
  | null;

const TOKEN_REGEX = /^[a-zA-Z0-9_\-]{16,64}$/;
const USER_ID_REGEX = /^[a-zA-Z0-9_\-]{1,48}$/;

export function parseFriendQrPayload(raw: string): ParsedQrPayload {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Custom URI scheme: wasechat:qr:<token> or wasechat://qr/<token>
  if (trimmed.toLowerCase().startsWith('wasechat:')) {
    const tokenMatch = trimmed.match(/qr[:/]([a-zA-Z0-9_\-]{16,64})/i);
    if (tokenMatch?.[1] && TOKEN_REGEX.test(tokenMatch[1])) {
      return { kind: 'token', token: tokenMatch[1] };
    }
    const legacyMatch = trimmed.match(/(?:addFriend|add|friend)[:/]([a-zA-Z0-9_\-]{1,48})/i);
    if (legacyMatch?.[1] && USER_ID_REGEX.test(legacyMatch[1])) {
      return { kind: 'legacy_static', userId: legacyMatch[1] };
    }
  }

  // 2. HTTPS/HTTP deep-link URL: https://.../?addFriendToken=<token>
  try {
    const url = new URL(trimmed);
    const tokenParam = (url.searchParams.get('addFriendToken') || url.searchParams.get('qrToken') || '').trim();
    if (tokenParam && TOKEN_REGEX.test(tokenParam)) {
      return { kind: 'token', token: tokenParam };
    }
    const legacyParam = (url.searchParams.get('addFriend') || url.searchParams.get('friend') || '').trim();
    if (legacyParam && USER_ID_REGEX.test(legacyParam)) {
      return { kind: 'legacy_static', userId: legacyParam };
    }
  } catch {
    // Not a full URL
  }

  // 3. Direct rotating token string (e.g. fqr_...)
  if (trimmed.startsWith('fqr_') && TOKEN_REGEX.test(trimmed)) {
    return { kind: 'token', token: trimmed };
  }

  // 4. Plain @userId or static ID (rejected for QR scanning to prevent replay)
  const stripped = trimmed.startsWith('@') ? trimmed.slice(1).trim() : trimmed;
  if (USER_ID_REGEX.test(stripped)) {
    return { kind: 'legacy_static', userId: stripped };
  }

  return null;
}

export function buildFriendShareUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://wasechat-c6d1f.web.app';
  return `${origin}/?addFriendToken=${encodeURIComponent(token)}`;
}

export interface IssuedQrToken {
  token: string;
  ownerId: string;
  createdAt: number;
  expiresAt: number;
}

export interface QrTokenLiveState {
  status: 'active' | 'used' | 'revoked' | 'missing';
  usedBy?: string;
}

export interface ScannedQrTokenInfo {
  token: string;
  ownerId: string;
  name?: string;
  statusMsg?: string;
  avatarUrl?: string;
  expiresAt: number;
}

interface FriendQrModalProps {
  isOpen: boolean;
  initialTab?: 'my_qr' | 'scan';
  currentLoginUserId: string;
  initialScannedToken?: string | null;
  alreadyFriendsSet: Set<string>;
  onIssueQrToken: () => Promise<IssuedQrToken>;
  onRevokeQrToken: (token: string) => Promise<void>;
  onSubscribeQrToken: (token: string, cb: (state: QrTokenLiveState) => void) => () => void;
  lookupQrTokenInDb: (token: string) => Promise<{
    ok: boolean;
    reason?: string;
    info?: ScannedQrTokenInfo;
  }>;
  onRedeemQrToken: (token: string, openChat?: boolean) => Promise<{ ok: boolean; ownerId?: string; error?: string }>;
  onOpenDm: (friendId: string) => void;
  onShowToast: (msg: string) => void;
  onOpenSettings?: () => void;
  onClose: () => void;
  styles: {
    bgCard: string;
    bgInput: string;
    borderMain: string;
    textMuted: string;
  };
  customCardStyle?: React.CSSProperties;
}

export const FriendQrModal: React.FC<FriendQrModalProps> = ({
  isOpen,
  initialTab = 'my_qr',
  currentLoginUserId,
  initialScannedToken = null,
  alreadyFriendsSet,
  onIssueQrToken,
  onRevokeQrToken,
  onSubscribeQrToken,
  lookupQrTokenInDb,
  onRedeemQrToken,
  onOpenDm,
  onShowToast,
  onOpenSettings,
  onClose,
  styles,
  customCardStyle
}) => {
  const [activeTab, setActiveTab] = useState<'my_qr' | 'scan'>(initialTab);
  const [activeToken, setActiveToken] = useState<IssuedQrToken | null>(null);
  const [isIssuingToken, setIsIssuingToken] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');
  const [rotationNotice, setRotationNotice] = useState<string>('');
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [copiedLink, setCopiedLink] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string>('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [scannedResult, setScannedResult] = useState<ScannedQrTokenInfo | null>(null);
  const [scanError, setScanError] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const cameraSessionRef = useRef<number>(0);
  const lastScanTimeRef = useRef<number>(0);
  const isScanningFrameRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rotatingRef = useRef<boolean>(false);

  const shareUrl = activeToken ? buildFriendShareUrl(activeToken.token) : '';

  const stopCamera = () => {
    cameraSessionRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {}
      videoRef.current.srcObject = null;
    }
    isScanningFrameRef.current = false;
    setIsStartingCamera(false);
    setCameraActive(false);
  };

  const issueFreshToken = async (opts?: { revokeOldToken?: string; notice?: string }) => {
    if (!currentLoginUserId || rotatingRef.current) return;
    rotatingRef.current = true;
    setIsIssuingToken(true);
    setQrError('');
    try {
      if (opts?.revokeOldToken) {
        await onRevokeQrToken(opts.revokeOldToken).catch(() => {});
      }
      const issued = await onIssueQrToken();
      setActiveToken(issued);
      setRemainingSec(Math.max(0, Math.floor((issued.expiresAt - Date.now()) / 1000)));
      if (opts?.notice) {
        setRotationNotice(opts.notice);
      }
    } catch (err: any) {
      setQrError(err?.message || 'ワンタイムQRコードの発行に失敗しました');
    } finally {
      setIsIssuingToken(false);
      rotatingRef.current = false;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setActiveTab(initialScannedToken ? 'scan' : initialTab);
    setScanError('');
    setCameraError('');
    setRotationNotice('');
    if (initialScannedToken) {
      handleDetectedPayload(`wasechat:qr:${initialScannedToken}`);
    } else {
      setScannedResult(null);
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab, initialScannedToken, currentLoginUserId]);

  // Ensure an active one-time QR token exists whenever viewing "My QR"
  useEffect(() => {
    if (!isOpen || !currentLoginUserId || activeTab !== 'my_qr') return;
    if (!activeToken || activeToken.ownerId !== currentLoginUserId || Date.now() >= activeToken.expiresAt - 5000) {
      issueFreshToken();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeTab, currentLoginUserId]);

  // Real-time listener: the instant another user scans/uses the active QR token, auto-rotate to a brand-new QR!
  useEffect(() => {
    if (!isOpen || !activeToken?.token) return;
    const watchedToken = activeToken.token;
    const unsub = onSubscribeQrToken(watchedToken, (state) => {
      if (state.status === 'used') {
        const who = state.usedBy ? `@${state.usedBy}` : '他のユーザー';
        const msg = `${who} が読み取ったため、古いQRを無効化し新しいQRコードに切り替えました 🔒`;
        onShowToast('QRコードが使用されたため、新しいQRに自動切り替えしました 🔒');
        issueFreshToken({ notice: msg });
      } else if (state.status === 'revoked') {
        if (!rotatingRef.current) {
          issueFreshToken({ notice: '以前のQRコードが無効化されたため、新しいQRを発行しました。' });
        }
      }
    });
    return () => {
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeToken?.token]);

  // Countdown timer & auto-rotation on expiry
  useEffect(() => {
    if (!isOpen || !activeToken || activeTab !== 'my_qr') return;
    const updateTick = () => {
      const rem = Math.max(0, Math.floor((activeToken.expiresAt - Date.now()) / 1000));
      setRemainingSec(rem);
      if (rem === 0 && !rotatingRef.current) {
        issueFreshToken({
          revokeOldToken: activeToken.token,
          notice: '有効期限切れのため、新しいワンタイムQRコードに自動更新しました。'
        });
      }
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeToken?.token, activeToken?.expiresAt, activeTab]);

  // Render QR PNG whenever shareUrl changes
  useEffect(() => {
    if (!isOpen || !shareUrl) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    setQrError('');
    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrError('QRコードの生成に失敗しました');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl]);

  const handleDetectedPayload = async (rawPayload: string) => {
    const parsed = parseFriendQrPayload(rawPayload);
    if (!parsed) {
      setScanError('有効な Wasechat 友達QRコードではありません。');
      return;
    }
    if (parsed.kind === 'legacy_static') {
      stopCamera();
      setScannedResult(null);
      setScanError(
        `旧形式の固定QR（@${parsed.userId}）はセキュリティ強化により無効化されています。相手の画面に表示された最新の「1回使い切りQRコード」を読み取ってください。`
      );
      return;
    }

    stopCamera();
    setScanError('');
    setIsLookingUp(true);
    try {
      const res = await lookupQrTokenInDb(parsed.token);
      if (!res.ok || !res.info) {
        setScannedResult(null);
        setScanError(res.reason || 'このQRコードは無効または既に使用済みです。');
      } else if (res.info.ownerId === currentLoginUserId) {
        setScannedResult(null);
        setScanError('あなた自身のQRコードです。他のユーザーのQRコードを読み取ってください。');
      } else {
        setScannedResult(res.info);
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
        setScanError('Firestoreの権限エラーによりQRコードを確認できませんでした。最新のルール（firestore.rules）の反映またはGoogle/メールでの再認証をご確認ください。');
      } else {
        setScanError('QRコードの検証に失敗しました。通信環境をご確認ください。');
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  const startCamera = async (requestedFacing?: 'environment' | 'user') => {
    const targetFacing = requestedFacing ?? facingMode;
    stopCamera();
    const sessionId = ++cameraSessionRef.current;
    setCameraError('');
    setScanError('');
    setScannedResult(null);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setCameraError('カメラ機能はHTTPS環境でのみ動作します。「画像から読み取る」をご利用ください。');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('このブラウザ・環境ではカメラを利用できません。「画像から読み取る」をお試しください。');
      return;
    }

    setIsStartingCamera(true);
    try {
      const constraintCandidates: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        {
          video: { facingMode: targetFacing },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      let stream: MediaStream | null = null;
      let lastErr: any = null;
      for (const constraints of constraintCandidates) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err: any) {
          lastErr = err;
          const errName = String(err?.name || '');
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
            throw err;
          }
        }
      }

      if (!stream) {
        throw lastErr || new Error('カメラストリームを取得できませんでした');
      }

      if (cameraSessionRef.current !== sessionId) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
        return;
      }

      streamRef.current = stream;
      setCameraActive(true);
    } catch (err: any) {
      stopCamera();
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('カメラの使用が許可されていません。Safari/ブラウザの設定からカメラ権限を許可するか、「画像から読み取る」をご利用ください。');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraError('利用可能なカメラが見つかりませんでした。「画像から読み取る」からQR画像を選択できます。');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setCameraError('カメラが他のアプリで使用中のため起動できませんでした。他アプリを閉じて再度お試しください。');
      } else {
        setCameraError('カメラを起動できませんでした。「画像から読み取る」からスクリーンショット等で追加できます。');
      }
    } finally {
      if (cameraSessionRef.current === sessionId) {
        setIsStartingCamera(false);
      }
    }
  };

  // Bind MediaStream to <video> and run resilient QR scan loop once cameraActive becomes true
  useEffect(() => {
    if (!isOpen || activeTab !== 'scan' || !cameraActive || !streamRef.current) {
      return;
    }

    const stream = streamRef.current;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    const sessionId = cameraSessionRef.current;

    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute('muted', 'true');
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.srcObject = stream;

    const tryPlay = () => {
      if (cancelled) return;
      video.play().catch(() => {});
    };

    const onLoadedMetadata = () => tryPlay();
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    tryPlay();

    const BarcodeDetectorCtor =
      typeof window !== 'undefined' ? (window as any).BarcodeDetector : undefined;
    let barcodeDetector: any = null;
    if (typeof BarcodeDetectorCtor === 'function') {
      try {
        barcodeDetector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
      } catch {
        barcodeDetector = null;
      }
    }

    const scanFrame = async () => {
      if (cancelled || cameraSessionRef.current !== sessionId || !streamRef.current || !videoRef.current) {
        return;
      }
      const vid = videoRef.current;
      const now = performance.now();

      if (
        !isScanningFrameRef.current &&
        now - lastScanTimeRef.current >= 90 &&
        vid.readyState >= vid.HAVE_CURRENT_DATA &&
        vid.videoWidth > 0 &&
        vid.videoHeight > 0
      ) {
        lastScanTimeRef.current = now;
        isScanningFrameRef.current = true;
        try {
          if (barcodeDetector) {
            try {
              const detected = await barcodeDetector.detect(vid);
              const val = detected?.[0]?.rawValue;
              if (val && !cancelled) {
                isScanningFrameRef.current = false;
                handleDetectedPayload(String(val));
                return;
              }
            } catch {
              // Fallback to jsQR
            }
          }

          const canvas = canvasRef.current || document.createElement('canvas');
          canvasRef.current = canvas;
          const maxDim = 640;
          const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
          const w = Math.max(1, Math.floor(vid.videoWidth * scale));
          const h = Math.max(1, Math.floor(vid.videoHeight * scale));
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(vid, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h);
            const code = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
            if (code?.data && !cancelled) {
              isScanningFrameRef.current = false;
              handleDetectedPayload(code.data);
              return;
            }
          }
        } catch {
          // Ignore transient frame read errors on Safari/iOS while stream initializes
        } finally {
          isScanningFrameRef.current = false;
        }
      }

      if (!cancelled && cameraSessionRef.current === sessionId) {
        rafRef.current = requestAnimationFrame(() => {
          void scanFrame();
        });
      }
    };

    rafRef.current = requestAnimationFrame(() => {
      void scanFrame();
    });

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeTab, cameraActive]);

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    setCameraError('');
    setIsLookingUp(true);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1024;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.floor(img.width * scale));
          const h = Math.max(1, Math.floor(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setIsLookingUp(false);
            setScanError('画像の解析に失敗しました。');
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const imgData = ctx.getImageData(0, 0, w, h);
          const code = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
          if (code?.data) {
            handleDetectedPayload(code.data);
          } else {
            setIsLookingUp(false);
            setScanError('画像からQRコードを検出できませんでした。QRコードがはっきり写った画像をお試しください。');
          }
        } catch {
          setIsLookingUp(false);
          setScanError('画像の読み込み中にエラーが発生しました。');
        }
      };
      img.onerror = () => {
        setIsLookingUp(false);
        setScanError('画像ファイルを開けませんでした。');
      };
      img.src = String(reader.result || '');
    };
    reader.onerror = () => {
      setIsLookingUp(false);
      setScanError('ファイルの読み込みに失敗しました。');
    };
    reader.readAsDataURL(file);
  };

  const handleCopyInvite = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onShowToast('1回限りの招待リンクをコピーしました！');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onShowToast('コピーに失敗しました');
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl || !activeToken) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `wasechat-qr-${currentLoginUserId}-${activeToken.token.slice(-6)}.png`;
    link.click();
    onShowToast('ワンタイムQRコード画像を保存しました');
  };

  const handleShareInvite = async () => {
    if (!shareUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Wasechat (@${currentLoginUserId})`,
          text: `@${currentLoginUserId} の1回限り招待リンクです。使用すると自動で別のQRに切り替わります。`,
          url: shareUrl
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    handleCopyInvite();
  };

  if (!isOpen) return null;

  const isScannedAlreadyFriend = scannedResult ? alreadyFriendsSet.has(scannedResult.ownerId) : false;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formattedCountdown = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-[260] p-4 animate-fadeIn">
      <div
        className={`p-5 md:p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain} max-h-[90dvh] overflow-y-auto`}
        style={customCardStyle}
      >
        <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-2 text-purple-600 dark:text-purple-400">
            <Icon name="QrCode" size={18} />
            ワンタイム友達QRコード
          </h3>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-1"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        {/* タブ切替 */}
        <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-2xl border border-slate-200 dark:border-slate-700/60">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setActiveTab('my_qr');
            }}
            className={`flex-1 py-2 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1.5 ${
              activeTab === 'my_qr'
                ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'
            }`}
          >
            <Icon name="QrCode" size={14} />
            マイQR（自動更新）
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('scan');
            }}
            className={`flex-1 py-2 text-xs font-black rounded-xl transition cursor-pointer border-0 flex items-center justify-center gap-1.5 ${
              activeTab === 'scan'
                ? 'bg-white dark:bg-slate-700 text-purple-600 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent'
            }`}
          >
            <Icon name="ScanLine" size={14} />
            QRを読み取る
          </button>
        </div>

        {activeTab === 'my_qr' ? (
          <div className="space-y-3.5 animate-fadeIn">
            {rotationNotice && (
              <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-[11px] font-extrabold flex items-start gap-2 leading-relaxed">
                <Icon name="ShieldCheck" size={16} className="shrink-0 mt-0.5" />
                <span>{rotationNotice}</span>
              </div>
            )}

            <div className="bg-gradient-to-br from-purple-600/10 via-indigo-500/10 to-teal-500/10 border border-purple-500/20 rounded-3xl p-5 flex flex-col items-center text-center">
              <div className="flex items-center justify-center gap-1.5 text-[10px] font-black tracking-wider uppercase text-emerald-600 dark:text-emerald-400 mb-2.5">
                <Icon name="Lock" size={12} />
                <span>1回使い切り・使用後自動切り替え</span>
              </div>

              <div className="bg-white p-3.5 rounded-2xl shadow-lg border border-slate-100 max-w-full">
                {qrError ? (
                  <div className="w-60 min-h-[13rem] flex flex-col items-center justify-center gap-3 text-xs font-bold text-rose-600 px-3 py-2 text-center leading-relaxed break-words">
                    <Icon name="AlertTriangle" size={24} className="text-rose-500 shrink-0" />
                    <span>{qrError}</span>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => issueFreshToken()}
                        disabled={isIssuingToken}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Icon name="RefreshCw" size={12} />
                        再試行
                      </button>
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white border-0 text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Icon name="Settings" size={12} />
                          設定を開く
                        </button>
                      )}
                    </div>
                  </div>
                ) : qrDataUrl && !isIssuingToken ? (
                  <img
                    src={qrDataUrl}
                    alt={`One-time QR code for @${currentLoginUserId}`}
                    className="w-52 h-52 block rounded-lg"
                  />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400 font-bold">
                    ワンタイムQR生成中...
                  </div>
                )}
              </div>

              <div className="mt-3 font-black text-base tracking-tight">@{currentLoginUserId}</div>

              {activeToken && (
                <div className="mt-1.5 flex items-center justify-center gap-3 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Icon name="Timer" size={12} className="text-purple-500" />
                    有効期限: {formattedCountdown}
                  </span>
                  <span className="font-mono opacity-80">ID: ...{activeToken.token.slice(-6)}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isIssuingToken}
                onClick={() =>
                  issueFreshToken({
                    revokeOldToken: activeToken?.token,
                    notice: '手動操作により古いQRを無効化し、新しいQRコードに切り替えました。'
                  })
                }
                className="mt-3 px-4 py-1.5 rounded-full text-[11px] font-extrabold bg-purple-600/15 hover:bg-purple-600/25 text-purple-600 dark:text-purple-300 border border-purple-500/30 cursor-pointer inline-flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Icon name="RefreshCw" size={13} className={isIssuingToken ? 'animate-spin' : ''} />
                今すぐ別のQRに切り替える
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                disabled={!shareUrl || isIssuingToken}
                className={`py-2.5 px-2 rounded-xl text-[11px] font-extrabold border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 flex flex-col items-center justify-center gap-1 cursor-pointer transition disabled:opacity-50`}
              >
                <Icon name={copiedLink ? 'Check' : 'Copy'} size={15} className={copiedLink ? 'text-emerald-500' : 'text-purple-500'} />
                <span>{copiedLink ? 'コピー済み' : 'リンクコピー'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={!qrDataUrl || isIssuingToken}
                className={`py-2.5 px-2 rounded-xl text-[11px] font-extrabold border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 flex flex-col items-center justify-center gap-1 cursor-pointer transition disabled:opacity-50`}
              >
                <Icon name="Download" size={15} className="text-indigo-500" />
                <span>画像保存</span>
              </button>
              <button
                type="button"
                onClick={handleShareInvite}
                disabled={!shareUrl || isIssuingToken}
                className="py-2.5 px-2 rounded-xl text-[11px] font-extrabold bg-purple-600 hover:bg-purple-700 text-white border-0 flex flex-col items-center justify-center gap-1 cursor-pointer transition shadow-sm disabled:opacity-50"
              >
                <Icon name="Share2" size={15} />
                <span>シェア</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 animate-fadeIn">
            {scannedResult ? (
              <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-purple-600 text-white font-black flex items-center justify-center text-sm shrink-0 overflow-hidden border border-white/20">
                    {sanitizeImageSrc(scannedResult.avatarUrl) ? (
                      <img src={sanitizeImageSrc(scannedResult.avatarUrl)!} alt={scannedResult.ownerId} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      scannedResult.ownerId.substring(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-[10px] font-black text-emerald-500 uppercase flex items-center gap-1">
                      <Icon name="ShieldCheck" size={12} />
                      1回限りの有効なQRコードを確認済み
                    </div>
                    <div className="font-black text-base truncate">@{scannedResult.ownerId}</div>
                    {scannedResult.statusMsg && (
                      <div className={`text-[11px] ${styles.textMuted} truncate`}>{scannedResult.statusMsg}</div>
                    )}
                  </div>
                </div>

                {isScannedAlreadyFriend ? (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Icon name="UserCheck" size={15} />
                      すでに友達に追加されています
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenDm(scannedResult.ownerId);
                        onClose();
                      }}
                      className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-md"
                    >
                      <Icon name="MessageSquare" size={15} />
                      トークを開く
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={isAdding}
                      onClick={async () => {
                        setIsAdding(true);
                        setScanError('');
                        const res = await onRedeemQrToken(scannedResult.token, true);
                        setIsAdding(false);
                        if (res.ok) {
                          setScannedResult(null);
                          onClose();
                        } else if (res.error) {
                          setScanError(res.error);
                        }
                      }}
                      className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-md disabled:opacity-50"
                    >
                      <Icon name="UserPlus" size={15} />
                      {isAdding ? '検証して追加中...' : '友達に追加してトークを開く'}
                    </button>
                    <button
                      type="button"
                      disabled={isAdding}
                      onClick={async () => {
                        setIsAdding(true);
                        setScanError('');
                        const res = await onRedeemQrToken(scannedResult.token, false);
                        setIsAdding(false);
                        if (res.ok) {
                          setScannedResult(null);
                        } else if (res.error) {
                          setScanError(res.error);
                        }
                      }}
                      className={`w-full py-2 rounded-xl text-xs font-bold border ${styles.borderMain} ${styles.bgInput} cursor-pointer`}
                    >
                      友達に追加のみ（このQRは無効化されます）
                    </button>
                    {scanError && (
                      <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-[11px] font-bold leading-relaxed">
                        {scanError}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setScannedResult(null);
                    setScanError('');
                  }}
                  className="w-full py-1.5 text-[11px] font-bold text-slate-400 hover:text-purple-500 bg-transparent border-0 cursor-pointer"
                >
                  別のQRコードをスキャンする
                </button>
              </div>
            ) : (
              <>
                <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-square max-h-64 w-full mx-auto flex flex-col items-center justify-center">
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    autoPlay
                    className={cameraActive ? 'w-full h-full object-cover' : 'hidden'}
                  />
                  {cameraActive ? (
                    <>
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="w-44 h-44 border-2 border-purple-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] relative">
                          <div className="absolute inset-x-2 top-1/2 h-0.5 bg-purple-400/80 animate-pulse" />
                        </div>
                      </div>
                      <div className="absolute bottom-3 inset-x-3 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
                            setFacingMode(nextFacing);
                            void startCamera(nextFacing);
                          }}
                          className="px-3 py-1.5 rounded-full bg-black/70 text-white text-[11px] font-extrabold border border-white/20 cursor-pointer inline-flex items-center gap-1"
                        >
                          <Icon name="RefreshCw" size={12} />
                          カメラ切替
                        </button>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="px-4 py-1.5 rounded-full bg-black/70 text-white text-[11px] font-extrabold border border-white/20 cursor-pointer"
                        >
                          カメラを停止
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="p-6 text-center space-y-3">
                      <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-600/20 text-purple-400 flex items-center justify-center">
                        <Icon name="Camera" size={28} />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void startCamera();
                        }}
                        disabled={isLookingUp || isStartingCamera}
                        className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs border-0 cursor-pointer inline-flex items-center gap-1.5 shadow-md disabled:opacity-60"
                      >
                        <Icon name={isStartingCamera ? 'RefreshCw' : 'Camera'} size={15} className={isStartingCamera ? 'animate-spin' : ''} />
                        {isStartingCamera ? 'カメラを起動中...' : 'カメラを起動してスキャン'}
                      </button>
                    </div>
                  )}
                </div>

                {cameraError && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-[11px] font-bold leading-relaxed">
                    {cameraError}
                  </div>
                )}

                {scanError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-[11px] font-bold leading-relaxed">
                    {scanError}
                  </div>
                )}

                {isLookingUp && (
                  <div className="text-center text-xs font-bold text-purple-500 py-1">
                    ワンタイムQRトークンを検証中...
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isLookingUp}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-extrabold border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 flex items-center justify-center gap-1.5 cursor-pointer transition`}
                  >
                    <Icon name="Upload" size={14} className="text-purple-500" />
                    画像から読み取る
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageFileChange}
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default FriendQrModal;
