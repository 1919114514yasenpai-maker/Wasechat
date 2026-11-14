import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import Icon from './Icon';

export function parseFriendQrPayload(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isValidUserId = (id: string) => /^[a-zA-Z0-9_\-]{1,48}$/.test(id);

  // 1. Custom URI scheme: wasechat:add:<userId> or wasechat://addFriend/<userId>
  if (trimmed.toLowerCase().startsWith('wasechat:')) {
    const match = trimmed.match(/(?:addFriend|add|friend)[:/]([a-zA-Z0-9_\-]{1,48})/i);
    if (match?.[1] && isValidUserId(match[1])) return match[1];
  }

  // 2. HTTPS/HTTP deep-link URL: https://.../?addFriend=<userId>
  try {
    const url = new URL(trimmed);
    const paramId = url.searchParams.get('addFriend') || url.searchParams.get('friend');
    if (paramId && isValidUserId(paramId.trim())) {
      return paramId.trim();
    }
  } catch {
    // Not a full URL
  }

  // 3. @userId or plain userId
  const stripped = trimmed.startsWith('@') ? trimmed.slice(1).trim() : trimmed;
  if (isValidUserId(stripped)) {
    return stripped;
  }

  return null;
}

export function buildFriendShareUrl(userId: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://wasechat-c6d1f.web.app';
  return `${origin}/?addFriend=${encodeURIComponent(userId)}`;
}

interface ScannedUserInfo {
  id: string;
  name?: string;
  statusMsg?: string;
  avatarUrl?: string;
  existsInDb: boolean;
}

