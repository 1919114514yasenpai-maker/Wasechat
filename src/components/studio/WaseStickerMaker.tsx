import React, { useState, useEffect, useRef } from 'react';
import { fb } from '../../firebase/firebase';
import Icon from '../common/Icon';
import { safeStorage } from '../../lib/storage/storage';
import { sanitizeImageSrc, sanitizeMessageText } from '../../lib/security/quantumCrypto';
import { callEconomyApi } from '../../lib/social/economyApi';
import { confirmDialog } from '../../lib/ui/appDialog';
import { MAX_SHOP_COCREATORS, normalizeShopCoCreators } from '../../lib/social/creatorEconomy';
import { isBetaFeatureEnabled } from '../../lib/constants/appVersion';

const appId = 'c_68da442d1d346823_migration_html-842';
const STORAGE_KEY = "wase_sticker_maker_my_stickers";

const formatFirestoreErr = (err: any): string => {
  const raw = err?.message || String(err || '不明なエラー');
  let msg = raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      msg = parsed.error;
    }
  } catch {}
  if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
    return '権限エラー: Google/メールでの再認証、またはFirebase側への最新firestore.rulesの反映をご確認ください。';
  }
  if (msg.includes('exceeds the maximum allowed size')) {
    return '画像サイズが大きすぎます。枚数を減らすかシンプルな画像でお試しください。';
  }
  return msg;
};

