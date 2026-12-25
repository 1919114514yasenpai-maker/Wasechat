import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import Icon from '../../common/Icon';
import {
  buildSafetyQrPayload,
  verifySafetyQrMatch,
  type PeerKeyTrustStatus,
  type PeerSafetyVerificationRecord,
} from '../../../lib/security/safetyVerification';

export interface SafetyNumberVerifyModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  roomId: string;
  peerId: string;
  peerDisplayName: string;
  safetyNumber: string;
  trustStatus: PeerKeyTrustStatus;
  keyChangedFromVerified: boolean;
  verificationRecord: PeerSafetyVerificationRecord | null;
  onMarkVerified: () => void;
  onClearVerification: () => void;
  onCopyText?: (text: string, label: string) => void;
}

export const SafetyNumberVerifyModal: React.FC<SafetyNumberVerifyModalProps> = ({
  isOpen,
  onClose,
  isDark,
  roomId,
  peerId,
  peerDisplayName,
  safetyNumber,
  trustStatus,
  keyChangedFromVerified,
  verificationRecord,
  onMarkVerified,
  onClearVerification,
  onCopyText,
}) => {
  const [tab, setTab] = useState<'show' | 'scan'>('show');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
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
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setTab('show');
      setScanError('');
      setScanResult(null);
      return;
    }
    const payload = buildSafetyQrPayload(roomId, safetyNumber);
    if (!payload) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, roomId, safetyNumber, stopCamera]);

  useEffect(() => {
    if (tab !== 'scan') {
      stopCamera();
    }
  }, [tab, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleDecodedPayload = useCallback(
    (rawValue: string) => {
      const check = verifySafetyQrMatch(rawValue, roomId, safetyNumber);
      if (check.ok) {
        stopCamera();
        setScanError('');
        setScanResult({
          ok: true,
          message: 'QRコードが一致しました。相手の鍵が本人であることを確認できます。',
        });
        onMarkVerified();
      } else if (check.reason === 'room_mismatch') {
        setScanResult({
          ok: false,
          message: '別のDMルームの安全番号QRコードです。同じ相手とのトークで照合してください。',
        });
      } else if (check.reason === 'number_mismatch') {
        setScanResult({
          ok: false,
          message: '安全番号が一致しません！鍵のすり替えや未同期の可能性があります。',
        });
      } else {
        setScanResult({
          ok: false,
          message: 'Wasechat の安全番号QRコードではありません。',
        });
      }
    },
    [roomId, safetyNumber, stopCamera, onMarkVerified]
  );

  const startCamera = useCallback(async () => {
    setScanError('');
    setScanResult(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('このブラウザではカメラを利用できません。下の画像選択から照合できます。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }

      const BarcodeDetectorCtor =
        typeof window !== 'undefined' ? (window as any).BarcodeDetector : undefined;
      let detector: any = null;
      if (typeof BarcodeDetectorCtor === 'function') {
        try {
          detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
        } catch {
          detector = null;
        }
      }

      const scanFrame = async () => {
        if (!streamRef.current || !videoRef.current) return;
        const vid = videoRef.current;
        if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
          if (detector) {
            try {
              const codes = await detector.detect(vid);
              if (Array.isArray(codes) && codes[0]?.rawValue) {
                handleDecodedPayload(String(codes[0].rawValue));
                return;
              }
            } catch {}
          }
          const canvas = canvasRef.current;
          if (canvas) {
            const w = Math.min(vid.videoWidth, 640);
            const h = Math.round((vid.videoHeight / vid.videoWidth) * w);
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(vid, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
              if (decoded?.data) {
                handleDecodedPayload(decoded.data);
                return;
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(() => {
          void scanFrame();
        });
      };

      rafRef.current = requestAnimationFrame(() => {
        void scanFrame();
      });
    } catch {
      stopCamera();
      setScanError('カメラを起動できませんでした。権限を確認するか、QR画像から照合してください。');
    }
  }, [handleDecodedPayload, stopCamera]);

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    setScanResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setScanError('画像の解析に失敗しました。');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, canvas.width, canvas.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          handleDecodedPayload(decoded.data);
        } else {
          setScanError('画像からQRコードを検出できませんでした。');
        }
      };
      img.onerror = () => setScanError('画像を読み込めませんでした。');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden ${
          isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-black flex items-center gap-2">
              <Icon name="ShieldCheck" size={16} className="text-emerald-500 shrink-0" />
              <span className="truncate">安全番号の照合</span>
            </h3>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate mt-0.5">
              相手: {peerDisplayName || peerId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-500/15 bg-transparent border-0 cursor-pointer text-slate-400"
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {trustStatus === 'key_changed' && (
            <div className="p-3 rounded-2xl border bg-amber-500/10 border-amber-500/35 text-amber-700 dark:text-amber-300 text-xs font-bold leading-relaxed flex items-start gap-2">
              <Icon name="AlertTriangle" size={16} className="shrink-0 mt-0.5" />
              <div>
                <div className="font-black">
                  {keyChangedFromVerified
                    ? '検証済みの相手から公開鍵が変わっています'
                    : '以前の観測鍵から公開鍵が変わっています'}
                </div>
                <p className="text-[11px] opacity-90 mt-0.5">
                  機種変更やブラウザデータ消去でも発生しますが、念のため相手の端末とQRコードまたは12桁の数字を再照合してください。
                </p>
              </div>
            </div>
          )}

          {trustStatus === 'verified' && (
            <div className="p-3 rounded-2xl border bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Icon name="CheckCircle" size={16} className="shrink-0" />
                <div className="min-w-0">
                  <div className="font-black">本人確認済み</div>
                  {verificationRecord?.verifiedAt && (
                    <div className="text-[10px] opacity-80 truncate">
                      {new Date(verificationRecord.verifiedAt).toLocaleString('ja-JP')}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClearVerification}
                className="px-2.5 py-1 rounded-lg bg-slate-500/15 hover:bg-slate-500/25 text-[10px] font-black border-0 cursor-pointer text-inherit shrink-0"
              >
                解除
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-500/10">
            <button
              type="button"
              onClick={() => setTab('show')}
              className={`py-2 rounded-lg text-xs font-black border-0 cursor-pointer transition ${
                tab === 'show'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-transparent text-slate-500 dark:text-slate-300'
              }`}
            >
              QRを表示
            </button>
            <button
              type="button"
              onClick={() => setTab('scan')}
              className={`py-2 rounded-lg text-xs font-black border-0 cursor-pointer transition ${
                tab === 'scan'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-transparent text-slate-500 dark:text-slate-300'
              }`}
            >
              QRをスキャン
            </button>
          </div>

          {tab === 'show' ? (
            <div className="flex flex-col items-center space-y-3">
              <div className="p-3 rounded-2xl bg-white shadow-md border border-slate-200">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="安全番号QRコード" className="w-52 h-52 object-contain" />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center text-xs font-bold text-slate-400">
                    QR生成中...
                  </div>
                )}
              </div>
              <div className="w-full rounded-xl px-3.5 py-2.5 border bg-slate-500/5 border-slate-500/20 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-black text-slate-400">12桁の安全番号</div>
                  <div className="text-base font-mono font-black tracking-widest text-emerald-600 dark:text-emerald-400">
                    {safetyNumber}
                  </div>
                </div>
                {onCopyText && (
                  <button
                    type="button"
                    onClick={() => onCopyText(safetyNumber, '安全番号')}
                    className="p-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 border-0 cursor-pointer"
                  >
                    <Icon name="Copy" size={14} />
                  </button>
                )}
              </div>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center leading-relaxed">
                相手の画面に表示された安全番号と一致しているか確認し、問題なければ下から「検証済みにする」を押してください。
              </p>
              {trustStatus !== 'verified' && (
                <button
                  type="button"
                  onClick={onMarkVerified}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5"
                >
                  <Icon name="CheckCircle" size={15} />
                  <span>一致を確認して検証済みにする</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-square flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                {!cameraActive && (
                  <div className="p-5 text-center space-y-2.5 text-slate-300">
                    <Icon name="QrCode" size={32} className="mx-auto text-emerald-400" />
                    <p className="text-xs font-bold leading-relaxed">
                      相手の安全番号QRコードをカメラまたは画像で読み取って自動照合します。
                    </p>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black border-0 cursor-pointer"
                    >
                      カメラを起動
                    </button>
                  </div>
                )}
                {cameraActive && (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-black/70 text-white text-[11px] font-black border border-white/20 cursor-pointer"
                  >
                    停止
                  </button>
                )}
              </div>
              <canvas ref={canvasRef} className="hidden" />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleImageFile(e)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 rounded-xl bg-slate-500/15 hover:bg-slate-500/25 text-xs font-black border-0 cursor-pointer flex items-center justify-center gap-1.5 text-inherit"
              >
                <Icon name="Image" size={14} />
                <span>スクリーンショット・画像から照合</span>
              </button>
              {scanError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[11px] font-bold">
                  {scanError}
                </div>
              )}
              {scanResult && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold leading-relaxed ${
                    scanResult.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  {scanResult.message}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SafetyNumberVerifyModal;