interface FriendQrModalProps {
  isOpen: boolean;
  initialTab?: 'my_qr' | 'scan';
  targetUserId: string;
  currentLoginUserId: string;
  initialScannedId?: string | null;
  alreadyFriendsSet: Set<string>;
  lookupUserInDb: (userId: string) => Promise<ScannedUserInfo | null>;
  onAddFriend: (friendId: string, openChat?: boolean) => Promise<boolean>;
  onOpenDm: (friendId: string) => void;
  onShowToast: (msg: string) => void;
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
  targetUserId,
  currentLoginUserId,
  initialScannedId = null,
  alreadyFriendsSet,
  lookupUserInDb,
  onAddFriend,
  onOpenDm,
  onShowToast,
  onClose,
  styles,
  customCardStyle
}) => {
  const [activeTab, setActiveTab] = useState<'my_qr' | 'scan'>(initialTab);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [scannedResult, setScannedResult] = useState<ScannedUserInfo | null>(null);
  const [scanError, setScanError] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const shareUrl = buildFriendShareUrl(targetUserId);

  const stopCamera = () => {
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
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setActiveTab(initialScannedId ? 'scan' : initialTab);
    setScanError('');
    setCameraError('');
    if (initialScannedId) {
      handleDetectedPayload(initialScannedId);
    } else {
      setScannedResult(null);
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab, initialScannedId, targetUserId]);

  useEffect(() => {
    if (!isOpen || !targetUserId) return;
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
  }, [isOpen, shareUrl, targetUserId]);

  const handleDetectedPayload = async (rawPayload: string) => {
    const parsedId = parseFriendQrPayload(rawPayload);
    if (!parsedId) {
      setScanError('有効な Wasechat ユーザーQRコードではありません。');
      return;
    }
    if (parsedId === currentLoginUserId) {
      setScanError('あなた自身のQRコードです。他のユーザーのQRコードを読み取ってください。');
      stopCamera();
      return;
    }
    stopCamera();
    setScanError('');
    setIsLookingUp(true);
    try {
      const info = await lookupUserInDb(parsedId);
      if (!info || !info.existsInDb) {
        setScannedResult(null);
        setScanError(`ユーザー @${parsedId} が見つかりませんでした。`);
      } else {
        setScannedResult(info);
      }
    } catch {
      setScanError('ユーザー情報の取得に失敗しました。通信環境をご確認ください。');
    } finally {
      setIsLookingUp(false);
    }
  };

  const startCamera = async () => {
    setCameraError('');
    setScanError('');
    setScannedResult(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('このブラウザ・環境ではカメラを利用できません。「画像から読み取る」をお試しください。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.play().catch(() => {});

        const scanFrame = () => {
          if (!streamRef.current || !videoRef.current) return;
          const vid = videoRef.current;
          if (vid.readyState >= vid.HAVE_ENOUGH_DATA && vid.videoWidth > 0 && vid.videoHeight > 0) {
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
              if (code?.data) {
                handleDetectedPayload(code.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch (err: any) {
      stopCamera();
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError('カメラの使用が許可されていません。端末またはブラウザのカメラ権限を許可するか、「画像から読み取る」をご利用ください。');
      } else {
        setCameraError('カメラを起動できませんでした。「画像から読み取る」からスクリーンショット等で追加できます。');
      }
    }
  };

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
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onShowToast('友達追加リンクをコピーしました！');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onShowToast('コピーに失敗しました');
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `wasechat-qr-${targetUserId}.png`;
    link.click();
    onShowToast('QRコード画像を保存しました');
  };

  const handleShareInvite = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Wasechat (@${targetUserId})`,
          text: `@${targetUserId} を Wasechat で友達に追加しよう！`,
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

  const isScannedAlreadyFriend = scannedResult ? alreadyFriendsSet.has(scannedResult.id) : false;

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-[260] p-4 animate-fadeIn">
      <div
        className={`p-5 md:p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain} max-h-[90dvh] overflow-y-auto`}
        style={customCardStyle}
      >
        <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-2 text-purple-600 dark:text-purple-400">
            <Icon name="QrCode" size={18} />
            友達QRコード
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
            {targetUserId === currentLoginUserId ? 'マイQRコード' : `@${targetUserId} のQR`}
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
          <div className="space-y-4 animate-fadeIn">
            <div className="bg-gradient-to-br from-purple-600/10 via-indigo-500/10 to-teal-500/10 border border-purple-500/20 rounded-3xl p-5 flex flex-col items-center text-center">
              <div className="text-[10px] font-black tracking-widest uppercase text-purple-500 mb-2">
                Wasechat ID Card
              </div>
              <div className="bg-white p-3.5 rounded-2xl shadow-lg border border-slate-100">
                {qrError ? (
                  <div className="w-52 h-52 flex items-center justify-center text-xs font-bold text-rose-500">
                    {qrError}
                  </div>
                ) : qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for @${targetUserId}`}
                    className="w-52 h-52 block rounded-lg"
                  />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400 font-bold">
                    QR生成中...
                  </div>
                )}
              </div>
              <div className="mt-3 font-black text-base tracking-tight">@{targetUserId}</div>
              <p className={`text-[11px] ${styles.textMuted} mt-1 leading-relaxed`}>
                このQRコードを相手がスキャンすると、すぐに友達追加できます。
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className={`py-2.5 px-2 rounded-xl text-[11px] font-extrabold border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 flex flex-col items-center justify-center gap-1 cursor-pointer transition`}
              >
                <Icon name={copiedLink ? 'Check' : 'Copy'} size={15} className={copiedLink ? 'text-emerald-500' : 'text-purple-500'} />
                <span>{copiedLink ? 'コピー済み' : 'リンクコピー'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={!qrDataUrl}
                className={`py-2.5 px-2 rounded-xl text-[11px] font-extrabold border ${styles.borderMain} ${styles.bgInput} hover:border-purple-500 flex flex-col items-center justify-center gap-1 cursor-pointer transition disabled:opacity-50`}
              >
                <Icon name="Download" size={15} className="text-indigo-500" />
                <span>画像保存</span>
              </button>
              <button
                type="button"
                onClick={handleShareInvite}
                className="py-2.5 px-2 rounded-xl text-[11px] font-extrabold bg-purple-600 hover:bg-purple-700 text-white border-0 flex flex-col items-center justify-center gap-1 cursor-pointer transition shadow-sm"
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
                    {scannedResult.avatarUrl ? (
                      <img src={scannedResult.avatarUrl} alt={scannedResult.id} className="w-full h-full object-cover" />
                    ) : (
                      scannedResult.id.substring(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-[10px] font-black text-emerald-500 uppercase">ユーザーが見つかりました</div>
                    <div className="font-black text-base truncate">@{scannedResult.id}</div>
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
                        onOpenDm(scannedResult.id);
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
                        const ok = await onAddFriend(scannedResult.id, true);
                        setIsAdding(false);
                        if (ok) {
                          onClose();
                        }
                      }}
                      className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs border-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-md disabled:opacity-50"
                    >
                      <Icon name="UserPlus" size={15} />
                      {isAdding ? '追加中...' : '友達に追加してトークを開く'}
                    </button>
                    <button
                      type="button"
                      disabled={isAdding}
                      onClick={async () => {
                        setIsAdding(true);
                        const ok = await onAddFriend(scannedResult.id, false);
                        setIsAdding(false);
                        if (ok) {
                          setScannedResult(null);
                        }
                      }}
                      className={`w-full py-2 rounded-xl text-xs font-bold border ${styles.borderMain} ${styles.bgInput} cursor-pointer`}
                    >
                      友達に追加のみ
                    </button>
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
                  {cameraActive ? (
                    <>
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        autoPlay
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="w-44 h-44 border-2 border-purple-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] relative">
                          <div className="absolute inset-x-2 top-1/2 h-0.5 bg-purple-400/80 animate-pulse" />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="absolute bottom-3 px-4 py-1.5 rounded-full bg-black/70 text-white text-[11px] font-extrabold border border-white/20 cursor-pointer"
                      >
                        カメラを停止
                      </button>
                    </>
                  ) : (
                    <div className="p-6 text-center space-y-3">
                      <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-600/20 text-purple-400 flex items-center justify-center">
                        <Icon name="Camera" size={28} />
                      </div>
                      <div className="text-xs font-bold text-slate-300 leading-relaxed">
                        相手の「マイQRコード」をカメラで映すか、保存済みのQR画像を選択してください。
                      </div>
                      <button
                        type="button"
                        onClick={startCamera}
                        disabled={isLookingUp}
                        className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold rounded-xl text-xs border-0 cursor-pointer inline-flex items-center gap-1.5 shadow-md"
                      >
                        <Icon name="Camera" size={15} />
                        カメラを起動してスキャン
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
                    ユーザーを確認中...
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