const compressStickerImage = (dataUrl: string, maxDim = 300, maxBytes = 60000): Promise<string> => {
  return new Promise((resolve) => {
    if (!dataUrl || typeof dataUrl !== 'string') return resolve('');
    if (!dataUrl.startsWith('data:image/')) return resolve(dataUrl);
    if (dataUrl.length <= maxBytes && maxDim >= 512) return resolve(dataUrl);

    const img = new Image();
    img.onload = () => {
      const dims = [maxDim, Math.min(maxDim, 240), 192, 160];
      let best = '';
      for (const dim of dims) {
        const canvas = document.createElement('canvas');
        canvas.width = dim;
        canvas.height = dim;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.clearRect(0, 0, dim, dim);
        ctx.drawImage(img, 0, 0, dim, dim);

        for (const q of [0.85, 0.72, 0.58]) {
          const webp = canvas.toDataURL('image/webp', q);
          if (webp.startsWith('data:image/webp')) {
            if (!best || webp.length < best.length) best = webp;
            if (webp.length <= maxBytes) return resolve(webp);
          }
        }
        const png = canvas.toDataURL('image/png');
        if (!best || png.length < best.length) best = png;
        if (png.length <= maxBytes) return resolve(png);
      }
      resolve(best || dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};

const STICKER_PRESETS = [
  { category: "装飾", items: ["💖", "⭐", "🎉", "🔥", "✨", "🎀", "👑", "🍀", "🌸", "🍔", "🍺", "🐱", "🐶", "🐼", "🚀", "💡"] },
  { category: "吹き出し風", items: ["🗯️", "💭", "💬", "📢", "🎯", "🛑", "⚠️", "🆗", "🆒", "🆙", "🆕", "🎵", "🎨", "💢", "💤", "❕"] },
  { category: "感情", items: ["😀", "🤣", "😍", "😭", "😡", "😎", "🥺", "😱", "🥳", "🤔", "😴", "🤮", "💩", "👍", "👎", "🙏"] }
];

const PREMIUM_TEMPLATES = [
  { id: "tpl_frames_1", name: "豪華なフレーム飾り", price: 100, items: ["🪙", "✨金縁", "🏆", "🌟", "🎖️", "🎫", "🏵️", "💎"] },
  { id: "tpl_comic_1", name: "コミック風・集中線", price: 80, items: ["💥", "💦", "💢", "💨", "💫", "⚡", "✨", "🔊"] },
  { id: "tpl_word_1", name: "テキストテンプレート", price: 50, items: ["💮", "㊙️", "㊗️", "合格", "NG", "OK", "最高", "神"] }
];

interface WaseStickerMakerProps {
  loginUser: any;
  setLoginUser: (user: any) => void;
  isAdminUser?: boolean;
  theme: string;
  setTheme: (t: string) => void;
  showToast: (msg: string) => void;
  onBackToHome: () => void;
  onOpenSettings?: () => void;
  shopStickerPacks?: any[];
  shopThemes?: any[];
  dbUsers?: Record<string, any>;
  allFriends?: any[];
}

export default function WaseStickerMaker({ loginUser, setLoginUser, isAdminUser = false, theme, setTheme, showToast, onBackToHome, onOpenSettings, shopStickerPacks = [], shopThemes = [], dbUsers = {}, allFriends = [] }: WaseStickerMakerProps) {
  const [view, setView] = useState<"home" | "studio" | "pack-creator" | "theme-creator" | "admin">("home");
  const [isPending, setIsPending] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [adminError, setAdminError] = useState("");
  const [myStickers, setMyStickers] = useState<any[]>(() => {
    try {
      const saved = safeStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [selectedStickerIds, setSelectedStickers] = useState<string[]>([]);
  const [packTitle, setPackTitle] = useState("");
  const [packPrice, setPackPrice] = useState<number | string>(0);
  const [packCoverIndex, setPackCoverIndex] = useState(0);
  const [packCoCreators, setPackCoCreators] = useState<string[]>([]);
  const [packCoSearch, setPackCoSearch] = useState("");

  const [themeTitle, setThemeTitle] = useState("");
  const [themePrice, setThemePrice] = useState<number | string>(0);
  const [themeCoCreators, setThemeCoCreators] = useState<string[]>([]);
  const [themeCoSearch, setThemeCoSearch] = useState("");
  const [themeConfig, setThemeConfig] = useState({
    primary: "#8b5cf6",
    bgLight: "#f8fafc",
    textLight: "#1e293b",
    headerLight: "#ffffff",
    bgDark: "#0f172a",
    textDark: "#f8fafc",
    headerDark: "#1e293b"
  });
  const [previewMode, setPreviewMode] = useState<"light" | "dark">("light");

  const [activeApplications, setActiveApplications] = useState<any[]>([]);

  const [creationMode, setCreationMode] = useState<"sticker" | "emoji">("sticker");
  const [customEmojiName, setCustomEmojiName] = useState("");
  const [canvasBg, setCanvasBg] = useState("transparent");
  const [canvasItems, setCanvasItems] = useState<any[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState("photo");

  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);
  const [cropShape, setCropShape] = useState<"circle" | "square" | "none">("circle");
  const [eraserSize, setEraserSize] = useState(30);
  const [isEraserMode, setIsEraserMode] = useState(false);

  const [textInput, setTextInput] = useState("");
  const [textColor, setTextColor] = useState("#ffffff");
  const [textStrokeColor, setTextStrokeColor] = useState("#000000");
  const [textStrokeWidth, setTextStrokeWidth] = useState(6);
  const [textSize, setTextSize] = useState(32);
  const [customEmojiInput, setCustomEmojiInput] = useState("");
  const [emojiAddSize, setEmojiAddSize] = useState<number>(96);

  const [isDrawingActive, setIsDrawingActive] = useState(false);
  const [brushColor, setBrushColor] = useState("#ff0055");
  const [brushSize, setBrushSize] = useState(8);

  const drawingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });
  const photoCutCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isErasingPhotoRef = useRef(false);

  const dragStartPos = useRef({ x: 0, y: 0 });
  const dragStartItemPos = useRef({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);

  const getColRef = (colName: string) => fb.col(fb.db, 'artifacts', appId, 'public', 'data', colName);
  const getDocRef = (colName: string, docId: string) => fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);
  const getAuthUid = () => fb.auth.currentUser?.uid || loginUser?.authUid || '';
  const getMyStickersColRef = (uid: string) => fb.col(fb.db, 'artifacts', appId, 'public', 'data', `my_stickers_${uid}`);

  const isAdmin = Boolean(loginUser && isAdminUser);
  const currentFbUser = fb.auth.currentUser;
  const knownUids = Array.from(new Set([
    ...(loginUser?.authUid ? [loginUser.authUid] : []),
    ...(Array.isArray(loginUser?.authUids) ? loginUser.authUids : [])
  ].filter(Boolean)));
  const isSessionUidLinked = Boolean(currentFbUser?.uid && knownUids.includes(currentFbUser.uid));
  const needsAccountSync = Boolean(loginUser && (!currentFbUser?.uid || !isSessionUidLinked || (currentFbUser.isAnonymous && knownUids.length > 0 && !knownUids.includes(currentFbUser.uid))));

  useEffect(() => {
    if (!loginUser) return;
    const uid = fb.auth.currentUser?.uid;
    if (!uid) return;
    try {
      const unsub = fb.onSnap(
        getMyStickersColRef(uid),
        (snap) => {
          const remoteList: any[] = [];
          snap.forEach(doc => {
            remoteList.push({ id: doc.id, ...doc.data() });
          });
          setMyStickers(prev => {
            const mergedMap = new Map<string, any>();
            prev.forEach(s => { if (s && s.id) mergedMap.set(s.id, s); });
            remoteList.forEach(s => { if (s && s.id) mergedMap.set(s.id, s); });
            const sortedList = Array.from(mergedMap.values()).sort((a, b) => (b.time || 0) - (a.time || 0));
            try {
              safeStorage.setItem(STORAGE_KEY, JSON.stringify(sortedList));
            } catch {}
            return sortedList;
          });
        },
        (err) => {
          console.warn("My Stickers snapshot load warning:", err.message);
        }
      );
      return () => unsub();
    } catch (e) {
      console.error("Subscription to my_stickers failed:", e);
    }
  }, [loginUser?.id, fb.auth.currentUser?.uid]);

  useEffect(() => {
    if (!loginUser) return;
    const uid = fb.auth.currentUser?.uid;
    if (!uid) return;

    let unsubFallback: (() => void) | null = null;
    let active = true;

    const handleSnap = (snap: any) => {
      if (!active) return;
      const list: any[] = [];
      snap.forEach((doc: any) => {
        list.push({ id: doc.id, ...doc.data() });
      });
      setActiveApplications(list.sort((a, b) => (b.time || 0) - (a.time || 0)));
    };

    const subscribeUserOwn = () => {
      if (!active) return;
      const q = fb.query(getColRef('stamp_applications'), fb.where('authUid', '==', uid));
      unsubFallback = fb.onSnap(q, handleSnap, (err: any) => {
        console.warn("Own stamp_applications snapshot warning:", err?.message);
      });
    };

    try {
      if (isAdmin) {
        const unsubAdmin = fb.onSnap(getColRef('stamp_applications'), handleSnap, (err: any) => {
          console.warn("Admin stamp_applications snapshot fallback to own:", err?.message);
          subscribeUserOwn();
        });
        return () => {
          active = false;
          unsubAdmin();
          if (unsubFallback) unsubFallback();
        };
      } else {
        subscribeUserOwn();
        return () => {
          active = false;
          if (unsubFallback) unsubFallback();
        };
      }
    } catch (e) {
      console.error("Subscription to stamp_applications failed:", e);
    }
  }, [loginUser?.id, isAdmin, fb.auth.currentUser?.uid]);

  const handlePointerDownItem = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setSelectedItemId(id);
    const item = canvasItems.find(i => i.id === id);
    if (!item) return;

    isDraggingRef.current = true;
    dragStartPos.current = { x: e.clientX, y: e.clientY };
    dragStartItemPos.current = { x: item.x, y: item.y };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const container = document.getElementById('canvas-container');
      if (!container) return;
      const scaleFactor = 400 / container.clientWidth;

      const deltaX = (moveEvent.clientX - dragStartPos.current.x) * scaleFactor;
      const deltaY = (moveEvent.clientY - dragStartPos.current.y) * scaleFactor;

      setCanvasItems(prev => prev.map(i => {
        if (i.id === id) {
          return { ...i, x: dragStartItemPos.current.x + deltaX, y: dragStartItemPos.current.y + deltaY };
        }
        return i;
      }));
    };

    const handlePointerUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const handleResizeRotateDown = (id: string, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setSelectedItemId(id);
    const item = canvasItems.find(i => i.id === id);
    if (!item) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startSize = item.size;
    const startRotation = item.rotation || 0;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const container = document.getElementById('canvas-container');
      if (!container) return;
      const scaleFactor = 400 / container.clientWidth;

      const deltaY = (moveEvent.clientY - startY) * scaleFactor;
      const deltaX = (moveEvent.clientX - startX);

      let newSize = startSize + deltaY * 1.5;
      if (newSize < 20) newSize = 20;
      if (newSize > 800) newSize = 800;

      const newRotation = startRotation + deltaX;

      setCanvasItems(prev => prev.map(i => {
        if (i.id === id) return { ...i, size: newSize, rotation: newRotation };
        return i;
      }));
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const getEventCoords = (e: React.PointerEvent<HTMLCanvasElement> | PointerEvent, targetElement: HTMLCanvasElement) => {
    const rect = targetElement.getBoundingClientRect();
    const clientX = e.clientX;
    const clientY = e.clientY;
    const scaleX = targetElement.width / rect.width;
    const scaleY = targetElement.height / rect.height;
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  };

  const startNewSticker = () => {
    setCreationMode("sticker");
    setCustomEmojiName("");
    setCanvasItems([]);
    setUploadedImage(null);
    setSelectedItemId(null);
    setCanvasBg("transparent");
    setActiveTool("photo");
    setView("studio");
    setTimeout(() => clearDrawingCanvas(), 100);
  };

  const startNewCustomEmoji = () => {
    setCreationMode("emoji");
    setCustomEmojiName("");
    setCanvasItems([]);
    setUploadedImage(null);
    setSelectedItemId(null);
    setCanvasBg("transparent");
    setActiveTool("draw");
    setIsDrawingActive(true);
    setView("studio");
    setTimeout(() => clearDrawingCanvas(), 100);
  };

  const clearDrawingCanvas = () => {
    const drawCanvas = drawingCanvasRef.current;
    if (drawCanvas) {
      const ctx = drawCanvas.getContext('2d');
      ctx?.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = 800;
        canvas.height = 800;
        const ctx = canvas.getContext("2d");
        const scale = Math.min(800 / img.width, 800 / img.height);
        const x = (800 - img.width * scale) / 2;
        const y = (800 - img.height * scale) / 2;
        ctx?.drawImage(img, x, y, img.width * scale, img.height * scale);

        const dataUrl = canvas.toDataURL("image/png");
        setUploadedImage(dataUrl);
        setIsCropping(true);
        setIsEraserMode(false);
        setTimeout(() => initPhotoCutCanvas(dataUrl), 100);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const initPhotoCutCanvas = (imgData: string) => {
    const pCanvas = photoCutCanvasRef.current;
    if (!pCanvas) return;
    pCanvas.width = 800;
    pCanvas.height = 800;
    const ctx = pCanvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      ctx?.clearRect(0, 0, pCanvas.width, pCanvas.height);
      ctx?.drawImage(img, 0, 0, pCanvas.width, pCanvas.height);
    };
    img.src = imgData;
  };

  const handlePhotoEraserStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isEraserMode) return;
    const pCanvas = photoCutCanvasRef.current;
    if (!pCanvas) return;
    isErasingPhotoRef.current = true;
    const pos = getEventCoords(e, pCanvas);
    eraseAtPoint(pos.x, pos.y);
  };

  const handlePhotoEraserMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isErasingPhotoRef.current || !isEraserMode) return;
    const pCanvas = photoCutCanvasRef.current;
    if (!pCanvas) return;
    const pos = getEventCoords(e, pCanvas);
    eraseAtPoint(pos.x, pos.y);
  };

  const eraseAtPoint = (x: number, y: number) => {
    const pCanvas = photoCutCanvasRef.current;
    if (!pCanvas) return;
    const ctx = pCanvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, eraserSize, 0, Math.PI * 2);
    ctx.fill();
  };

  const applyCrop = () => {
    const pCanvas = photoCutCanvasRef.current;
    if (!pCanvas) return;

    const finalCanvas = document.createElement("canvas");
    finalCanvas.width = 800;
    finalCanvas.height = 800;
    const fCtx = finalCanvas.getContext("2d");
    if (!fCtx) return;

    fCtx.save();
    if (cropShape === "circle") {
      fCtx.beginPath();
      fCtx.arc(400, 400, 380, 0, Math.PI * 2);
      fCtx.clip();
      fCtx.drawImage(pCanvas, 0, 0, 800, 800);
    } else if (cropShape === "square") {
      fCtx.beginPath();
      fCtx.rect(20, 20, 760, 760);
      fCtx.clip();
      fCtx.drawImage(pCanvas, 0, 0, 800, 800);
    } else {
      fCtx.drawImage(pCanvas, 0, 0, 800, 800);
    }
    fCtx.restore();

    const newItem = {
      id: 'photo_' + Date.now(),
      type: 'photo',
      content: finalCanvas.toDataURL("image/png", 1.0),
      x: 100,
      y: 100,
      size: 240,
      rotation: 0
    };

    setCanvasItems([...canvasItems, newItem]);
    setSelectedItemId(newItem.id);
    setIsCropping(false);
    setUploadedImage(null);
    showToast("写真を追加しました！");
  };

  const handleAddText = () => {
    if (!textInput.trim()) return;
    const newItem = {
      id: 'text_' + Date.now(),
      type: 'text',
      content: textInput,
      x: 150,
      y: 200,
      size: textSize,
      color: textColor,
      strokeColor: textStrokeColor,
      strokeWidth: textStrokeWidth,
      rotation: 0
    };
    setCanvasItems([...canvasItems, newItem]);
    setSelectedItemId(newItem.id);
    setTextInput("");
    showToast("文字を追加しました！");
  };

  const handleDrawStart = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingActive) return;
    const drawCanvas = drawingCanvasRef.current;
    if (!drawCanvas) return;

    if (drawCanvas.width !== 800) {
      drawCanvas.width = 800;
      drawCanvas.height = 800;
    }

    isDrawingRef.current = true;
    const pos = getEventCoords(e, drawCanvas);
    lastPosRef.current = pos;

    const ctx = drawCanvas.getContext('2d');
    if (ctx) {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = brushColor;
      ctx.lineWidth = brushSize * 2;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    }
  };

  const handleDrawMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !isDrawingActive) return;
    const drawCanvas = drawingCanvasRef.current;
    if (!drawCanvas) return;
    const ctx = drawCanvas.getContext('2d');
    const pos = getEventCoords(e, drawCanvas);
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      lastPosRef.current = pos;
    }
  };

  const handleAddDeco = (emoji: string, customSize?: number) => {
    const clean = (emoji || '').trim();
    if (!clean) return;
    const size = customSize || emojiAddSize || 64;
    const pos = Math.max(20, Math.round((400 - size) / 2));
    const newItem = {
      id: 'deco_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: 'deco',
      content: clean,
      x: pos,
      y: pos,
      size,
      rotation: 0
    };
    setCanvasItems(prev => [...prev, newItem]);
    setSelectedItemId(newItem.id);
    showToast(`${clean} を追加しました！`);
  };

  const handleBuyTemplate = async (templateId: string, price: number) => {
    if (!loginUser) return;
    const tpl = PREMIUM_TEMPLATES.find((t) => t.id === templateId);
    const authPrice = tpl ? tpl.price : price;
    const cur = loginUser.unlockedTemplates || {};
    if (cur[templateId]) return showToast("購入済みです");
    const coins = loginUser.coins || 0;
    if (coins < authPrice) return showToast("コインが足りません");
    try {
      setIsPending(true);
      const res = await callEconomyApi('shop/buy', {
        userId: loginUser.id,
        type: 'template',
        itemId: templateId,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins) || !res?.unlocked || typeof res.unlocked !== 'object') {
        throw new Error('購入応答が不正です');
      }
      const nextUser = {
        ...loginUser,
        unlockedTemplates: res.unlocked,
        coins: res.coins,
      };
      setLoginUser(nextUser);
      showToast(res.alreadyOwned ? "購入済みです" : "テンプレートを獲得しました！");
    } catch (e: any) {
      showToast(e?.message || "テンプレート購入に失敗しました");
    } finally {
      setIsPending(false);
    }
  };

  const updateSelectedItem = (key: string, val: any) => {
    if (!selectedItemId) return;
    setCanvasItems(canvasItems.map(i => {
      if (i.id === selectedItemId) return { ...i, [key]: val };
      return i;
    }));
  };

  const deleteSelectedItem = () => {
    if (!selectedItemId) return;
    setCanvasItems(canvasItems.filter(i => i.id !== selectedItemId));
    setSelectedItemId(null);
  };

  const bringToFront = () => {
    if (!selectedItemId) return;
    const selected = canvasItems.find(i => i.id === selectedItemId);
    if (selected) {
      setCanvasItems([...canvasItems.filter(i => i.id !== selectedItemId), selected]);
    }
  };

  const sendToBack = () => {
    if (!selectedItemId) return;
    const selected = canvasItems.find(i => i.id === selectedItemId);
    if (selected) {
      setCanvasItems([selected, ...canvasItems.filter(i => i.id !== selectedItemId)]);
    }
  };

  const generateFinalStickerImage = (): Promise<string> => {
    return new Promise((resolve) => {
      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = 800;
      exportCanvas.height = 800;
      const ctx = exportCanvas.getContext("2d");
      if (!ctx) return resolve("");

      if (canvasBg !== "transparent") {
        ctx.fillStyle = canvasBg;
        ctx.fillRect(0, 0, 800, 800);
      }

      const renderAll = async () => {
        ctx.scale(2, 2);

        for (const item of canvasItems) {
          ctx.save();
          ctx.translate(item.x + item.size / 2, item.y + item.size / 2);
          ctx.rotate((item.rotation * Math.PI) / 180);
          ctx.translate(-(item.x + item.size / 2), -(item.y + item.size / 2));

          if (item.type === 'photo') {
            await new Promise<void>((res) => {
              const img = new Image();
              img.onload = () => {
                ctx.drawImage(img, item.x, item.y, item.size, item.size);
                res();
              };
              img.src = item.content;
            });
          } else if (item.type === 'text') {
            ctx.font = `bold ${item.size}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            const tx = item.x + item.size / 2;
            const ty = item.y + item.size / 2;
            if (item.strokeWidth > 0) {
              ctx.strokeStyle = item.strokeColor;
              ctx.lineWidth = item.strokeWidth;
              ctx.lineJoin = 'round';
              ctx.strokeText(item.content, tx, ty);
            }
            ctx.fillStyle = item.color;
            ctx.fillText(item.content, tx, ty);
          } else if (item.type === 'deco') {
            ctx.font = `${item.size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(item.content, item.x + item.size / 2, item.y + item.size / 2);
          }
          ctx.restore();
        }

        ctx.scale(0.5, 0.5);
        const drawCanvas = drawingCanvasRef.current;
        if (drawCanvas) ctx.drawImage(drawCanvas, 0, 0, 800, 800);

        resolve(exportCanvas.toDataURL("image/png", 1.0));
      };
      renderAll();
    });
  };

  const handleSaveSticker = async () => {
    if (!loginUser) {
      showToast("ログイン情報がありません。再度ログインしてください。");
      return;
    }
    setIsPending(true);
    try {
      const rawDataUrl = await generateFinalStickerImage();
      const isEmojiMode = creationMode === "emoji";
      const compactDataUrl = isEmojiMode
        ? await compressStickerImage(rawDataUrl, 128, 32000)
        : await compressStickerImage(rawDataUrl, 400, 180000);

      let uid = fb.auth.currentUser?.uid;
      if (!uid) {
        try {
          const cred = await fb.signAnon(fb.auth);
          uid = cred.user?.uid;
        } catch {}
      }

      const cleanEmojiName = customEmojiName.trim().replace(/[^a-zA-Z0-9_\-\u3040-\u30ff\u4e00-\u9faf]/g, '').slice(0, 16) || `emoji_${Date.now().toString().slice(-4)}`;
      const stickerId = (isEmojiMode ? 'emoji_' : 'sticker_') + Date.now();
      const newSticker = {
        id: stickerId,
        imageUrl: compactDataUrl,
        createdAt: new Date().toLocaleDateString('ja-JP'),
        time: Date.now(),
        bg: canvasBg,
        itemsCount: canvasItems.length,
        isCustomEmoji: isEmojiMode,
        ...(isEmojiMode ? { emojiName: cleanEmojiName } : {})
      };

      const updated = [newSticker, ...myStickers];
      setMyStickers(updated);
      try {
        safeStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {}

      if (uid) {
        try {
          await fb.setDoc(
            fb.doc(fb.db, 'artifacts', appId, 'public', 'data', `my_stickers_${uid}`, stickerId),
            newSticker
          );
          showToast(isEmojiMode ? `オリジナル絵文字「:${cleanEmojiName}:」を保存しました！チャットの絵文字タブからすぐ使えます ✨` : "クラウドマイスタンプに保存しました！ 🎉");
          setView("home");
          return;
        } catch (e) {
          console.warn("Cloud sticker save fallback to local:", e);
        }
      }
      showToast(isEmojiMode ? `オリジナル絵文字「:${cleanEmojiName}:」を保存しました！ ✨` : "マイスタンプを保存しました！");
      setView("home");
    } finally {
      setIsPending(false);
    }
  };

  const downloadSticker = (dataUrl: string) => {
    const link = document.createElement("a");
    link.download = "my_wase_sticker_hq.png";
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("ダウンロードを開始しました！");
  };

  const handleDeleteStickerFromGallery = async (id: string) => {
    const filtered = myStickers.filter(s => s.id !== id);
    setMyStickers(filtered);
    try {
      safeStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    } catch {}

    const uid = getAuthUid();
    if (loginUser && uid) {
      try {
        await fb.del(
          fb.doc(fb.db, 'artifacts', appId, 'public', 'data', `my_stickers_${uid}`, id)
        );
        showToast("スタンプを削除しました");
      } catch (e) {
        console.warn("Remote delete warning:", e);
        showToast("スタンプを削除しました");
      }
    } else {
      showToast("スタンプを削除しました");
    }
  };

  const handleToggleSelectStickerForPack = (stickerId: string) => {
    if (selectedStickerIds.includes(stickerId)) {
      setSelectedStickers(selectedStickerIds.filter(id => id !== stickerId));
    } else {
      if (selectedStickerIds.length >= 12) {
        showToast("一度にパックにできるのは最大12個までです。");
        return;
      }
      setSelectedStickers([...selectedStickerIds, stickerId]);
    }
  };

  const startPackCreation = () => {
    setSubmitError("");
    setSelectedStickers([]);
    setPackTitle("");
    setPackPrice(0);
    setPackCoverIndex(0);
    setView("pack-creator");
  };

  const startThemeCreation = () => {
    setSubmitError("");
    setThemeTitle("");
    setThemePrice(0);
    setThemeConfig({
      primary: "#8b5cf6",
      bgLight: "#f8fafc",
      textLight: "#1e293b",
      headerLight: "#ffffff",
      bgDark: "#0f172a",
      textDark: "#f8fafc",
      headerDark: "#1e293b"
    });
    setPreviewMode("light");
    setView("theme-creator");
  };

  const generateThemeCover = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 400;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    ctx.fillStyle = themeConfig.bgLight;
    ctx.fillRect(0, 0, 400, 400);

    ctx.fillStyle = themeConfig.headerLight;
    ctx.fillRect(0, 0, 400, 100);

    ctx.fillStyle = themeConfig.primary;
    ctx.beginPath();
    ctx.arc(200, 250, 80, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 60px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Aa", 200, 250);

    return canvas.toDataURL("image/png");
  };

  const handleSubmitThemeApplication = async () => {
    const cleanTitle = sanitizeMessageText(themeTitle).trim().slice(0, 64);
    if (!cleanTitle) return showToast("着せ替えの名前を入力してください。");
    if (!loginUser?.id) return showToast("ログインが必要です。");

    setSubmitError("");
    setIsPending(true);
    try {
      let authUid = fb.auth.currentUser?.uid;
      if (!authUid) {
        const cred = await fb.signAnon(fb.auth);
        authUid = cred.user?.uid;
      }
      if (!authUid) throw new Error("認証セッションを取得できませんでした。再ログインしてください。");

      const rawCover = generateThemeCover();
      const coverImg = sanitizeImageSrc(await compressStickerImage(rawCover, 320, 80000)) || rawCover;
      const safePrice = Math.max(0, Math.min(100000, parseInt(String(themePrice), 10) || 0));

      const normalizedCo = isBetaFeatureEnabled('collaborative_shop') ? normalizeShopCoCreators(themeCoCreators, loginUser.id) : [];
      const applicationData: Record<string, any> = {
        id: 'app_theme_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        u: loginUser.id,
        applicantId: loginUser.id,
        authUid,
        title: cleanTitle,
        price: safePrice,
        imageUrl: coverImg,
        themeConfig: {
          primary: String(themeConfig.primary || '#8b5cf6').slice(0, 32),
          bgLight: String(themeConfig.bgLight || '#f8fafc').slice(0, 32),
          textLight: String(themeConfig.textLight || '#1e293b').slice(0, 32),
          headerLight: String(themeConfig.headerLight || '#ffffff').slice(0, 32),
          bgDark: String(themeConfig.bgDark || '#0f172a').slice(0, 32),
          textDark: String(themeConfig.textDark || '#f8fafc').slice(0, 32),
          headerDark: String(themeConfig.headerDark || '#1e293b').slice(0, 32),
        },
        status: "pending",
        isTheme: true,
        time: Date.now()
      };
      if (normalizedCo.length > 0) applicationData.coCreators = normalizedCo;

      await fb.setDoc(getDocRef('stamp_applications', applicationData.id), applicationData);
      setActiveApplications(prev => [applicationData, ...prev.filter(a => a.id !== applicationData.id)]);
      setThemeCoCreators([]);
      setThemeCoSearch("");
      showToast("Wasechat管理者に着せ替え申請を送信しました！審査後にショップに登録されます。");
      setView("home");
    } catch (e: any) {
      console.error("Theme application error:", e);
      const formatted = formatFirestoreErr(e);
      setSubmitError(formatted);
      showToast("申請エラー: " + formatted);
    } finally {
      setIsPending(false);
    }
  };

  const handleSubmitPackApplication = async () => {
    const cleanTitle = sanitizeMessageText(packTitle).trim().slice(0, 64);
    if (!cleanTitle) return showToast("パックの名前を入力してください。");
    if (selectedStickerIds.length === 0) return showToast("スタンプを1つ以上選択してください。");
    if (!loginUser?.id) return showToast("ログインが必要です。");

    setSubmitError("");
    setIsPending(true);
    try {
      let authUid = fb.auth.currentUser?.uid;
      if (!authUid) {
        const cred = await fb.signAnon(fb.auth);
        authUid = cred.user?.uid;
      }
      if (!authUid) throw new Error("認証セッションを取得できませんでした。再ログインしてください。");

      const selectedStickers = myStickers.filter(s => selectedStickerIds.includes(s.id)).slice(0, 12);
      if (selectedStickers.length === 0) {
        showToast("選択されたスタンプが見つかりませんでした。");
        setIsPending(false);
        return;
      }

      const perStickerBudget = Math.max(25000, Math.floor(650000 / selectedStickers.length));
      const compressedUrls: string[] = [];
      for (const s of selectedStickers) {
        const compressed = await compressStickerImage(s.imageUrl, 280, perStickerBudget);
        const safeUrl = sanitizeImageSrc(compressed);
        if (safeUrl) compressedUrls.push(safeUrl);
      }

      if (compressedUrls.length === 0) {
        showToast("有効なスタンプ画像がありません。");
        setIsPending(false);
        return;
      }

      const safeCoverIdx = packCoverIndex >= 0 && packCoverIndex < compressedUrls.length ? packCoverIndex : 0;
      const coverImg = compressedUrls[safeCoverIdx] || compressedUrls[0];
      const safePrice = Math.max(0, Math.min(100000, parseInt(String(packPrice), 10) || 0));

      const normalizedCo = isBetaFeatureEnabled('collaborative_shop') ? normalizeShopCoCreators(packCoCreators, loginUser.id) : [];
      const applicationData: Record<string, any> = {
        id: 'app_pack_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        u: loginUser.id,
        applicantId: loginUser.id,
        authUid,
        title: cleanTitle,
        price: safePrice,
        imageUrl: coverImg,
        items: compressedUrls,
        status: "pending",
        isPack: true,
        time: Date.now()
      };
      if (normalizedCo.length > 0) applicationData.coCreators = normalizedCo;

      const byteSize = new TextEncoder().encode(JSON.stringify(applicationData)).length;
      if (byteSize > 950000) {
        const tighterBudget = Math.floor(600000 / compressedUrls.length);
        const tighterUrls = await Promise.all(
          compressedUrls.map(u => compressStickerImage(u, 200, tighterBudget))
        );
        applicationData.items = tighterUrls;
        applicationData.imageUrl = tighterUrls[safeCoverIdx] || tighterUrls[0];
      }

      await fb.setDoc(getDocRef('stamp_applications', applicationData.id), applicationData);
      setActiveApplications(prev => [applicationData, ...prev.filter(a => a.id !== applicationData.id)]);
      setPackCoCreators([]);
      setPackCoSearch("");
      showToast("Wasechat管理者にスタンプパック申請を送信しました！審査後にWasechatショップに一括登録されます。");
      setView("home");
    } catch (e: any) {
      console.error("Pack application error:", e);
      const formatted = formatFirestoreErr(e);
      setSubmitError(formatted);
      showToast("申請エラー: " + formatted);
    } finally {
      setIsPending(false);
    }
  };

  const handleApproveSticker = async (app: any) => {
    if (!isAdmin) return;
    setAdminError("");
    setIsPending(true);
    try {
      const rawCreator = String(app.applicantId || app.u || '').trim();
      const validCreator = /^[a-zA-Z0-9_\-]{1,48}$/.test(rawCreator) ? rawCreator : undefined;
      const safePrice = Math.max(0, Math.min(100000, Math.floor(Number(app.price) || 0)));
      const cleanName = sanitizeMessageText(app.title || '無題').trim().slice(0, 64) || '無題';
      const safeAppIdSuffix = String(app.id || Date.now()).replace(/[^a-zA-Z0-9_\-]/g, '_');

      if (app.isTheme) {
        const shopThemeId = ('theme_' + safeAppIdSuffix).slice(0, 128);
        const tc = app.themeConfig && typeof app.themeConfig === 'object' ? app.themeConfig : {};
        const normalizedThemeConfig: Record<string, string> = {
          primary: String(tc.primary || '#8b5cf6').slice(0, 32),
          bgLight: String(tc.bgLight || '#f8fafc').slice(0, 32),
          textLight: String(tc.textLight || '#1e293b').slice(0, 32),
          headerLight: String(tc.headerLight || '#ffffff').slice(0, 32),
          bgDark: String(tc.bgDark || '#0f172a').slice(0, 32),
          textDark: String(tc.textDark || '#f8fafc').slice(0, 32),
          headerDark: String(tc.headerDark || '#1e293b').slice(0, 32),
        };
        if (typeof tc.primaryHover === 'string' && tc.primaryHover) {
          normalizedThemeConfig.primaryHover = tc.primaryHover.slice(0, 32);
        }

        let safeImageUrl = typeof app.imageUrl === 'string' ? (sanitizeImageSrc(app.imageUrl) || app.imageUrl) : '';
        if (safeImageUrl.length > 500000) {
          safeImageUrl = await compressStickerImage(safeImageUrl, 280, 200000);
        }

        const themeDoc: Record<string, any> = {
          id: shopThemeId,
          name: cleanName,
          price: safePrice,
          themeConfig: normalizedThemeConfig,
          imageUrl: safeImageUrl || '',
          time: Date.now()
        };
        if (validCreator) themeDoc.creator = validCreator;
        const normalizedCo = normalizeShopCoCreators(app.coCreators, validCreator);
        if (normalizedCo.length > 0) themeDoc.coCreators = normalizedCo;

        await fb.setDoc(getDocRef('shop_themes', shopThemeId), themeDoc);
        await fb.upd(getDocRef('stamp_applications', app.id), { status: "approved" });
        setActiveApplications(prev => prev.map(a => a.id === app.id ? { ...a, status: "approved" } : a));
        showToast("着せ替えを承認し、Wasechatショップに配信しました！ 🎨");
      } else {
        const shopStickerPackId = ('pack_' + safeAppIdSuffix).slice(0, 128);
        const rawItemsSource = app.isPack && Array.isArray(app.items) && app.items.length > 0
          ? app.items
          : (app.imageUrl ? [app.imageUrl] : []);
        const cleanedItems: string[] = [];
        const perItemBudget = Math.max(25000, Math.floor(550000 / Math.max(1, Math.min(20, rawItemsSource.length))));
        for (const item of rawItemsSource.slice(0, 20)) {
          if (typeof item !== 'string' || !item.trim()) continue;
          const sanitized = sanitizeImageSrc(item) || item;
          if (sanitized.length > 300000) {
            cleanedItems.push(await compressStickerImage(sanitized, 240, perItemBudget));
          } else {
            cleanedItems.push(sanitized);
          }
        }
        if (cleanedItems.length === 0) {
          cleanedItems.push("🎨");
        }

        let safeCoverUrl = typeof app.imageUrl === 'string' ? (sanitizeImageSrc(app.imageUrl) || app.imageUrl) : cleanedItems[0];
        if (safeCoverUrl.length > 500000) {
          safeCoverUrl = await compressStickerImage(safeCoverUrl, 240, 200000);
        }

        const stickerDoc: Record<string, any> = {
          id: shopStickerPackId,
          name: cleanName,
          price: safePrice,
          icon: "🎨",
          imageUrl: safeCoverUrl || '',
          items: cleanedItems,
          time: Date.now()
        };
        if (validCreator) stickerDoc.creator = validCreator;
        const normalizedCo = normalizeShopCoCreators(app.coCreators, validCreator);
        if (normalizedCo.length > 0) stickerDoc.coCreators = normalizedCo;

        await fb.setDoc(getDocRef('shop_stickers', shopStickerPackId), stickerDoc);
        await fb.upd(getDocRef('stamp_applications', app.id), { status: "approved" });
        setActiveApplications(prev => prev.map(a => a.id === app.id ? { ...a, status: "approved" } : a));
        showToast("スタンプパックを承認し、Wasechatスタンプショップに配信しました！ 🎉");
      }
    } catch (e: any) {
      console.error("Shop registration failed:", e);
      const formatted = formatFirestoreErr(e);
      setAdminError(formatted);
      showToast("配信エラー: " + formatted);
    } finally {
      setIsPending(false);
    }
  };

  const handleRejectSticker = async (app: any) => {
    if (!isAdmin) return;
    setAdminError("");
    setIsPending(true);
    try {
      await fb.upd(getDocRef('stamp_applications', app.id), { status: "rejected" });
      setActiveApplications(prev => prev.map(a => a.id === app.id ? { ...a, status: "rejected" } : a));
      showToast("申請を却下しました");
    } catch (e: any) {
      console.error("Reject failed:", e);
      const formatted = formatFirestoreErr(e);
      setAdminError(formatted);
      showToast("却下エラー: " + formatted);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col justify-between overflow-hidden relative">
      <style>{`
        .checkerboard-bg {
          background-image: linear-gradient(45deg, #e2e8f0 25%, transparent 25%), 
                            linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), 
                            linear-gradient(45deg, transparent 75%, #e2e8f0 75%), 
                            linear-gradient(-45deg, transparent 75%, #e2e8f0 75%);
          background-size: 16px 16px;
          background-position: 0 0, 0 8px, 8px -8px, -8px 0px;
          background-color: #f8fafc;
        }
        .dark .checkerboard-bg {
          background-image: linear-gradient(45deg, #1e293b 25%, transparent 25%), 
                            linear-gradient(-45deg, #1e293b 25%, transparent 25%), 
                            linear-gradient(45deg, transparent 75%, #1e293b 75%), 
                            linear-gradient(-45deg, transparent 75%, #1e293b 75%);
          background-color: #0f172a;
        }
      `}</style>

      <div className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between px-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md z-30 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="p-1 px-2 bg-green-500 rounded-lg text-white font-bold text-xs flex items-center justify-center gap-1">
            <Icon name="Smile" size={14} className="stroke-[2.5]" />
          </span>
          <span className="font-black text-sm text-green-500">Sticker Studio</span>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <button 
              onClick={() => setView(view === "admin" ? "home" : "admin")} 
              className={`px-3 py-1 rounded-lg text-[10px] font-bold transition flex items-center gap-1 ${
                view === "admin" ? "bg-red-500 text-white" : "bg-red-500/10 text-red-500 hover:bg-red-500/15"
              }`}
            >
              <Icon name="ShieldAlert" size={12} /> 掲載申請審査 ({activeApplications.filter(a => a.status === "pending").length})
            </button>
          )}
          {view !== "home" && (
            <button 
              onClick={() => setView("home")} 
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-bold transition flex items-center gap-1"
            >
              <Icon name="Home" size={12} /> スタジオホーム
            </button>
          )}
          <button 
            onClick={onBackToHome} 
            className="px-3 py-1 rounded-lg bg-green-500 hover:bg-green-600 text-white text-[10px] font-bold transition flex items-center gap-1"
          >
            <Icon name="ArrowLeft" size={12} /> SNSに戻る
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-2 md:p-4 text-slate-800 dark:text-slate-100">
        
        {view === "home" && (
          <div className="max-w-4xl mx-auto space-y-6 py-4">
            <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-tr from-green-500 to-emerald-600 text-white text-center space-y-4 shadow-lg">
              <h2 className="text-xl md:text-2xl font-black tracking-tight flex items-center justify-center gap-2">
                <Icon name="Sparkles" /> 自作スタンプ＆テーマクリエイター
              </h2>
              <div className="pt-2 flex flex-wrap justify-center gap-2">
                <button onClick={startNewSticker} className="px-5 py-2.5 bg-white text-green-600 font-black rounded-xl shadow hover:scale-[1.03] active:scale-95 transition-all text-xs inline-flex items-center gap-2.5">
                  <Icon name="PlusCircle" size={14} /> スタンプを作成
                </button>
                <button onClick={startNewCustomEmoji} className="px-5 py-2.5 bg-amber-400 text-slate-900 font-black rounded-xl shadow hover:scale-[1.03] active:scale-95 transition-all text-xs inline-flex items-center gap-2">
                  <Icon name="Smile" size={14} /> オリジナル絵文字を作成
                </button>
                <button onClick={startPackCreation} disabled={myStickers.length === 0} className="px-5 py-2.5 bg-green-950/40 border border-green-400/30 text-white hover:bg-green-950/60 font-black rounded-xl shadow hover:scale-[1.03] active:scale-95 transition-all text-xs inline-flex items-center gap-2.5 disabled:opacity-40 disabled:pointer-events-none">
                  <Icon name="PackagePlus" size={14} /> スタンプパック化 📦
                </button>
                <button onClick={startThemeCreation} className="px-5 py-2.5 bg-purple-950/40 border border-purple-400/30 text-white hover:bg-purple-950/60 font-black rounded-xl shadow hover:scale-[1.03] active:scale-95 transition-all text-xs inline-flex items-center gap-2.5">
                  <Icon name="Palette" size={14} /> 着せ替え（カラーテーマ） 🎨
                </button>
              </div>
            </div>

            <div className="space-y-6">
              <div>
                <div className="flex justify-between items-center border-b border-slate-205 dark:border-slate-800 pb-2 mb-4">
                  <h3 className="text-xs font-black flex items-center gap-1.5"><Icon name="Store" className="text-purple-500" /> マイ着せ替え・パック申請台帳 ({activeApplications.filter(a => a.applicantId === loginUser?.id || a.u === loginUser?.id).length}件)</h3>
                </div>
                {activeApplications.filter(a => a.applicantId === loginUser?.id || a.u === loginUser?.id).length === 0 ? (
                  <div className="text-center py-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-slate-400 text-xs shadow-sm">
                    申請中のテーマやスタンプパックはありません。
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeApplications.filter(a => a.applicantId === loginUser?.id || a.u === loginUser?.id).map(app => (
                      <div key={app.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-2xl shadow-sm flex items-center gap-3">
                        <div className="w-12 h-12 shrink-0 checkerboard-bg rounded-lg border flex items-center justify-center p-1">
                          {sanitizeImageSrc(app.imageUrl) && <img src={sanitizeImageSrc(app.imageUrl)!} className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" />}
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className={`w-max px-1.5 py-0.5 rounded text-[8px] font-black uppercase text-white ${app.isTheme ? 'bg-indigo-500' : 'bg-purple-500'}`}>{app.isTheme ? "🎨 テーマ" : "📦 パック"}</span>
                            {app.status === 'approved' && (() => {
                              const shopData = app.isTheme ? shopThemes.find(t => t.id === `theme_${app.id}`) : shopStickerPacks.find(p => p.id === `pack_${app.id}`);
                              const sCount = shopData?.salesCount || 0;
                              return <span className="text-[10px] text-pink-500 font-bold bg-pink-500/10 px-1.5 rounded-full inline-flex items-center gap-0.5"><Icon name="ShoppingCart" size={10} /> {sCount}回 売れました</span>;
                            })()}
                          </div>
                          <h4 className="font-bold text-xs truncate leading-tight">{app.title}</h4>
                          <span className={`text-[9px] font-bold mt-1 ${app.status === 'approved' ? 'text-green-500' : app.status === 'rejected' ? 'text-red-500' : app.status === 'cancelled' ? 'text-slate-400' : 'text-amber-500'}`}>
                            {app.status === 'approved' ? "✅ 承認済・ショップ公開中" : app.status === 'rejected' ? "❌ 却下されました" : app.status === 'cancelled' ? "⏸️ 公開停止中" : "⏳ 審査中"}
                          </span>
                        </div>
                        <div className="flex flex-col gap-1 items-end">
                          {(app.status === 'pending' || app.status === 'approved') && (
                            <button 
                              onClick={async () => {
                                if (await confirmDialog({ title: '申請・公開停止', message: 'この申請（公開）をキャンセル・停止しますか？', confirmLabel: '停止する', danger: true })) {
                                  try {
                                    await fb.upd(fb.doc(fb.db, 'artifacts', appId, 'public', 'data', 'stamp_applications', app.id), { status: 'cancelled' });
                                    if (app.status === 'approved') {
                                      if (app.isTheme) {
                                        await fb.del(fb.doc(fb.db, 'artifacts', appId, 'public', 'data', 'shop_themes', `theme_${app.id}`)).catch(() => {});
                                      } else {
                                        await fb.del(fb.doc(fb.db, 'artifacts', appId, 'public', 'data', 'shop_stickers', `pack_${app.id}`)).catch(() => {});
                                      }
                                    }
                                    showToast('公開を停止・キャンセルしました');
                                  } catch (e: any) {
                                    showToast('エラーが発生しました: ' + formatFirestoreErr(e));
                                  }
                                }
                              }}
                              className="px-2 py-1 bg-red-50 text-red-500 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-[10px] font-bold rounded-lg transition" title="公開停止"
                            >
                              公開停止
                            </button>
                          )}
                          {(app.status === 'cancelled' || app.status === 'rejected') && (
                            <button 
                              onClick={async () => {
                                if (await confirmDialog({ title: '再審査申請', message: 'このアイテムを再度審査に出しますか？', confirmLabel: '申請する' })) {
                                  try {
                                    await fb.upd(fb.doc(fb.db, 'artifacts', appId, 'public', 'data', 'stamp_applications', app.id), { status: 'pending', time: Date.now() });
                                    showToast('再申請しました');
                                  } catch (e: any) {
                                    showToast('エラーが発生しました: ' + formatFirestoreErr(e));
                                  }
                                }
                              }}
                              className="px-2 py-1 bg-blue-50 text-blue-500 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-[10px] font-bold rounded-lg transition" title="再公開申請"
                            >
                              再公開
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex justify-between items-center border-b border-slate-205 dark:border-slate-800 pb-2 mb-4">
                  <h3 className="text-xs font-black flex items-center gap-1.5"><Icon name="Image" className="text-green-500" /> 作成したマイスタンプ・絵文字 ({myStickers.length}個)</h3>
                </div>

                {myStickers.length === 0 ? (
                  <div className="text-center py-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-slate-400 text-xs shadow-sm">
                    まだスタンプや絵文字がありません。上の「スタンプを作成」または「オリジナル絵文字を作成」から始めましょう！
                  </div>
                ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {myStickers.map((sticker) => (
                    <div key={sticker.id} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl p-2.5 shadow-sm flex flex-col justify-between group relative">
                      <div className="aspect-square checkerboard-bg rounded-lg overflow-hidden flex items-center justify-center p-1.5 border border-slate-105 dark:border-slate-800 relative">
                        {sanitizeImageSrc(sticker.imageUrl) && <img src={sanitizeImageSrc(sticker.imageUrl)!} className={`${sticker.isCustomEmoji ? 'w-14 h-14' : 'max-w-full max-h-full'} object-contain drop-shadow`} referrerPolicy="no-referrer" />}
                        {sticker.isCustomEmoji && (
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-400 text-slate-900 text-[9px] font-black">
                            絵文字{sticker.emojiName ? ` :${sticker.emojiName}:` : ''}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 space-y-1">
                        <button onClick={() => downloadSticker(sticker.imageUrl)} className="w-full py-1 bg-slate-100 dark:bg-slate-800 text-[9px] font-bold rounded flex items-center justify-center gap-1">
                          <Icon name="Download" size={10} /> ダウンロード
                        </button>
                        <button onClick={() => handleDeleteStickerFromGallery(sticker.id)} className="w-full py-1 bg-red-500/10 hover:bg-red-500/15 text-red-500 text-[9px] font-bold rounded flex items-center justify-center gap-1 transition border border-transparent hover:border-red-500/20">
                          <Icon name="Trash2" size={10} /> 完全に削除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            </div>
          </div>
        )}

        {view === "studio" && (
          <div className="flex flex-col lg:flex-row gap-4 h-full min-h-[450px]">
            <div className="flex-1 flex flex-col items-center justify-center relative p-2">
              <div className="absolute top-2 left-2 z-10 flex gap-1.5">
                <button 
                  onClick={() => setCanvasBg(canvasBg === "transparent" ? "#ffffff" : canvasBg === "#ffffff" ? "#000000" : "transparent")} 
                  className="px-2.5 py-1 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-bold rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm"
                >
                  背景: {canvasBg === "transparent" ? "背景透過" : canvasBg === "#ffffff" ? "ホワイト" : "ブラック"}
                </button>
              </div>

              <div 
                id="canvas-container" 
                className="relative aspect-square w-full max-w-[320px] sm:max-w-[360px] rounded-2xl shadow-xl border border-slate-300 dark:border-slate-700 overflow-hidden" 
                style={{ touchAction: 'none' }}
              >
                <div className="absolute inset-0 checkerboard-bg" style={{ backgroundColor: canvasBg !== "transparent" ? canvasBg : undefined }}></div>

                <div className="absolute inset-0 z-10" onPointerDown={() => setSelectedItemId(null)}>
                  {canvasItems.map((item) => {
                    const isSelected = item.id === selectedItemId;
                    return (
                      <div
                        key={item.id}
                        style={{
                          position: 'absolute', left: `${item.x}px`, top: `${item.y}px`,
                          width: `${item.size}px`, height: `${item.size}px`,
                          transform: `rotate(${item.rotation || 0}deg)`,
                          cursor: 'move', userSelect: 'none', touchAction: 'none', zIndex: isSelected ? 30 : 10
                        }}
                        onPointerDown={(e) => handlePointerDownItem(item.id, e)}
                      >
                        {isSelected && (
                          <>
                            <div className="absolute -inset-1 border-2 border-green-500 rounded-lg pointer-events-none z-20 shadow"></div>
                            <button 
                              className="absolute -top-3 -left-3 w-6 h-6 bg-red-500 text-white rounded-full flex items-center justify-center shadow-md z-30 hover:bg-red-600 transition"
                              onPointerDown={(e) => { e.stopPropagation(); deleteSelectedItem(); }}
                            >
                              <Icon name="X" size={12} />
                            </button>
                            <div 
                              className="absolute -bottom-3 -right-3 w-6 h-6 bg-white border border-green-500 text-green-500 rounded-full flex items-center justify-center shadow-md z-30 cursor-nwse-resize hover:scale-110 transition"
                              onPointerDown={(e) => handleResizeRotateDown(item.id, e)}
                            >
                              <Icon name="MoveDiagonal" size={10} />
                            </div>
                          </>
                        )}

                        {item.type === 'photo' && sanitizeImageSrc(item.content) && <img src={sanitizeImageSrc(item.content)!} className="w-full h-full object-contain pointer-events-none" referrerPolicy="no-referrer" />}
                        {item.type === 'text' && (
                          <div 
                            style={{ 
                              fontSize: `${item.size}px`, 
                              color: item.color, 
                              fontWeight: 'bold', 
                              WebkitTextStroke: item.strokeWidth > 0 ? `${item.strokeWidth}px ${item.strokeColor}` : undefined 
                            }} 
                            className="w-full h-full flex items-center justify-center whitespace-nowrap pointer-events-none"
                          >
                            {item.content}
                          </div>
                        )}
                        {item.type === 'deco' && <div style={{ fontSize: `${item.size}px` }} className="w-full h-full flex items-center justify-center pointer-events-none">{item.content}</div>}
                      </div>
                    );
                  })}

                  <canvas
                    ref={drawingCanvasRef} 
                    width={800} 
                    height={800}
                    style={{ width: '100%', height: '100%', touchAction: 'none' }}
                    className={`absolute inset-0 z-20 ${isDrawingActive ? 'cursor-none pointer-events-auto' : 'pointer-events-none'}`}
                    onPointerDown={handleDrawStart} 
                    onPointerMove={handleDrawMove} 
                    onPointerUp={() => { isDrawingRef.current = false; }} 
                    onPointerLeave={() => { isDrawingRef.current = false; }}
                  />
                </div>
              </div>

              {selectedItemId && (
                <div className="mt-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-xl shadow-sm w-full max-w-[320px] sm:max-w-[360px] space-y-2 text-[11px]">
                  <div className="flex justify-between items-center font-bold">
                    <span>パーツ個別設定</span>
                    <div className="flex gap-2">
                      <button onClick={bringToFront} className="p-1 hover:text-green-505" title="最前面"><Icon name="ArrowUp" size={12} /></button>
                      <button onClick={sendToBack} className="p-1 hover:text-green-505" title="最背面"><Icon name="ArrowDown" size={12} /></button>
                      <button onClick={deleteSelectedItem} className="p-1 text-red-500 hover:text-red-600" title="削除"><Icon name="Trash2" size={12} /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[10px] text-slate-400 block mb-0.5">大きさ</span>
                      <input type="range" min={10} max={300} value={canvasItems.find(i=>i.id===selectedItemId)?.size || 100} onChange={e => updateSelectedItem('size', parseInt(e.target.value))} className="w-full h-1" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block mb-0.5">回転角度</span>
                      <input type="range" min={-180} max={180} value={canvasItems.find(i=>i.id===selectedItemId)?.rotation || 0} onChange={e => updateSelectedItem('rotation', parseInt(e.target.value))} className="w-full h-1" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="w-full lg:w-[350px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-850 rounded-2xl flex flex-col overflow-hidden">
              {isCropping && uploadedImage ? (
                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-3">
                    <h4 className="text-xs font-black text-green-550 flex items-center gap-1"><Icon name="Crop" size={14} /> 写真の切り抜き＆消しゴム加工</h4>
                    <div className="aspect-square w-full max-w-[220px] mx-auto border border-slate-200 dark:border-slate-700 overflow-hidden relative rounded-xl shadow-inner">
                      <div className="absolute inset-0 checkerboard-bg"></div>
                      <canvas 
                        ref={photoCutCanvasRef} 
                        width={800} 
                        height={800} 
                        style={{ width: '100%', height: '100%', touchAction: 'none' }} 
                        className={`absolute inset-0 ${isEraserMode ? 'cursor-crosshair' : ''} ${cropShape === 'circle' ? 'rounded-full' : ''}`}
                        onPointerDown={handlePhotoEraserStart} 
                        onPointerMove={handlePhotoEraserMove} 
                        onPointerUp={() => { isErasingPhotoRef.current = false; }} 
                        onPointerLeave={() => { isErasingPhotoRef.current = false; }}
                      />
                    </div>
                    
                    <div className="grid grid-cols-3 gap-1 px-1">
                      <button onClick={() => { setCropShape("circle"); setIsEraserMode(false); }} className={`py-1.5 rounded-lg text-[10px] font-bold transition border ${!isEraserMode && cropShape === 'circle' ? 'bg-green-500 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>丸抜き</button>
                      <button onClick={() => { setCropShape("square"); setIsEraserMode(false); }} className={`py-1.5 rounded-lg text-[10px] font-bold transition border ${!isEraserMode && cropShape === 'square' ? 'bg-green-500 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>四角形</button>
                      <button onClick={() => setIsEraserMode(true)} className={`py-1.5 rounded-lg text-[10px] font-bold transition border ${isEraserMode ? 'bg-amber-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-amber-500'}`}>消しゴム</button>
                    </div>

                    {isEraserMode && (
                      <div className="bg-amber-550/5 p-2 rounded-xl border border-amber-500/20 space-y-1">
                        <label className="text-[9px] font-bold text-amber-500 block">消しゴムサイズ: {eraserSize}px</label>
                        <input type="range" min={5} max={80} value={eraserSize} onChange={e => setEraserSize(parseInt(e.target.value))} className="w-full h-1 accent-amber-500" />
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button onClick={() => { setIsCropping(false); setUploadedImage(null); }} className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-bold transition">キャンセル</button>
                    <button onClick={applyCrop} className="flex-1 py-2 bg-green-500 hover:bg-green-600 text-white text-xs font-bold rounded-lg shadow-sm">追加する</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex justify-around bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 select-none">
                    {["photo", "text", "draw", "deco", "template"].map(tool => (
                      <button 
                        key={tool} 
                        onClick={() => { setActiveTool(tool); setIsDrawingActive(tool === "draw"); }} 
                        className={`flex-1 py-2.5 text-[10px] font-bold transition-colors ${
                          activeTool === tool ? 'text-green-500 border-b-2 border-green-500 bg-green-500/5' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tool === "photo" ? "写真" : tool === "text" ? "文字" : tool === "draw" ? "描画" : tool === "deco" ? "絵文字" : "素材"}
                      </button>
                    ))}
                  </div>

                  <div className="flex-1 p-4 overflow-y-auto space-y-4">
                    {activeTool === "photo" && (
                      <div className="space-y-3">
                        <span className="text-[10px] font-bold text-slate-400 block uppercase">端末から写真を追加</span>
                        <div 
                          onClick={() => document.getElementById("studio-photo-file")?.click()} 
                          className="border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 p-6 rounded-xl text-center cursor-pointer hover:border-green-500 hover:bg-green-500/5 transition select-none"
                        >
                          <Icon name="ImagePlus" size={28} className="mx-auto mb-1 text-slate-400" />
                          <p className="text-[11px] font-bold">画像ファイルを読み込む</p>
                          <input id="studio-photo-file" type="file" className="hidden" accept="image/*" onChange={handlePhotoUpload} />
                        </div>
                      </div>
                    )}

                    {activeTool === "text" && (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <input 
                            className="flex-1 p-2 bg-slate-50 dark:bg-slate-950 text-xs border border-slate-200 dark:border-slate-800 rounded-lg outline-none focus:border-green-500" 
                            placeholder="文字を入力..." 
                            value={textInput} 
                            onChange={e => setTextInput(e.target.value)} 
                          />
                          <button onClick={handleAddText} className="px-3 bg-green-500 hover:bg-green-600 text-white rounded-lg text-xs font-bold transition">追加</button>
                        </div>
                        <div className="p-2.5 bg-slate-50 dark:bg-slate-1000 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 text-[10px] select-none">
                          <div className="flex justify-between items-center">
                            <span>文字色</span>
                            <input type="color" value={textColor} onChange={e => setTextColor(e.target.value)} className="w-6 h-6 rounded cursor-pointer" />
                          </div>
                          <div className="flex justify-between items-center">
                            <span>フチ（輪郭線）色</span>
                            <input type="color" value={textStrokeColor} onChange={e => setTextStrokeColor(e.target.value)} className="w-6 h-6 rounded cursor-pointer" />
                          </div>
                          <div className="flex justify-between items-center">
                            <span>フチ幅 ({textStrokeWidth}px)</span>
                            <input type="range" min={0} max={15} value={textStrokeWidth} onChange={e => setTextStrokeWidth(parseInt(e.target.value))} className="w-24 h-1" />
                          </div>
                        </div>
                      </div>
                    )}

                    {activeTool === "draw" && (
                      <div className="space-y-3 text-[10px] select-none">
                        <div className="flex justify-between items-center bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                          <span>ペンのカラー</span>
                          <input type="color" value={brushColor} onChange={e => setBrushColor(e.target.value)} className="w-6 h-6 rounded cursor-pointer animate-pulse" />
                        </div>
                        <div className="space-y-1">
                          <span className="block text-slate-400">ペンの太さ: {brushSize}px</span>
                          <input type="range" min={2} max={30} value={brushSize} onChange={e => setBrushSize(parseInt(e.target.value))} className="w-full h-1" />
                        </div>
                        <button onClick={clearDrawingCanvas} className="w-full py-2 bg-red-500/10 hover:bg-red-500/15 text-red-500 rounded-lg font-bold transition border border-red-500/20">
                          手書きイラストを全消去
                        </button>
                      </div>
                    )}

                    {activeTool === "deco" && (
                      <div className="space-y-3">
                        <div className="bg-slate-50 dark:bg-slate-950 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                          <span className="font-bold text-[10px] text-slate-400 block uppercase">好きな絵文字を自由に追加</span>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={customEmojiInput}
                              onChange={e => setCustomEmojiInput(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter' && customEmojiInput.trim()) {
                                  e.preventDefault();
                                  handleAddDeco(customEmojiInput.trim(), emojiAddSize);
                                  setCustomEmojiInput("");
                                }
                              }}
                              placeholder="絵文字を入力 (例: 🥹🫶✨)"
                              className="flex-1 min-w-0 px-2.5 py-1.5 bg-white dark:bg-slate-900 text-sm border border-slate-200 dark:border-slate-700 rounded-lg outline-none focus:border-green-500"
                            />
                            <button
                              type="button"
                              disabled={!customEmojiInput.trim()}
                              onClick={() => {
                                if (!customEmojiInput.trim()) return;
                                handleAddDeco(customEmojiInput.trim(), emojiAddSize);
                                setCustomEmojiInput("");
                              }}
                              className="px-3 py-1.5 bg-green-500 hover:bg-green-600 disabled:opacity-40 text-white rounded-lg text-xs font-bold transition shrink-0"
                            >
                              追加
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-1.5 text-[10px]">
                            <span className="text-slate-400 font-bold">配置サイズ</span>
                            <div className="flex gap-1">
                              {[
                                { label: '小', size: 64 },
                                { label: '中', size: 110 },
                                { label: '特大(主役)', size: 220 }
                              ].map(opt => (
                                <button
                                  key={opt.size}
                                  type="button"
                                  onClick={() => setEmojiAddSize(opt.size)}
                                  className={`px-2 py-1 rounded-md font-bold transition ${
                                    emojiAddSize === opt.size
                                      ? 'bg-green-500 text-white'
                                      : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                        {STICKER_PRESETS.map((preset, idx) => (
                          <div key={idx} className="bg-slate-50 dark:bg-slate-950 p-2 rounded-xl border border-slate-240 dark:border-slate-800 text-[10px]">
                            <span className="font-bold text-slate-400 block mb-1.5 uppercase">{preset.category}</span>
                            <div className="grid grid-cols-6 gap-1 select-none">
                              {preset.items.map(emoji => (
                                <button key={emoji} onClick={() => handleAddDeco(emoji, emojiAddSize)} className="text-lg p-1 hover:bg-white dark:hover:bg-slate-800 rounded transition hover:scale-110 active:scale-95">{emoji}</button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeTool === "template" && (
                      <div className="space-y-3">
                        {PREMIUM_TEMPLATES.map((tpl) => {
                          const isUnlocked = loginUser?.unlockedTemplates?.[tpl.id];
                          return (
                            <div key={tpl.id} className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-amber-500/20 text-[10px]">
                              <div className="flex justify-between items-center mb-2">
                                <span className="font-bold text-amber-600 block uppercase">{tpl.name}</span>
                                {!isUnlocked && (
                                  <button onClick={() => handleBuyTemplate(tpl.id, tpl.price)} className="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded font-bold transition flex items-center gap-1 shrink-0" disabled={isPending}>
                                    <Icon name="Coins" size={10} /> {tpl.price}
                                  </button>
                                )}
                              </div>
                              {isUnlocked ? (
                                <div className="grid grid-cols-5 gap-1.5 select-none">
                                  {tpl.items.map((emoji, idx) => (
                                    <button key={idx} onClick={() => handleAddDeco(emoji)} className="text-lg p-1.5 bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 hover:border-amber-400 rounded transition hover:scale-110 active:scale-95 flex items-center justify-center">{emoji}</button>
                                  ))}
                                </div>
                              ) : (
                                <div className="p-3 bg-white/50 dark:bg-slate-900/50 rounded-lg text-center text-slate-400 font-bold blur-[1px] select-none">
                                  コインで解放して使えるよ！🪙
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50 dark:bg-slate-900/40">
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
                      <button
                        type="button"
                        onClick={() => setCreationMode("sticker")}
                        className={`py-1.5 rounded-lg text-[11px] font-black transition border-0 cursor-pointer ${
                          creationMode === "sticker"
                            ? 'bg-white dark:bg-slate-900 text-green-600 dark:text-green-400 shadow-sm'
                            : 'bg-transparent text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        スタンプとして保存
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreationMode("emoji")}
                        className={`py-1.5 rounded-lg text-[11px] font-black transition border-0 cursor-pointer ${
                          creationMode === "emoji"
                            ? 'bg-amber-400 text-slate-900 shadow-sm'
                            : 'bg-transparent text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        オリジナル絵文字として保存
                      </button>
                    </div>
                    {creationMode === "emoji" && (
                      <div className="space-y-1">
                        <input
                          type="text"
                          value={customEmojiName}
                          onChange={(e) => setCustomEmojiName(e.target.value)}
                          placeholder="絵文字の名前 (例: wase, kusa, おつ)"
                          maxLength={16}
                          className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-amber-400/60 outline-none focus:border-amber-500"
                        />
                        <p className="text-[10px] text-slate-400 font-bold">
                          128×128の軽量透過絵文字として保存され、チャットの絵文字タブからすぐ送れます。
                        </p>
                      </div>
                    )}
                    <button 
                      onClick={handleSaveSticker} 
                      disabled={(canvasItems.length === 0 && !isDrawingActive) || isPending} 
                      className={`w-full py-3 disabled:opacity-40 font-black rounded-xl text-xs shadow-md transition ${
                        creationMode === "emoji"
                          ? 'bg-amber-400 hover:bg-amber-500 text-slate-900'
                          : 'bg-green-500 hover:bg-green-600 text-white'
                      }`}
                    >
                      {isPending
                        ? "クラウド保存中..."
                        : (creationMode === "emoji" ? "オリジナル絵文字を完成させて保存 ✨" : "スタンプを完成させて保存")}
                    </button>
                    <button onClick={() => setView("home")} className="w-full py-1 text-slate-400 text-[10px] font-bold hover:text-slate-350 transition">スタジオホームに戻る</button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {view === "pack-creator" && (
          <div className="max-w-4xl mx-auto space-y-4 py-2 animate-fadeIn text-xs">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-2 flex justify-between items-center">
              <div>
                <h3 className="font-black text-sm text-green-500 flex items-center gap-1.5">
                  <Icon name="PackagePlus" /> 自作スタンプパックの新規申請
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm h-fit">
                <h4 className="font-extrabold text-xs border-b pb-1.5">販売・パッケージ設定</h4>
                <div className="space-y-3">
                  <div>
                    <label className="text-[9px] font-black text-slate-400 block mb-1">パック名</label>
                    <input 
                      type="text" 
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none focus:ring-1 focus:ring-green-500 font-bold"
                      placeholder="例: 早稲田くまの日常パック" 
                      value={packTitle} 
                      onChange={e => setPackTitle(e.target.value)} 
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-black text-slate-400 block mb-1">価格 (🪙 コイン量)</label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-amber-500 font-bold text-sm">🪙</span>
                      <input 
                        type="number" 
                        min={0}
                        className="flex-1 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none focus:ring-1 focus:ring-green-500 font-mono font-bold"
                        placeholder="0（無料）〜 2000" 
                        value={packPrice} 
                        onChange={e => setPackPrice(e.target.value)} 
                      />
                    </div>
                  </div>
                  {selectedStickerIds.length > 0 && (
                    <div>
                      <label className="text-[9px] font-black text-slate-400 block mb-1">ショップ代表カバーに設定</label>
                      <div className="grid grid-cols-6 gap-1 p-1.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-205 dark:border-slate-800 select-none">
                        {myStickers
                          .filter(s => selectedStickerIds.includes(s.id))
                          .map((s, idx) => (
                            <button 
                              key={s.id} 
                              onClick={() => setPackCoverIndex(idx)}
                              className={`aspect-square rounded border overflow-hidden p-0.5 relative transition-all ${
                                packCoverIndex === idx ? 'border-green-505 ring-2 ring-green-550/20 scale-105' : 'border-transparent opacity-60'
                              }`}
                            >
                              {sanitizeImageSrc(s.imageUrl) && <img src={sanitizeImageSrc(s.imageUrl)!} className="w-full h-full object-contain" referrerPolicy="no-referrer" />}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                  {isBetaFeatureEnabled('collaborative_shop') && Object.keys(dbUsers).length > 0 && (() => {
                    const q = packCoSearch.trim().toLowerCase();
                    const friendSet = new Set<string>(Array.isArray(dbUsers?.[loginUser?.id]?.friends) ? dbUsers[loginUser.id].friends : []);
                    (allFriends || []).forEach((f: any) => {
                      if (f?.user === loginUser?.id && f?.friend) friendSet.add(f.friend);
                      if (f?.friend === loginUser?.id && f?.user) friendSet.add(f.user);
                    });
                    const candidates = Object.values(dbUsers || {})
                      .filter((u: any) => u?.id && u.id !== loginUser?.id && !packCoCreators.includes(u.id))
                      .filter((u: any) => q ? (String(u.id).toLowerCase().includes(q) || String(u.name || '').toLowerCase().includes(q)) : friendSet.has(u.id))
                      .slice(0, 6);
                    return (
                      <div className="p-2.5 rounded-xl bg-indigo-500/5 border border-indigo-500/20 space-y-1.5">
                        <div className="flex items-center justify-between text-[9px] font-black text-indigo-600 dark:text-indigo-300">
                          <span>共同出品者（任意・最大{MAX_SHOP_COCREATORS}人）</span>
                          <span>{packCoCreators.length}/{MAX_SHOP_COCREATORS}</span>
                        </div>
                        {packCoCreators.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {packCoCreators.map((cid) => (
                              <span key={cid} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                                @{cid}
                                <button type="button" onClick={() => setPackCoCreators((prev) => prev.filter((id) => id !== cid))} className="bg-transparent border-0 p-0 cursor-pointer text-current hover:text-rose-500">×</button>
                              </span>
                            ))}
                          </div>
                        )}
                        {packCoCreators.length < MAX_SHOP_COCREATORS && (
                          <>
                            <input
                              type="text"
                              value={packCoSearch}
                              onChange={(e) => setPackCoSearch(e.target.value)}
                              placeholder="ユーザーIDや名前で検索..."
                              className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[10px] font-bold outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                            {candidates.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {candidates.map((u: any) => (
                                  <button
                                    key={u.id}
                                    type="button"
                                    onClick={() => {
                                      setPackCoCreators((prev) => normalizeShopCoCreators([...prev, u.id], loginUser?.id));
                                      setPackCoSearch('');
                                    }}
                                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-[10px] font-bold cursor-pointer"
                                  >
                                    + @{u.id}
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {(needsAccountSync || submitError) && (
                  <div className={`p-3 rounded-xl border text-[11px] font-bold space-y-2 ${submitError ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'}`}>
                    {submitError && (
                      <p className="leading-relaxed">
                        {submitError}
                      </p>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-white font-black rounded-lg text-[11px] transition flex items-center justify-center gap-1.5"
                      >
                        <Icon name="Settings" size={13} /> 設定を開いてメール/Google連携を行う
                      </button>
                    )}
                  </div>
                )}

                <button 
                  onClick={handleSubmitPackApplication}
                  disabled={isPending || !packTitle.trim() || selectedStickerIds.length === 0}
                  className="w-full py-3 bg-green-500 hover:bg-green-600 disabled:opacity-40 text-white font-black rounded-xl text-xs shadow-sm transition active:scale-95"
                >
                  {isPending ? "申請アップロード中..." : `スタンプパックを提出 (${selectedStickerIds.length}枚)`}
                </button>
              </div>

              <div className="md:col-span-2 space-y-2">
                <span className="text-[10px] font-bold text-slate-400 block">台帳からスタンプを選択してください (最大12個)</span>
                
                <div className="grid grid-cols-3 gap-2">
                  {myStickers.map(s => {
                    const isSelected = selectedStickerIds.includes(s.id);
                    return (
                      <div 
                        key={s.id}
                        onClick={() => handleToggleSelectStickerForPack(s.id)}
                        className={`p-2 bg-white dark:bg-slate-900 border rounded-xl cursor-pointer relative select-none transition-all ${
                          isSelected ? 'border-green-500 ring-2 ring-green-500/10' : 'border-slate-105 hover:border-green-300'
                        }`}
                      >
                        <div className="aspect-square checkerboard-bg rounded-lg overflow-hidden flex items-center justify-center p-1.5 border border-slate-205 dark:border-slate-800">
                          {sanitizeImageSrc(s.imageUrl) && <img src={sanitizeImageSrc(s.imageUrl)!} className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" />}
                        </div>
                        {isSelected && (
                          <div className="absolute top-3 right-3 w-5 h-5 bg-green-500 rounded-full flex items-center justify-center text-white text-[10px] shadow-sm animate-bounce">
                            <Icon name="Check" size={12} className="stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {view === "theme-creator" && (
          <div className="max-w-5xl mx-auto space-y-4 py-2 animate-fadeIn text-xs">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-2 flex justify-between items-center">
              <div>
                <h3 className="font-black text-sm text-purple-500 flex items-center gap-1.5">
                  <Icon name="Palette" /> Wasechat 着せ替えテーマクリエイター
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col items-center space-y-3">
                <div className="flex gap-1.5 bg-slate-200 dark:bg-slate-800 p-1 rounded-full select-none">
                  <button onClick={() => setPreviewMode('light')} className={`px-3 py-1 rounded-full text-[10px] font-bold transition ${previewMode === 'light' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400'}`}>ライト</button>
                  <button onClick={() => setPreviewMode('dark')} className={`px-3 py-1 rounded-full text-[10px] font-bold transition ${previewMode === 'dark' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-400'}`}>ダーク</button>
                </div>

                <div className="p-3 bg-slate-300 dark:bg-slate-800 rounded-[2rem] border-2 border-slate-400 dark:border-slate-700 shadow-lg">
                  <div 
                    style={{ 
                      backgroundColor: previewMode === 'light' ? themeConfig.bgLight : themeConfig.bgDark,
                      color: previewMode === 'light' ? themeConfig.textLight : themeConfig.textDark
                    }} 
                    className="w-[230px] h-[420px] rounded-[1.25rem] overflow-hidden flex flex-col shadow-inner transition-colors duration-300 relative text-[10px]"
                  >
                    <div 
                      style={{ backgroundColor: previewMode === 'light' ? themeConfig.headerLight : themeConfig.headerDark }} 
                      className="h-11 flex items-center px-3 shadow-xs shrink-0 justify-between transition-colors duration-300"
                    >
                      <span className="font-extrabold flex items-center gap-1"><Icon name="Menu" size={14} /> トーク部屋</span>
                      <div style={{ backgroundColor: themeConfig.primary }} className="w-6 h-6 rounded-full text-white flex items-center justify-center shadow-xs"><Icon name="Plus" size={12} /></div>
                    </div>

                    <div className="flex-1 p-3 space-y-3 opacity-90 overflow-hidden">
                      <div className="flex gap-1.5">
                        <div className="w-6 h-6 rounded-full bg-slate-300 dark:bg-slate-700"></div>
                        <div style={{ backgroundColor: previewMode === 'light' ? themeConfig.headerLight : themeConfig.headerDark }} className="p-2.5 rounded-xl text-[9px] flex-1 max-w-[80%] shadow-xs leading-normal">
                          このテーマのプレビューだよ！
                        </div>
                      </div>
                      <div className="flex gap-1.5 flex-row-reverse">
                        <div style={{ backgroundColor: themeConfig.primary, color: '#ffffff' }} className="p-2.5 rounded-xl text-[9px] max-w-[80%] shadow-xs font-bold font-mono">
                          色の組み合わせ、いい感じ？
                        </div>
                      </div>
                    </div>

                    <div style={{ backgroundColor: previewMode === 'light' ? themeConfig.headerLight : themeConfig.headerDark }} className="p-2 flex items-center gap-1.5 border-t border-slate-500/5 shadow-inner">
                      <div className="flex-1 h-7 rounded-lg bg-slate-500/5 bg-black/5 dark:bg-white/5 px-2 flex items-center opacity-40 font-bold">トークに入力...</div>
                      <div style={{ backgroundColor: themeConfig.primary }} className="w-7 h-7 rounded-lg text-white flex items-center justify-center shadow"><Icon name="Send" size={12} /></div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm select-none">
                <h4 className="font-extrabold text-xs border-b pb-1">配色デザインエディター</h4>
                
                <div className="space-y-3">
                  <div className="p-2.5 bg-purple-500/5 rounded-xl border border-purple-500/10 flex justify-between items-center">
                    <div>
                      <span className="font-bold block text-purple-600 dark:text-purple-400 text-[10px]">アイコン・アクセントキー</span>
                    </div>
                    <input type="color" value={themeConfig.primary} onChange={e => setThemeConfig({...themeConfig, primary: e.target.value})} className="w-8 h-8 rounded cursor-pointer" />
                  </div>

                  <div className="space-y-2">
                    <span className="font-bold text-slate-400 block text-[9px] uppercase tracking-wide">ライトモード時の色</span>
                    <div className="grid grid-cols-3 gap-2 text-center text-[9px]">
                      <div className="bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border">
                        <span className="block text-slate-500 mb-1">全体背景色</span>
                        <input type="color" value={themeConfig.bgLight} onChange={e => setThemeConfig({...themeConfig, bgLight: e.target.value})} className="w-6 h-6 cursor-pointer mx-auto" />
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border">
                        <span className="block text-slate-500 mb-1">カード/ヘッダー</span>
                        <input type="color" value={themeConfig.headerLight} onChange={e => setThemeConfig({...themeConfig, headerLight: e.target.value})} className="w-6 h-6 cursor-pointer mx-auto" />
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border">
                        <span className="block text-slate-500 mb-1">文章テキスト</span>
                        <input type="color" value={themeConfig.textLight} onChange={e => setThemeConfig({...themeConfig, textLight: e.target.value})} className="w-6 h-6 cursor-pointer mx-auto" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <span className="font-bold text-slate-400 block text-[9px] uppercase tracking-wide">ダークモード時の色</span>
                    <div className="grid grid-cols-3 gap-2 text-center text-[9px]">
                      <div className="bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border">
                        <span className="block text-slate-500 mb-1">全体背景色</span>
                        <input type="color" value={themeConfig.bgDark} onChange={e => setThemeConfig({...themeConfig, bgDark: e.target.value})} className="w-6 h-6 cursor-pointer mx-auto" />
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border">
                        <span className="block text-slate-500 mb-1">カード/ヘッダー</span>
                        <input type="color" value={themeConfig.headerDark} onChange={e => setThemeConfig({...themeConfig, headerDark: e.target.value})} className="w-6 h-6 cursor-pointer mx-auto" />
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-950 p-2 rounded-lg border">
                        <span className="block text-slate-500 mb-1">文章テキスト</span>
                        <input type="color" value={themeConfig.textDark} onChange={e => setThemeConfig({...themeConfig, textDark: e.target.value})} className="w-6 h-6 cursor-pointer mx-auto" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t space-y-3">
                  <div>
                    <label className="text-[9px] font-black text-slate-400 block mb-1">カスタムテーマ名</label>
                    <input 
                      type="text" 
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none focus:ring-1 focus:ring-purple-500 font-bold"
                      placeholder="例: ラベンダーコスモテーマ" 
                      value={themeTitle} 
                      onChange={e => setThemeTitle(e.target.value)} 
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-black text-slate-400 block mb-1">価格 (🪙 コイン量)</label>
                    <div className="flex items-center gap-1.5 font-bold font-mono">
                      <span className="text-amber-500 text-sm">🪙</span>
                      <input 
                        type="number" 
                        min={0}
                        className="flex-1 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl outline-none focus:ring-1 focus:ring-purple-500 font-bold"
                        placeholder="0（無料配布）" 
                        value={themePrice} 
                        onChange={e => setThemePrice(e.target.value)} 
                      />
                    </div>
                  </div>
                  {isBetaFeatureEnabled('collaborative_shop') && Object.keys(dbUsers).length > 0 && (() => {
                    const q = themeCoSearch.trim().toLowerCase();
                    const friendSet = new Set<string>(Array.isArray(dbUsers?.[loginUser?.id]?.friends) ? dbUsers[loginUser.id].friends : []);
                    (allFriends || []).forEach((f: any) => {
                      if (f?.user === loginUser?.id && f?.friend) friendSet.add(f.friend);
                      if (f?.friend === loginUser?.id && f?.user) friendSet.add(f.user);
                    });
                    const candidates = Object.values(dbUsers || {})
                      .filter((u: any) => u?.id && u.id !== loginUser?.id && !themeCoCreators.includes(u.id))
                      .filter((u: any) => q ? (String(u.id).toLowerCase().includes(q) || String(u.name || '').toLowerCase().includes(q)) : friendSet.has(u.id))
                      .slice(0, 6);
                    return (
                      <div className="p-2.5 rounded-xl bg-indigo-500/5 border border-indigo-500/20 space-y-1.5">
                        <div className="flex items-center justify-between text-[9px] font-black text-indigo-600 dark:text-indigo-300">
                          <span>共同出品者（任意・最大{MAX_SHOP_COCREATORS}人）</span>
                          <span>{themeCoCreators.length}/{MAX_SHOP_COCREATORS}</span>
                        </div>
                        {themeCoCreators.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {themeCoCreators.map((cid) => (
                              <span key={cid} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                                @{cid}
                                <button type="button" onClick={() => setThemeCoCreators((prev) => prev.filter((id) => id !== cid))} className="bg-transparent border-0 p-0 cursor-pointer text-current hover:text-rose-500">×</button>
                              </span>
                            ))}
                          </div>
                        )}
                        {themeCoCreators.length < MAX_SHOP_COCREATORS && (
                          <>
                            <input
                              type="text"
                              value={themeCoSearch}
                              onChange={(e) => setThemeCoSearch(e.target.value)}
                              placeholder="ユーザーIDや名前で検索..."
                              className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-[10px] font-bold outline-none focus:ring-1 focus:ring-indigo-500"
                            />
                            {candidates.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {candidates.map((u: any) => (
                                  <button
                                    key={u.id}
                                    type="button"
                                    onClick={() => {
                                      setThemeCoCreators((prev) => normalizeShopCoCreators([...prev, u.id], loginUser?.id));
                                      setThemeCoSearch('');
                                    }}
                                    className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-500 text-[10px] font-bold cursor-pointer"
                                  >
                                    + @{u.id}
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {(needsAccountSync || submitError) && (
                    <div className={`p-3 rounded-xl border text-[11px] font-bold space-y-2 ${submitError ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'}`}>
                      {submitError && (
                        <p className="leading-relaxed">
                          {submitError}
                        </p>
                      )}
                      {onOpenSettings && (
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-white font-black rounded-lg text-[11px] transition flex items-center justify-center gap-1.5"
                        >
                          <Icon name="Settings" size={13} /> 設定を開いてメール/Google連携を行う
                        </button>
                      )}
                    </div>
                  )}

                  <button 
                    onClick={handleSubmitThemeApplication}
                    disabled={isPending || !themeTitle.trim()}
                    className="w-full py-3 bg-purple-500 hover:bg-purple-600 disabled:opacity-40 text-white font-black rounded-xl text-xs shadow-sm transition active:scale-95"
                  >
                    {isPending ? "テーマ申請中..." : `着せ替えテーマとしてショップに申請する`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {view === "admin" && (
          <div className="max-w-4xl mx-auto space-y-4 py-2 animate-fadeIn text-xs">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="font-extrabold text-sm text-red-500 flex items-center gap-1.5"><Icon name="ShieldAlert" /> WaseSticker 掲載申請マネージャー</h3>
            </div>

            {(needsAccountSync || adminError) && (
              <div className={`p-3 rounded-xl border text-[11px] font-bold space-y-2 ${adminError ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'}`}>
                {adminError && (
                  <p className="leading-relaxed">
                    {adminError}
                  </p>
                )}
                {onOpenSettings && needsAccountSync && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-white font-black rounded-lg text-[11px] transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="Settings" size={13} /> 設定を開いてメール/Google連携を行う
                  </button>
                )}
              </div>
            )}

            {activeApplications.filter(a => a.status === "pending").length === 0 ? (
              <div className="text-center py-12 bg-white dark:bg-slate-900 border border-slate-202 dark:border-slate-800 rounded-2xl text-slate-450 italic font-bold">
                現在、未審査の保留中の申請アイテムはありません。
              </div>
            ) : (
              <div className="space-y-3">
                {activeApplications.filter(a => a.status === "pending").map((app) => (
                  <div key={app.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs flex flex-col md:flex-row gap-4 justify-between">
                    <div className="flex gap-3 min-w-0">
                      <div className="w-20 h-20 shrink-0 checkerboard-bg rounded-xl flex items-center justify-center p-1 border border-slate-200 dark:border-slate-800">
                        {sanitizeImageSrc(app.imageUrl) && <img src={sanitizeImageSrc(app.imageUrl)!} className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" />}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <span className={`px-2 py-0.5 text-white rounded text-[8px] font-black uppercase ${app.isTheme ? 'bg-indigo-500' : 'bg-purple-500'}`}>
                          {app.isTheme ? "🎨 テーマ" : (app.isPack ? "📦 パック" : "🧩 シングルスタンプ")}
                        </span>
                        <h4 className="font-bold text-sm truncate">{app.title}</h4>
                        <span className="text-[10px] text-slate-400 block">作成申請者: @{app.applicantId || app.u || 'unknown'}</span>
                        {Array.isArray(app.coCreators) && app.coCreators.length > 0 && (
                          <span className="text-[10px] text-indigo-500 font-bold block">
                            共同出品者: {app.coCreators.map((c: string) => `@${c}`).join(', ')}
                          </span>
                        )}
                        <span className="text-[10px] text-amber-500 font-extrabold block">想定価格: {(Number(app.price) || 0) === 0 ? "無料" : `🪙 ${app.price} コイン`}</span>

                        {app.isPack && !app.isTheme && app.items && (
                          <div className="space-y-1 pt-1">
                            <span className="text-[9px] font-bold text-slate-400 block">パック内画像一例 ({app.items.length}枚):</span>
                            <div className="flex flex-wrap gap-1 bg-slate-50 dark:bg-slate-950 p-1.5 rounded-lg border border-slate-100 dark:border-slate-800">
                              {app.items.map((url: string, i: number) => (
                                <div key={i} className="w-8 h-8 checkerboard-bg rounded border overflow-hidden p-0.5 shrink-0 flex items-center justify-center">
                                  {sanitizeImageSrc(url) && <img src={sanitizeImageSrc(url)!} className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" />}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-row md:flex-col gap-1.5 justify-end w-full md:w-32 shrink-0">
                      <button type="button" onClick={() => handleRejectSticker(app)} disabled={isPending} className="flex-1 py-1.5 bg-red-100 dark:bg-red-500/10 text-red-500 rounded-lg font-bold border border-transparent hover:border-red-500/10 cursor-pointer">却下</button>
                      <button type="button" onClick={() => handleApproveSticker(app)} disabled={isPending} className="flex-1 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-lg font-bold shadow-sm cursor-pointer">承認、ショップ追加</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
