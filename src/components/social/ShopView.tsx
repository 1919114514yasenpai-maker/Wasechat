import React from 'react';
import Icon from '../common/Icon';
import { fb } from '../../firebase/firebase';
import { STICKER_PACKS, DEFAULT_THEMES, DEFAULT_STICKERS } from '../../lib/constants/appDefaults';

export interface ShopViewProps {
  appId: string;
  styles: any;
  loginUser: any;
  isAdmin: boolean;
  isPending: boolean;
  setIsPending: (v: boolean) => void;
  shopTab: string;
  setShopTab: (tab: string) => void;
  shopStickerPacks: any[];
  shopThemes: any[];
  activeCustomTheme: any;
  onApplyCustomTheme: (themeItem: any) => void;
  onOpenStickerMaker: () => void;
  handleBuySticker: (packId: string, price: number) => void;
  handleBuyTheme: (themeId: string, price: number, themeItem: any) => void;
  renderUserLabel: (userId: string) => React.ReactNode;
  showToast: (msg: string) => void;
}

export const ShopView: React.FC<ShopViewProps> = ({
  appId,
  styles,
  loginUser,
  isAdmin,
  shopTab,
  setShopTab,
  shopStickerPacks,
  shopThemes,
  activeCustomTheme,
  onApplyCustomTheme,
  onOpenStickerMaker,
  handleBuySticker,
  handleBuyTheme,
  renderUserLabel,
  setIsPending,
  showToast,
}) => {
  const getDocRef = (colName: string, docId: string) => fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);

  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0">
      <div className="max-w-4xl mx-auto w-full flex-1 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between mb-4 shrink-0 flex-wrap gap-2">
          <div>
            <h3 className="text-base font-black flex items-center gap-2 text-purple-650 dark:text-purple-450">
              <Icon name="Store" size={20} /> スタンプ & きせかえ
            </h3>
            <p className={`text-[10px] ${styles.textMuted} mt-1 font-bold`}>所持コイン: 🪙 {loginUser?.coins || 0} 枚</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShopTab('stickers')} className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1 ${shopTab === 'stickers' ? 'bg-purple-600 text-white font-extrabold' : `${styles.bgCard} border ${styles.borderMain}`}`}>
              <Icon name="Smile" size={12} /> スタンプ
            </button>
            <button onClick={() => setShopTab('themes')} className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1 ${shopTab === 'themes' ? 'bg-purple-650 text-white font-extrabold' : `${styles.bgCard} border ${styles.borderMain}`}`}>
              <Icon name="Palette" size={12} /> きせかえ
            </button>
            <button onClick={onOpenStickerMaker} className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1 ${styles.bgCard} border ${styles.borderMain} hover:border-purple-500`}>
              <Icon name="PlusCircle" size={12} /> 自作する
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {shopTab === 'stickers' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {STICKER_PACKS.map((pack) => (
                <div key={pack.id} className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-col justify-between`}>
                  <div>
                    <div className="flex items-center gap-3 mb-3">
                      <span className="text-3xl select-none">{pack.icon}</span>
                      <div>
                        <h4 className="font-bold text-sm">{pack.name}</h4>
                        <span className="text-[10px] text-green-500 font-extrabold flex items-center gap-0.5"><Icon name="Check" size={10} /> 無料解放中</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-6 gap-2 bg-black/5 dark:bg-white/5 p-2 rounded-xl select-none items-center justify-center">
                      {pack.items.slice(0, 6).map((x: string, i: number) => (
                        <span key={i} className="text-center text-lg flex items-center justify-center h-8 w-8 mx-auto">
                          {x.startsWith('data:') ? <img src={x} className="max-h-full max-w-full object-contain rounded" referrerPolicy="no-referrer" /> : x}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button className="w-full mt-4 py-2 bg-slate-500/10 text-slate-400 border border-transparent rounded-xl text-xs font-black cursor-not-allowed select-none" disabled>
                    すべて解放されています
                  </button>
                </div>
              ))}

              {(shopStickerPacks.length > 0 ? shopStickerPacks : DEFAULT_STICKERS).map((pack: any) => {
                const isUnlocked = loginUser?.unlockedStickers?.[pack.id];
                const isCreator = loginUser?.id === pack.creator;
                return (
                  <div key={pack.id} className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-col justify-between`}>
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-3">
                          {pack.imageUrl ? (
                            <img src={pack.imageUrl} className="w-8 h-8 object-contain rounded-lg border border-slate-200 dark:border-slate-800" />
                          ) : (
                            <span className="text-3xl select-none">{pack.icon || "😀"}</span>
                          )}
                          <div>
                            <h4 className="font-bold text-sm">{pack.name}</h4>
                            <span className="text-[10px] text-amber-500 font-extrabold flex items-center gap-0.5">🪙 {pack.price} コイン</span>
                          </div>
                        </div>
                        {(isCreator || isAdmin) && pack.creator && (
                          <button
                            onClick={async () => {
                              if (confirm("公開を停止しますか？")) {
                                try {
                                  setIsPending(true);
                                  await fb.del(getDocRef('shop_stickers', pack.id));
                                  const rawId = pack.id.replace('pack_', '');
                                  try {
                                    await fb.upd(getDocRef('stamp_applications', rawId), { status: 'cancelled' });
                                  } catch {}
                                  showToast("公開を停止しました");
                                } catch (e: any) {
                                  let msg = e?.message || String(e);
                                  try { const p = JSON.parse(msg); if (p?.error) msg = p.error; } catch {}
                                  showToast("公開停止エラー: " + msg);
                                } finally {
                                  setIsPending(false);
                                }
                              }
                            }}
                            className="text-rose-500 hover:bg-rose-500/10 p-1.5 rounded-lg shrink-0 transition"
                            title="公開停止"
                          >
                            <Icon name="Trash2" size={14} />
                          </button>
                        )}
                      </div>
                      {pack.creator && (
                        <div className="text-[9px] font-bold text-slate-400 mb-2 truncate">
                          作: {renderUserLabel(pack.creator)}
                        </div>
                      )}
                      <div className="grid grid-cols-6 gap-2 bg-black/5 dark:bg-white/5 p-2 rounded-xl select-none items-center justify-center">
                        {(pack.items || []).slice(0, 6).map((x: string, i: number) => (
                          <span key={i} className="text-center text-lg flex items-center justify-center h-8 w-8 mx-auto">
                            {x.startsWith('data:') ? <img src={x} className="max-h-full max-w-full object-contain rounded" referrerPolicy="no-referrer" /> : x}
                          </span>
                        ))}
                      </div>
                    </div>
                    {isUnlocked ? (
                      <button className="w-full mt-4 py-2 bg-purple-500/10 text-purple-400 border border-purple-500/20 rounded-xl text-xs font-black cursor-not-allowed select-none" disabled>
                        解放済み
                      </button>
                    ) : (
                      <button onClick={() => handleBuySticker(pack.id, pack.price)} className="w-full mt-4 py-2 bg-purple-650 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 select-none">
                        <Icon name="Coins" size={13} /> {pack.price} コインで獲得
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(shopThemes.length > 0 ? shopThemes : DEFAULT_THEMES).map((themeItem: any) => {
                const isUnlocked = loginUser?.unlockedThemes?.[themeItem.id] || false;
                const isApplied = activeCustomTheme?.id === themeItem.id;
                const isCreator = loginUser?.id === themeItem.creator;
                return (
                  <div key={themeItem.id} className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-4 flex flex-col justify-between transition hover:border-purple-500/40 relative overflow-hidden`}>
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-3">
                          {themeItem.imageUrl ? (
                            <img src={themeItem.imageUrl} className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-800 object-cover" />
                          ) : (
                            <span className="text-3xl select-none" style={{ color: themeItem.themeConfig?.primary }}>{themeItem.icon || "🎨"}</span>
                          )}
                          <div>
                            <h4 className="font-bold text-sm">{themeItem.name}</h4>
                            <span className="text-[10px] text-amber-500 font-extrabold">🪙 {themeItem.price} コイン</span>
                          </div>
                        </div>
                        {(isCreator || isAdmin) && themeItem.creator && (
                          <button
                            onClick={async () => {
                              if (confirm("公開を停止しますか？")) {
                                try {
                                  setIsPending(true);
                                  await fb.del(getDocRef('shop_themes', themeItem.id));
                                  const rawId = themeItem.id.replace('theme_', '');
                                  try {
                                    await fb.upd(getDocRef('stamp_applications', rawId), { status: 'cancelled' });
                                  } catch {}
                                  showToast("公開を停止しました");
                                } catch (e: any) {
                                  let msg = e?.message || String(e);
                                  try { const p = JSON.parse(msg); if (p?.error) msg = p.error; } catch {}
                                  showToast("公開停止エラー: " + msg);
                                } finally {
                                  setIsPending(false);
                                }
                              }
                            }}
                            className="text-rose-500 hover:bg-rose-500/10 p-1.5 rounded-lg shrink-0 transition"
                            title="公開停止"
                          >
                            <Icon name="Trash2" size={14} />
                          </button>
                        )}
                      </div>
                      {themeItem.creator && (
                        <div className="text-[9px] font-bold text-slate-400 mb-2 truncate">
                          作: {renderUserLabel(themeItem.creator)}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 mb-2 select-none">
                        <div className="w-4 h-4 rounded-full border border-slate-350" style={{ backgroundColor: themeItem.themeConfig?.primary || '#7c3aed' }}></div>
                        <div className="w-4 h-4 rounded-full border border-slate-350" style={{ backgroundColor: themeItem.themeConfig?.bgDark || '#000000' }}></div>
                        <div className="w-4 h-4 rounded-full border border-slate-350" style={{ backgroundColor: themeItem.themeConfig?.headerDark || '#1a1a1a' }}></div>
                      </div>
                    </div>

                    {isApplied ? (
                      <button className="w-full mt-4 py-2 bg-emerald-500/20 text-emerald-500 border border-emerald-500/30 rounded-xl text-xs font-black cursor-not-allowed flex items-center justify-center gap-1 select-none" disabled>
                        <Icon name="Check" size={14} /> 適用中
                      </button>
                    ) : isUnlocked ? (
                      <button onClick={() => onApplyCustomTheme(themeItem)} className="w-full mt-4 py-2 bg-[#7c3aed] hover:bg-[#6d28d9] text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 select-none">
                        <Icon name="Paintbrush" size={13} /> テーマを適用
                      </button>
                    ) : (
                      <button onClick={() => handleBuyTheme(themeItem.id, themeItem.price, themeItem)} className="w-full mt-4 py-2 bg-purple-650 hover:bg-purple-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1 select-none">
                        <Icon name="Coins" size={13} /> {themeItem.price} コインで獲得＆適用
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ShopView;
