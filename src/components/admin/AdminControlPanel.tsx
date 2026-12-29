import React from 'react';
import Icon from '../common/Icon';
import { confirmDialog, promptDialog } from '../../lib/ui/appDialog';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import { fb } from '../../firebase/firebase';
import { getColRef, getDocRef } from '../../lib/firebase/refs';
import { randomBytes, sanitizeImageSrc } from '../../lib/security/quantumCrypto';
import { DEFAULT_THEMES, DEFAULT_STICKERS } from '../../lib/constants/appDefaults';
import { submitGithubBugIssue } from '../../lib/network/githubIssue';
import {
  scanPublicContentForViolations,
  type PolicyScanFinding,
} from '../../lib/security/policyViolationDetector';
import { isQaSubmissionDoc, type QaWorkspaceConfig } from '../../lib/workspace/googleWorkspaceQa';
import WorkspaceQaPanel from './WorkspaceQaPanel';
import { callEconomyApi, isEconomyBackendEnabled } from '../../lib/social/economyApi';
import type { MaintenanceConfig } from '../common/MaintenanceScreen';
import {
  TIMEOUT_PRESETS,
  formatTimeoutRemaining,
  isUserTimedOut,
  type TimeoutRecord,
} from '../../lib/admin/timeoutHelpers';

export interface AdminControlPanelProps {
  appId: string;
  adminUsers: string[];
  isCurrentAdmin?: boolean;
  currentFbUid?: string;
  currentAuthEmail?: string;
  adminRecords?: Array<{ id: string; userId?: string; role?: string; time?: number }>;
  qaWorkspaceConfig?: QaWorkspaceConfig | null;
  onConfigUpdated?: (cfg: QaWorkspaceConfig | null) => void;
  maintenanceConfig?: MaintenanceConfig;
  onMaintenanceUpdated?: (cfg: MaintenanceConfig) => void;
  onUserCoinsUpdated?: (userId: string, newCoins: number) => void;
  styles: any;
  dbUsers: Record<string, any>;
  tweetsCount: number;
  allMessagesCount: number;
  banList: string[];
  allRoomsList: any[];
  reports: any[];
  bugs: any[];
  tweets?: any[];
  allMessages?: any[];
  allReplies?: any[];
  blogs?: any[];
  onDeleteFlaggedContent?: (kind: PolicyScanFinding['kind'], id: string) => Promise<void>;
  loginUser: any;
  isPending: boolean;
  setIsPending: (v: boolean) => void;
  adminBonusAmount: string;
  setAdminBonusAmount: (v: string) => void;
  handleGiveCoinsToAll: () => void;
  banUserIdInput: string;
  setBanUserIdInput: (v: string) => void;
  handleAddBan: (uid: string, shouldBan: boolean, reason?: string) => Promise<boolean>;
  activeTimeouts?: Record<string, TimeoutRecord>;
  handleSetUserTimeout?: (uid: string, durationMs: number, reason?: string) => Promise<boolean>;
  newsTitleInput: string;
  setNewsTitleInput: (v: string) => void;
  newsContentInput: string;
  setNewsContentInput: (v: string) => void;
  handlePostNews: () => void;
  adminTermsInput: string;
  setAdminTermsInput: (v: string) => void;
  adminPrivacyInput: string;
  setAdminPrivacyInput: (v: string) => void;
  onOpenAdminChat: () => void;
  onManageRoles: (userId: string, roles: { name: string; color: string }[]) => void;
  onOpenAvatarReset: (userId: string) => void;
  handleAdminSetOfficialStatus: (u: any, next: boolean) => void;
  handleAdminSetOfficialVerified: (u: any, next: boolean) => void;
  ensureUidOwnershipForWrite: (label: string) => string | null;
  formatFirestoreWriteError: (err: any, fallback: string) => string;
  hashNewInput: (val: string) => string;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  showToast: (msg: string) => void;
  safeStorage: { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };
}

export const AdminControlPanel: React.FC<AdminControlPanelProps> = ({
  appId,
  adminUsers,
  isCurrentAdmin = false,
  currentFbUid = '',
  currentAuthEmail = '',
  adminRecords = [],
  qaWorkspaceConfig = null,
  onConfigUpdated,
  maintenanceConfig = { enabled: false, message: '' },
  onMaintenanceUpdated,
  onUserCoinsUpdated,
  styles,
  dbUsers,
  tweetsCount,
  allMessagesCount,
  banList,
  allRoomsList,
  reports,
  bugs,
  tweets = [],
  allMessages = [],
  allReplies = [],
  blogs = [],
  onDeleteFlaggedContent,
  loginUser,
  isPending,
  setIsPending,
  adminBonusAmount,
  setAdminBonusAmount,
  handleGiveCoinsToAll,
  banUserIdInput,
  setBanUserIdInput,
  handleAddBan,
  activeTimeouts = {},
  handleSetUserTimeout,
  newsTitleInput,
  setNewsTitleInput,
  newsContentInput,
  setNewsContentInput,
  handlePostNews,
  adminTermsInput,
  setAdminTermsInput,
  adminPrivacyInput,
  setAdminPrivacyInput,
  onOpenAdminChat,
  onManageRoles,
  onOpenAvatarReset,
  handleAdminSetOfficialStatus,
  handleAdminSetOfficialVerified,
  ensureUidOwnershipForWrite,
  formatFirestoreWriteError,
  hashNewInput,
  renderAvatarBox,
  showToast,
  safeStorage,
}) => {
  const [bugStatusFilter, setBugStatusFilter] = React.useState<string>('All');
  const [creatingIssueId, setCreatingIssueId] = React.useState<string | null>(null);
  const [newAdminUidInput, setNewAdminUidInput] = React.useState<string>('');
  const [newAdminUserIdInput, setNewAdminUserIdInput] = React.useState<string>('');
  const [scanSeverityFilter, setScanSeverityFilter] = React.useState<'all' | 'block' | 'warning'>('all');
  const [dismissedScanIds, setDismissedScanIds] = React.useState<Record<string, boolean>>({});
  const [adminChangeSignal, setAdminChangeSignal] = React.useState(0);

  const banSet = React.useMemo(() => new Set(banList), [banList]);
  const [selectedTimeoutMs, setSelectedTimeoutMs] = React.useState<number>(TIMEOUT_PRESETS[0].durationMs);
  const [timeoutTick, setTimeoutTick] = React.useState(0);
  const activeTimeoutList = React.useMemo(
    () =>
      Object.values(activeTimeouts)
        .filter((t) => isUserTimedOut(t, Date.now()))
        .sort((a, b) => a.mutedUntil - b.mutedUntil),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTimeouts, timeoutTick]
  );
  React.useEffect(() => {
    if (activeTimeoutList.length === 0) return;
    const timer = setInterval(() => setTimeoutTick((v) => v + 1), 10_000);
    return () => clearInterval(timer);
  }, [activeTimeoutList.length]);
  const adminUidSet = React.useMemo(() => new Set(adminRecords.map((a) => a.id).filter(Boolean)), [adminRecords]);
  const adminUserIdSet = React.useMemo(() => new Set(adminRecords.map((a) => a.userId).filter(Boolean)), [adminRecords]);

  const policyScanFindings = React.useMemo(() => {
    const items = [
      ...tweets.map((tw: any) => ({
        id: String(tw.id || ''),
        kind: 'tweet' as const,
        userId: String(tw.u || 'anon'),
        text: String(tw.t || ''),
        time: Number(tw.time) || 0,
      })),
      ...allMessages
        .filter((m: any) => m?.roomId && !String(m.roomId).startsWith('dm_') && !String(m.roomId).startsWith('pri_'))
        .map((m: any) => ({
          id: String(m.id || ''),
          kind: 'message' as const,
          userId: String(m.u || 'anon'),
          text: String(m.t || ''),
          roomId: String(m.roomId || ''),
          time: Number(m.time) || 0,
        })),
      ...allReplies.map((rp: any) => ({
        id: String(rp.id || ''),
        kind: 'reply' as const,
        userId: String(rp.u || 'anon'),
        text: String(rp.t || ''),
        time: Number(rp.time) || 0,
      })),
      ...blogs.map((b: any) => ({
        id: String(b.id || ''),
        kind: 'blog' as const,
        userId: String(b.u || 'anon'),
        title: String(b.title || ''),
        text: String(b.content || ''),
        time: Number(b.time) || 0,
      })),
    ];
    return scanPublicContentForViolations(items).filter((f) => !dismissedScanIds[`${f.kind}:${f.id}`]);
  }, [tweets, allMessages, allReplies, blogs, dismissedScanIds]);

  const setupShopInitialSeed = async () => {
    setIsPending(true);
    try {
      for (const t of DEFAULT_THEMES) {
        await fb.setDoc(getDocRef('shop_themes', t.id), t);
      }
      for (const s of DEFAULT_STICKERS) {
        await fb.setDoc(getDocRef('shop_stickers', s.id), s);
      }
      showToast("ショップ＆スタンプの初期シードデータをFirestoreに投入しました！");
    } catch (err: any) {
      showToast("シードの書き込みに失敗しました: " + (err?.message || String(err)));
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0">
      <div className="max-w-4xl mx-auto w-full flex-1 flex flex-col overflow-hidden select-none">
        <div className="mb-4">
          <h3 className="text-lg font-black flex items-center gap-2 text-amber-500">
            <Icon name="Settings" size={22} className="text-amber-500" /> 管理者専用コントロールパネル
          </h3>
        </div>

        <div className="flex-1 overflow-y-auto space-y-6 pr-1">
          <div
            className={`rounded-2xl border p-4 sm:p-5 space-y-3 transition ${
              maintenanceConfig.enabled
                ? 'bg-amber-500/10 border-amber-500/45'
                : `${styles.bgCard} ${styles.borderMain}`
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Icon
                  name="ShieldAlert"
                  size={18}
                  className={maintenanceConfig.enabled ? 'text-amber-500 shrink-0' : 'text-emerald-500 shrink-0'}
                />
                <div className="min-w-0">
                  <h4 className="font-black text-sm">
                    メンテナンスモード（管理者以外アクセス不可）
                  </h4>
                  <p className={`text-[11px] font-bold ${styles.textMuted}`}>
                    {maintenanceConfig.enabled
                      ? '現在メンテナンス中：管理者のみ操作できます'
                      : '通常稼働中：すべてのユーザーがアクセスできます'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={async () => {
                  if (!ensureUidOwnershipForWrite('メンテナンスモード切替')) return;
                  const nextEnabled = !maintenanceConfig.enabled;
                  const msgEl = document.getElementById('maintenance-message-input') as HTMLTextAreaElement | null;
                  const nextMessage = (msgEl?.value ?? maintenanceConfig.message ?? '').trim().slice(0, 400);
                  const payload: MaintenanceConfig = {
                    enabled: nextEnabled,
                    message: nextMessage,
                    updatedAt: Date.now(),
                    updatedBy: loginUser?.id || '',
                  };
                  setIsPending(true);
                  try {
                    await fb.setDoc(getDocRef('policy', 'maintenance'), payload, { merge: true });
                    onMaintenanceUpdated?.(payload);
                    showToast(
                      nextEnabled
                        ? '🟠 メンテナンスモードをONにしました（管理者以外アクセス不可）'
                        : '🟢 メンテナンスモードをOFFにしました（通常公開に戻しました）'
                    );
                  } catch (err: any) {
                    showToast(formatFirestoreWriteError(err, 'メンテナンス設定の保存に失敗しました'));
                  } finally {
                    setIsPending(false);
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-black border-0 cursor-pointer transition shadow-sm ${
                  maintenanceConfig.enabled
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                }`}
              >
                {maintenanceConfig.enabled ? 'メンテナンス終了（解除）' : 'メンテナンス開始'}
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                id="maintenance-message-input"
                defaultValue={maintenanceConfig.message || ''}
                rows={2}
                placeholder="表示するメッセージ（空欄なら標準のメンテナンス文面を表示）"
                className={`flex-1 p-2.5 rounded-xl text-xs font-bold outline-none border ${styles.borderMain} ${styles.bgInput} focus:border-amber-500 resize-none`}
              />
              <button
                type="button"
                disabled={isPending}
                onClick={async () => {
                  if (!ensureUidOwnershipForWrite('メンテナンス文面の保存')) return;
                  const msgEl = document.getElementById('maintenance-message-input') as HTMLTextAreaElement | null;
                  const nextMessage = (msgEl?.value ?? '').trim().slice(0, 400);
                  const payload: MaintenanceConfig = {
                    enabled: maintenanceConfig.enabled,
                    message: nextMessage,
                    updatedAt: Date.now(),
                    updatedBy: loginUser?.id || '',
                  };
                  setIsPending(true);
                  try {
                    await fb.setDoc(getDocRef('policy', 'maintenance'), payload, { merge: true });
                    onMaintenanceUpdated?.(payload);
                    showToast('メンテナンス案内メッセージを保存しました');
                  } catch (err: any) {
                    showToast(formatFirestoreWriteError(err, 'メッセージの保存に失敗しました'));
                  } finally {
                    setIsPending(false);
                  }
                }}
                className="px-4 py-2 sm:self-end rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-black border-0 cursor-pointer transition shrink-0"
              >
                文面保存
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div className={`${styles.bgCard} p-4 rounded-2xl border ${styles.borderMain} text-center`}>
              <span className={`text-[10px] uppercase font-black ${styles.textMuted}`}>全登録ユーザー数</span>
              <p className="text-xl md:text-2xl font-black mt-1 text-purple-500">{Object.keys(dbUsers).length} 人</p>
            </div>
            <div className={`${styles.bgCard} p-4 rounded-2xl border ${styles.borderMain} text-center`}>
              <span className={`text-[10px] uppercase font-black ${styles.textMuted}`}>つぶやき投稿数</span>
              <p className="text-xl md:text-2xl font-black mt-1 text-teal-500">{tweetsCount} 件</p>
            </div>
            <div className={`${styles.bgCard} p-4 rounded-2xl border ${styles.borderMain} text-center`}>
              <span className={`text-[10px] uppercase font-black ${styles.textMuted}`}>チャット総書き込み数</span>
              <p className="text-xl md:text-2xl font-black mt-1 text-blue-500">{allMessagesCount} 件</p>
            </div>
            <div className={`${styles.bgCard} p-4 rounded-2xl border ${styles.borderMain} text-center`}>
              <span className={`text-[10px] uppercase font-black ${styles.textMuted}`}>BANユーザー数</span>
              <p className="text-xl md:text-2xl font-black mt-1 text-rose-500">{banList.length} 人</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
              <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-purple-400"><Icon name="Coins" size={16} /> コイン一括配布</h4>
              <div className="flex gap-2">
                <input value={adminBonusAmount} onChange={(e) => setAdminBonusAmount(e.target.value)} type="number" placeholder="額数" className={`w-28 p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-purple-500`} />
                <button onClick={handleGiveCoinsToAll} disabled={isPending} className="flex-1 py-2.5 bg-yellow-500 hover:bg-yellow-600 text-white text-xs font-black rounded-xl shadow-md transition flex items-center justify-center gap-1">
                  <Icon name="Gift" size={14} /> 給付
                </button>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="font-extrabold text-[12px] flex items-center gap-1 text-teal-400"><Icon name="Database" size={12} /> ストアシード設定</h4>
                <div className="flex gap-2">
                  <button onClick={setupShopInitialSeed} disabled={isPending} className="w-full py-2 bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-[11px] font-black rounded-xl shadow-sm hover:opacity-90 flex items-center justify-center gap-1">
                    <Icon name="Sparkles" size={12} /> ショップのデータを投入
                  </button>
                </div>
              </div>
            </div>

            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4 flex flex-col justify-between`}>
              <div>
                <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-indigo-400"><Icon name="MessageSquare" size={16} /> 本部専用シークレットチャット</h4>
              </div>
              <button onClick={onOpenAdminChat} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black rounded-xl shadow-md transition flex items-center justify-center gap-1 select-none">
                <Icon name="Lock" size={13} /> 管理者専用スレッドを開く
              </button>
            </div>

            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4 flex flex-col`}>
              <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-rose-400"><Icon name="Trash2" size={16} /> チャットルームの強制削除</h4>
              <div className="flex-1 overflow-y-auto max-h-[150px] space-y-2 pr-1">
                {allRoomsList.map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-100 dark:bg-slate-800/50">
                    <div className="flex flex-col min-w-0 pr-2">
                      <span className="text-xs font-bold truncate">{r.name || r.id}</span>
                      <span className="text-[9px] text-slate-400 font-mono">{r.isPrivate ? 'プライベート' : '公開'}</span>
                    </div>
                    <button
                      onClick={async () => {
                        if (await confirmDialog({ title: 'ルームの強制削除', message: `本当に「${r.name || r.id}」を削除しますか？`, confirmLabel: '削除する', danger: true })) {
                          try {
                            setIsPending(true);
                            await fb.del(getDocRef('rooms', r.id));
                            showToast("ルームを削除しました");
                          } catch (e: any) {
                            showToast("削除エラー: " + e.message);
                          } finally {
                            setIsPending(false);
                          }
                        }
                      }}
                      disabled={isPending}
                      className="text-rose-500 hover:bg-rose-500/10 p-1.5 rounded-lg shrink-0 transition"
                    >
                      <Icon name="Trash2" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
              <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-amber-500"><Icon name="ShieldCheck" size={16} /> セキュリティ・保守</h4>
              <button
                onClick={async () => {
                  if (!(await confirmDialog({ title: 'レガシー情報の一括削除', message: '全ユーザーのデータベースをスキャンし、レガシーなセキュリティ情報を削除しますか？\n(実行中、多くの書き込みが発生する可能性があります)', confirmLabel: '実行する', danger: true }))) return;
                  setIsPending(true);
                  let count = 0;
                  try {
                    const uIds = Object.keys(dbUsers);
                    for (const uId of uIds) {
                      await fb.upd(getDocRef('users', uId), {
                        pass: fb.delField(),
                        secretQuestion: fb.delField(),
                        secretAnswer: fb.delField(),
                        masterKey: fb.delField()
                      }).catch(() => {});
                      count++;
                    }
                    showToast(`清掃完了: ${count} 件のドキュメントをチェックしました。`);
                  } catch (e: any) {
                    showToast("エラー: " + e.message);
                  } finally {
                    setIsPending(false);
                  }
                }}
                disabled={isPending}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-black rounded-xl shadow-md transition flex items-center justify-center gap-1"
              >
                <Icon name="Trash2" size={12} /> DB平文パスワード一斉削除
              </button>
            </div>

            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
              <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-rose-450"><Icon name="ShieldAlert" size={16} /> 制限・BANコントロール</h4>
              <div className="flex gap-2">
                <input
                  value={banUserIdInput}
                  onChange={(e) => setBanUserIdInput(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter' && banUserIdInput.trim() && !isPending) {
                      const ok = await handleAddBan(banUserIdInput, true);
                      if (ok) setBanUserIdInput('');
                    }
                  }}
                  placeholder="ユーザーID (例: user_123)"
                  className={`flex-1 p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-rose-500`}
                />
                <button
                  onClick={async () => {
                    if (!banUserIdInput.trim()) return;
                    const ok = await handleAddBan(banUserIdInput, true);
                    if (ok) setBanUserIdInput('');
                  }}
                  disabled={isPending || !banUserIdInput.trim()}
                  className="px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-black rounded-xl shadow-md flex items-center gap-1 border-0 cursor-pointer"
                >
                  <Icon name="UserX" size={13} /> BAN
                </button>
              </div>

              {handleSetUserTimeout && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={selectedTimeoutMs}
                    onChange={(e) => setSelectedTimeoutMs(Number(e.target.value))}
                    aria-label="一時ミュート期間"
                    className={`px-2.5 py-2 ${styles.bgInput} rounded-xl text-[11px] font-bold border outline-none`}
                  >
                    {TIMEOUT_PRESETS.map((preset) => (
                      <option key={preset.durationMs} value={preset.durationMs}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!banUserIdInput.trim()) return;
                      const ok = await handleSetUserTimeout(banUserIdInput, selectedTimeoutMs);
                      if (ok) setBanUserIdInput('');
                    }}
                    disabled={isPending || !banUserIdInput.trim()}
                    className="flex-1 min-w-[120px] px-3 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-[11px] font-black rounded-xl shadow-sm flex items-center justify-center gap-1 border-0 cursor-pointer"
                  >
                    <Icon name="Clock" size={13} /> 一時ミュート
                  </button>
                </div>
              )}

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2.5">
                {activeTimeoutList.length > 0 && (
                  <div>
                    <span className="text-[10px] font-bold text-amber-500 block mb-1.5">一時ミュート中のユーザー</span>
                    <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
                      {activeTimeoutList.map((to) => (
                        <div key={to.userId} className="flex justify-between items-center gap-2 text-[11px] bg-amber-500/10 border border-amber-500/25 p-1.5 rounded-lg">
                          <div className="min-w-0 truncate">
                            <span className="font-bold text-amber-600 dark:text-amber-300">@{to.userId}</span>
                            <span className="ml-1.5 text-[9.5px] text-slate-500 dark:text-slate-400">
                              残り {formatTimeoutRemaining(to.mutedUntil)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSetUserTimeout?.(to.userId, 0)}
                            disabled={isPending}
                            className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] rounded font-black border-0 cursor-pointer shrink-0"
                          >
                            解除
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-1.5">現在BANされている制限ユーザー一覧</span>
                  <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
                    {banList.length === 0 ? (
                      <div className="text-[10px] text-slate-500 italic px-1">制限中のユーザーはいません。</div>
                    ) : (
                      banList.map((bId) => (
                        <div key={bId} className="flex justify-between items-center text-[11px] bg-red-500/5 border border-red-500/15 p-1.5 rounded-lg">
                          <span className="font-bold text-red-500">@{bId}</span>
                          <button onClick={() => handleAddBan(bId, false)} disabled={isPending} className="px-2 py-0.5 bg-green-600 hover:bg-green-700 text-white text-[9px] rounded font-black border-0 cursor-pointer">解除</button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4 lg:col-span-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-amber-500">
                  <Icon name="KeyRound" size={16} /> 管理者UID管理 (/admins/&#123;uid&#125;)
                </h4>
                {currentFbUid && (
                  <span className="text-[10px] font-mono text-slate-400">
                    現在のセッションUID: {currentFbUid}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <input
                  value={newAdminUidInput}
                  onChange={(e) => setNewAdminUidInput(e.target.value)}
                  placeholder="Firebase UID (必須)"
                  className={`p-2.5 ${styles.bgInput} rounded-xl text-xs font-mono outline-none border focus:border-amber-500`}
                />
                <input
                  value={newAdminUserIdInput}
                  onChange={(e) => setNewAdminUserIdInput(e.target.value)}
                  placeholder="メモ用 Wasechat ID (任意)"
                  className={`p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-amber-500`}
                />
                <button
                  type="button"
                  disabled={isPending || !newAdminUidInput.trim()}
                  onClick={async () => {
                    const targetUid = newAdminUidInput.trim();
                    const noteUserId = newAdminUserIdInput.trim().replace(/^@+/, '');
                    if (!/^[a-zA-Z0-9_\-:.]{1,128}$/.test(targetUid)) {
                      showToast('有効なFirebase UIDを入力してください');
                      return;
                    }
                    if (noteUserId && !/^[a-zA-Z0-9_\-]{1,48}$/.test(noteUserId)) {
                      showToast('Wasechat IDの形式が正しくありません');
                      return;
                    }
                    if (!ensureUidOwnershipForWrite('管理者UIDの登録')) return;
                    try {
                      setIsPending(true);
                      await fb.setDoc(getDocRef('admins', targetUid), {
                        role: 'admin',
                        ...(noteUserId ? { userId: noteUserId } : {}),
                        time: Date.now(),
                      });
                      setNewAdminUidInput('');
                      setNewAdminUserIdInput('');
                      setAdminChangeSignal((s) => s + 1);
                      showToast(
                        qaWorkspaceConfig?.spreadsheetUrl || qaWorkspaceConfig?.gasWebAppUrl
                          ? `管理者UID (${targetUid}) を登録しました（スプレッドシート共有の同期を確認してください）`
                          : `管理者UID (${targetUid}) を登録しました`
                      );
                    } catch (err: any) {
                      showToast(formatFirestoreWriteError(err, '管理者UIDの登録に失敗しました。'));
                    } finally {
                      setIsPending(false);
                    }
                  }}
                  className="py-2.5 px-4 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-black rounded-xl shadow-md transition border-0 cursor-pointer"
                >
                  管理者UIDを追加
                </button>
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                {adminRecords.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic">登録済み /admins UID レコードはありません。</div>
                ) : (
                  adminRecords.map((rec) => (
                    <div key={rec.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-amber-500/5 border border-amber-500/20 px-3 py-1.5 rounded-lg">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-amber-600 dark:text-amber-400 truncate">{rec.id}</span>
                        {rec.userId && <span className="text-[10px] font-bold text-slate-500">(@{rec.userId})</span>}
                        {rec.id === currentFbUid && <span className="text-[9px] font-black text-emerald-500">(現在)</span>}
                      </div>
                      {rec.id !== currentFbUid && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={async () => {
                            if (!(await confirmDialog({ title: '管理者UIDの削除', message: `管理者UID (${rec.id}) を削除しますか？`, confirmLabel: '削除する', danger: true }))) return;
                            try {
                              setIsPending(true);
                              await fb.del(getDocRef('admins', rec.id));
                              setAdminChangeSignal((s) => s + 1);
                              showToast(
                                qaWorkspaceConfig?.spreadsheetUrl || qaWorkspaceConfig?.gasWebAppUrl
                                  ? `管理者UID (${rec.id}) を削除しました（スプレッドシート共有の同期を確認してください）`
                                  : `管理者UID (${rec.id}) を削除しました`
                              );
                            } catch (err: any) {
                              showToast(formatFirestoreWriteError(err, '管理者UIDの削除に失敗しました。'));
                            } finally {
                              setIsPending(false);
                            }
                          }}
                          className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white text-[9px] rounded font-black border-0 cursor-pointer"
                        >
                          削除
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <WorkspaceQaPanel
            styles={styles}
            getDocRef={getDocRef}
            adminRecords={adminRecords}
            dbUsers={dbUsers}
            bugs={bugs}
            currentFbUid={currentFbUid}
            loginUser={loginUser}
            currentAuthEmail={currentAuthEmail}
            qaWorkspaceConfig={qaWorkspaceConfig}
            onConfigUpdated={onConfigUpdated || (() => {})}
            adminChangeSignal={adminChangeSignal}
            isPending={isPending}
            setIsPending={setIsPending}
            ensureUidOwnershipForWrite={ensureUidOwnershipForWrite}
            formatFirestoreWriteError={formatFirestoreWriteError}
            showToast={showToast}
          />

          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
            <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-rose-500"><Icon name="Flag" size={16} /> 通報レポート管理</h4>
            <div className="space-y-3 max-h-64 overflow-y-auto pr-2">
              {reports.length === 0 ? (
                <div className="text-xs text-slate-500 italic">通報はありません。</div>
              ) : (
                reports.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl border border-rose-500/20 bg-rose-500/5 text-[10px] space-y-1.5">
                    <div className="flex justify-between items-start">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {String(r.targetType || '').startsWith('auto_') || String(r.reason || '').startsWith('[自動検知]') ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 font-black text-[9px]">
                            🤖 自動検知
                          </span>
                        ) : null}
                        <span className="font-black text-rose-500">通報者: @{r.reporter}</span>
                        <span className="text-slate-400">{new Date(r.time).toLocaleString('ja-JP')}</span>
                      </div>
                      <button
                        onClick={async () => {
                          if (await confirmDialog({ title: '通報の解決・削除', message: 'この通報を削除（解決済み）にしますか？', confirmLabel: '解決済みにする', danger: true })) {
                            try { await fb.del(getDocRef('reports', r.id)); showToast('通報を削除しました'); }
                            catch { showToast('削除失敗'); }
                          }
                        }}
                        className="px-2 py-1 bg-white dark:bg-slate-800 text-rose-500 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition"
                      >
                        解決済みにする
                      </button>
                    </div>
                    <div className="font-bold">対象: @{r.targetUser} ({r.targetType})</div>
                    <div className="p-2 bg-white/50 dark:bg-black/20 rounded-lg whitespace-pre-wrap">{r.targetContent}</div>
                    <div className="font-bold text-rose-600 dark:text-rose-400 mt-2">理由: {r.reason}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {handleSetUserTimeout && (
                        <>
                          {TIMEOUT_PRESETS.slice(0, 3).map((preset) => (
                            <button
                              key={preset.durationMs}
                              type="button"
                              onClick={() => handleSetUserTimeout(r.targetUser, preset.durationMs, r.reason)}
                              disabled={isPending}
                              className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-black transition shadow-sm border-0 cursor-pointer"
                            >
                              {preset.shortLabel}ミュート
                            </button>
                          ))}
                        </>
                      )}
                      <button onClick={() => handleAddBan(r.targetUser, true, r.reason)} disabled={isPending} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-black transition shadow-sm border-0 cursor-pointer">
                        対象ユーザーをBAN
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-amber-500">
                  <Icon name="ShieldAlert" size={16} /> 規約違反自動検知スキャン（公開投稿・チャット）
                </h4>
                <p className="text-[10.5px] font-bold text-slate-400 mt-0.5">
                  公開タイムライン・公開チャット・返信・ブログを自動解析します（DM / プライベートルーム等のE2EE領域は除外されます）。
                </p>
              </div>
              <div className="flex items-center gap-1">
                {([
                  { id: 'all' as const, label: `すべて (${policyScanFindings.length})` },
                  { id: 'block' as const, label: `重大 (${policyScanFindings.filter((f) => f.result.severity === 'block').length})` },
                  { id: 'warning' as const, label: `警告 (${policyScanFindings.filter((f) => f.result.severity === 'warning').length})` },
                ]).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setScanSeverityFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition ${
                      scanSeverityFilter === tab.id
                        ? 'bg-amber-500 text-white border-amber-500'
                        : `${styles.bgInput} ${styles.borderMain} text-slate-500 dark:text-slate-300`
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const visibleFindings = policyScanFindings.filter((f) =>
                scanSeverityFilter === 'all' ? true : f.result.severity === scanSeverityFilter
              );
              if (visibleFindings.length === 0) {
                return (
                  <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                    <Icon name="ShieldCheck" size={16} /> 現在、自動検知された公開コンテンツの規約違反はありません。
                  </div>
                );
              }
              return (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {visibleFindings.map((f) => {
                    const isBlock = f.result.severity === 'block';
                    const kindLabel =
                      f.kind === 'tweet'
                        ? 'つぶやき'
                        : f.kind === 'message'
                          ? `公開チャット (${f.roomId || 'public'})`
                          : f.kind === 'reply'
                            ? '返信'
                            : 'ブログ';
                    return (
                      <div
                        key={`${f.kind}:${f.id}`}
                        className={`p-3 rounded-xl border text-[11px] space-y-2 ${
                          isBlock
                            ? 'border-rose-500/30 bg-rose-500/5'
                            : 'border-amber-500/30 bg-amber-500/5'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded font-black text-[9px] text-white ${
                                isBlock ? 'bg-rose-600' : 'bg-amber-500'
                              }`}
                            >
                              {isBlock ? '重大違反' : '要確認'}
                            </span>
                            <span className="font-black">@{f.userId}</span>
                            <span className="text-[10px] text-slate-400">[{kindLabel}]</span>
                            {f.time > 0 && (
                              <span className="text-[10px] text-slate-400">
                                {new Date(f.time).toLocaleString('ja-JP')}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedScanIds((prev) => ({
                                ...prev,
                                [`${f.kind}:${f.id}`]: true,
                              }))
                            }
                            className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                          >
                            問題なしとして除外
                          </button>
                        </div>

                        <div className="p-2 rounded-lg bg-white/60 dark:bg-black/25 text-xs font-bold break-all">
                          {f.excerpt}
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {f.result.matches.map((m) => (
                            <span
                              key={m.ruleId}
                              className="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                            >
                              {m.categoryLabel}
                            </span>
                          ))}
                        </div>
                        <div className="text-[10.5px] font-bold text-rose-600 dark:text-rose-300">
                          {f.result.primaryReason}
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                          {onDeleteFlaggedContent && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={async () => {
                                if (!(await confirmDialog({ title: '投稿の削除', message: `@${f.userId} の${kindLabel}を削除しますか？`, confirmLabel: '削除する', danger: true }))) return;
                                await onDeleteFlaggedContent(f.kind, f.id);
                              }}
                              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[10px] font-black border-0 cursor-pointer transition"
                            >
                              投稿を削除
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleAddBan(f.userId, true, f.result.summaryText)}
                            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black border-0 cursor-pointer transition"
                          >
                            対象ユーザーをBAN
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
            {(() => {
              const regularBugs = bugs.filter((b) => !isQaSubmissionDoc(b));
              const filteredBugs = regularBugs.filter((b) => {
                if (bugStatusFilter === 'All') return true;
                return (b.status || 'Open') === bugStatusFilter;
              });

              const handleCreateGithubIssueForBug = async (bug: any) => {
                setCreatingIssueId(bug.id);
                try {
                  const idToken = await fb.auth.currentUser?.getIdToken().catch(() => '');
                  if (!idToken) {
                    showToast('認証情報の取得に失敗しました');
                    return;
                  }
                  const res = await submitGithubBugIssue(idToken, {
                    bugId: bug.id,
                    reporter: bug.u || 'anon',
                    description: (String(bug.t || '').trim() || '(スクリーンショットのみ)').slice(0, 2000),
                    hasImage: Boolean(bug.img),
                    createdAt: Number(bug.time) || Date.now(),
                  });
                  if (res.isWorkerNotUpdated) {
                    showToast('Cloudflare Worker が未更新です。変更を GitHub に Push してデプロイしてください');
                    return;
                  }
                  if (res.isHtmlFallback) {
                    showToast('APIサーバーに接続できません（Workerまたはプレビュー環境を確認してください）');
                    return;
                  }
                  if (!res.configured) {
                    const missing: string[] = [];
                    if (res.missingToken) missing.push('GITHUB_TOKEN / GH_ISSUE_TOKEN');
                    if (res.missingRepo) missing.push('GITHUB_REPO');
                    showToast(`Cloudflare Worker「wasechat-video」またはサーバーに ${missing.length ? missing.join(' / ') : 'GITHUB_TOKEN'} が未反映です（設定後にデプロイ/保存が必要です）`);
                    return;
                  }
                  if (!res.ok || !res.created || !res.issueUrl) {
                    showToast(res.error || `GitHub Issueの作成に失敗しました (HTTP ${res.status})`);
                    return;
                  }
                  try {
                    await fb.upd(getDocRef('bugs', bug.id), {
                      issueUrl: res.issueUrl,
                      ...(typeof res.issueNumber === 'number' ? { issueNumber: res.issueNumber } : {}),
                    });
                    showToast(`GitHub Issue #${res.issueNumber || ''} を作成しました`);
                  } catch (updErr: any) {
                    showToast(`GitHub Issue #${res.issueNumber || ''} は作成されましたが、Firestoreへのリンク保存に失敗しました: ${formatFirestoreWriteError(updErr, '権限またはルールエラー')}`);
                  }
                } catch (err: any) {
                  showToast(`GitHub Issue作成中に通信エラーが発生しました${err?.message ? `: ${err.message}` : ''}`);
                } finally {
                  setCreatingIssueId(null);
                }
              };

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-amber-500"><Icon name="Bug" size={16} /> バグ報告管理</h4>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-500">ステータス:</span>
                      <select
                        value={bugStatusFilter}
                        onChange={(e) => setBugStatusFilter(e.target.value)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} ${styles.borderMain}`}
                      >
                        <option value="All">すべて ({regularBugs.length})</option>
                        <option value="Open">未対応 (Open)</option>
                        <option value="In Progress">対応中 (In Progress)</option>
                        <option value="Resolved">解決済み (Resolved)</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-3 max-h-72 overflow-y-auto pr-2">
                    {filteredBugs.length === 0 ? (
                      <div className="text-xs text-slate-500 italic">条件に一致するバグ報告はありません。</div>
                    ) : (
                      filteredBugs.map((bug) => {
                        const currentStatus = bug.status || 'Open';
                        const safeBugImg = bug.img ? sanitizeImageSrc(bug.img) : null;
                        const validIssueUrl =
                          typeof bug.issueUrl === 'string' && /^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+\/issues\/\d+$/.test(bug.issueUrl)
                            ? bug.issueUrl
                            : null;
                        return (
                          <div key={bug.id} className="p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/5 text-xs space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black text-amber-600 dark:text-amber-400">@{bug.u || 'anon'}</span>
                                <span className="text-[10px] text-slate-400">{new Date(bug.time || Date.now()).toLocaleString('ja-JP')}</span>
                                {validIssueUrl ? (
                                  <a
                                    href={validIssueUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-black hover:underline"
                                  >
                                    <Icon name="ExternalLink" size={11} />
                                    Issue #{bug.issueNumber || 'GitHub'}
                                  </a>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={creatingIssueId === bug.id}
                                    onClick={() => handleCreateGithubIssueForBug(bug)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-500/15 hover:bg-slate-500/25 text-slate-600 dark:text-slate-300 text-[10px] font-bold border-0 cursor-pointer disabled:opacity-50"
                                  >
                                    <Icon name="Plus" size={11} />
                                    {creatingIssueId === bug.id ? '作成中...' : 'GitHub Issue作成'}
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <select
                                  value={currentStatus}
                                  onChange={async (e) => {
                                    const nextStatus = e.target.value;
                                    try {
                                      await fb.upd(getDocRef('bugs', bug.id), { status: nextStatus });
                                      showToast('バグのステータスを更新しました');
                                    } catch {
                                      showToast('更新に失敗しました');
                                    }
                                  }}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-black border outline-none ${styles.bgInput} ${styles.borderMain}`}
                                >
                                  <option value="Open">Open</option>
                                  <option value="In Progress">In Progress</option>
                                  <option value="Resolved">Resolved</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (await confirmDialog({ title: 'バグ報告の削除', message: 'このバグ報告を削除しますか？', confirmLabel: '削除する', danger: true })) {
                                      try {
                                        await fb.del(getDocRef('bugs', bug.id));
                                        showToast('バグ報告を削除しました');
                                      } catch {
                                        showToast('削除に失敗しました');
                                      }
                                    }
                                  }}
                                  className="p-1 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 transition cursor-pointer border-0"
                                  title="削除"
                                >
                                  <Icon name="Trash2" size={14} />
                                </button>
                              </div>
                            </div>

                            <div className="p-2.5 bg-white/60 dark:bg-black/25 rounded-xl whitespace-pre-wrap font-medium leading-relaxed">
                              {bug.t}
                            </div>

                            {safeBugImg && (
                              <div className="mt-2">
                                <img src={safeBugImg} alt="Bug screenshot" className="w-24 h-24 object-cover rounded-xl border border-amber-500/30" />
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              );
            })()}
          </div>

          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
            <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-blue-400"><Icon name="Users" size={16} /> 登録ユーザー一元管理</h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/50 text-[10px] uppercase text-slate-500 font-black">
                    <th className="p-3 border-b border-slate-200 dark:border-slate-800">ユーザーID</th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-800">ステータス</th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-800">カスタムロール (Discord風)</th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-800">コイン管理</th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-800">管理者/公式 設定</th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-800 text-right">アクション</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.values(dbUsers).map((u: any) => {
                    const isUserBanned = banSet.has(u.id);
                    const isProtectedAdmin = adminUsers.includes(u.id);
                    const targetUids = Array.from(new Set([u.authUid, ...(Array.isArray(u.authUids) ? u.authUids : [])].filter(Boolean)));
                    const isUidAdmin = adminUserIdSet.has(u.id) || targetUids.some((uid) => adminUidSet.has(uid));
                    const isDynAdmin = u.role === 'admin' || !!u.isAdmin || isUidAdmin;
                    const isOfficial = !!u.isOfficial;

                    return (
                      <tr key={u.id} className="text-xs border-b border-slate-200 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition">
                        <td className="p-3 font-bold flex items-center gap-2">
                          {renderAvatarBox(u.id, false, "w-6 h-6 text-[8px]")}
                          <div className="flex flex-col">
                            <span className="font-bold inline-flex items-center gap-1">
                              <span>@{u.id}</span>
                              {isOfficial && <OfficialBadge verified={isOfficialUserVerified(u)} size={13} />}
                            </span>
                            {isProtectedAdmin && <span className="text-[8px] text-amber-500 font-black">絶対管理者（保護）</span>}
                            {!isProtectedAdmin && isUidAdmin && <span className="text-[8px] text-amber-500 font-black">所持者</span>}
                            {!isProtectedAdmin && !isUidAdmin && isDynAdmin && <span className="text-[8px] text-purple-500 font-black">管理者表示</span>}
                            {isOfficial && (
                              <span className={`text-[8px] font-black ${isOfficialUserVerified(u) ? 'text-sky-500' : 'text-slate-400'}`}>
                                {isOfficialUserVerified(u) ? '公式（認証済み）' : '公式（未認証）'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-[10px] font-black">
                          {isUserBanned ? <span className="text-rose-500">BAN（制限中）</span> : <span className="text-emerald-500">アクティブ</span>}
                        </td>
                        <td className="p-3">
                          <div className="flex flex-col items-start gap-1">
                            <div className="flex flex-wrap gap-1 max-w-[150px]">
                              {(() => {
                                let rArr = u.roles;
                                if (!rArr && u.roleName) {
                                  rArr = u.roleName.split(',').map((n: string) => ({ name: n.trim(), color: u.roleColor || '#7c3aed' })).filter((n: any) => n.name);
                                }
                                if (!rArr || rArr.length === 0) return <span className="text-[10px] text-slate-400">なし</span>;
                                return rArr.map((r: any, idx: number) => (
                                  <span key={idx} className="text-[9px] font-black px-1.5 py-0.5 rounded border shadow-sm select-none" style={{ color: r.color || '#7c3aed', borderColor: `${r.color || '#7c3aed'}40`, backgroundColor: `${r.color || '#7c3aed'}10` }}>
                                    {r.name}
                                  </span>
                                ));
                              })()}
                            </div>
                            <button
                              onClick={() => {
                                let rArr = u.roles;
                                if (!rArr && u.roleName) {
                                  rArr = u.roleName.split(',').map((n: string) => ({ name: n.trim(), color: u.roleColor || '#7c3aed' })).filter((n: any) => n.name);
                                }
                                onManageRoles(u.id, rArr || []);
                              }}
                              className="py-1 px-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold rounded-md text-[10px] border-0 cursor-pointer transition"
                            >
                              編集
                            </button>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              defaultValue={u.coins || 0}
                              id={`coins-input-${u.id}`}
                              className={`w-16 p-1 text-center font-mono font-black ${styles.bgInput} border ${styles.borderMain} rounded-lg text-xs text-amber-500 focus:outline-none focus:border-purple-500 bg-transparent`}
                            />
                            <button
                              onClick={async () => {
                                const el = document.getElementById(`coins-input-${u.id}`) as HTMLInputElement;
                                if (el) {
                                  const newCoins = parseInt(el.value, 10);
                                  if (isNaN(newCoins) || newCoins < 0) {
                                    showToast("正しいコイン数を入力してください");
                                    return;
                                  }
                                  try {
                                    if (isEconomyBackendEnabled()) {
                                      const res = await callEconomyApi('admin/coins/set', {
                                        targetUserId: u.id,
                                        coins: newCoins,
                                      });
                                      const syncedCoins =
                                        typeof res?.coins === 'number' && Number.isFinite(res.coins)
                                          ? res.coins
                                          : newCoins;
                                      onUserCoinsUpdated?.(u.id, syncedCoins);
                                    } else {
                                      await fb.upd(getDocRef('users', u.id), { coins: newCoins });
                                      onUserCoinsUpdated?.(u.id, newCoins);
                                    }
                                    showToast(`@${u.id} のコインを ${newCoins} C に設定しました！`);
                                  } catch (err: any) {
                                    showToast(formatFirestoreWriteError(err, 'コイン設定に失敗しました'));
                                  }
                                }
                              }}
                              className="py-1 px-1.5 bg-purple-600 hover:bg-purple-750 text-white rounded text-[10px] font-black select-none leading-tight border-0 cursor-pointer"
                            >
                              設定
                            </button>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {u.id === loginUser?.id ? (
                              <span className="text-[10px] text-slate-400 font-bold italic">ログイン中</span>
                            ) : isCurrentAdmin ? (
                              isDynAdmin ? (
                                isProtectedAdmin ? (
                                  <span className="px-2 py-1 bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 rounded text-[10px] font-black select-none">
                                    保護済み（剥奪不可）
                                  </span>
                                ) : (
                                  <button
                                    onClick={async () => {
                                      if (adminUsers.includes(u.id)) {
                                        showToast('絶対管理者の権限は剥奪できません');
                                        return;
                                      }
                                      if (!ensureUidOwnershipForWrite('管理者権限の解除')) return;
                                      if (await confirmDialog({ title: '管理者権限の解除', message: `@${u.id} の管理者権限を解除しますか？`, confirmLabel: '解除する', danger: true })) {
                                        try {
                                          await fb.upd(getDocRef('users', u.id), { role: 'user', isAdmin: false });
                                          for (const targetUid of targetUids) {
                                            if (targetUid !== currentFbUid) {
                                              await fb.del(getDocRef('admins', targetUid)).catch(() => {});
                                            }
                                          }
                                          showToast(`@${u.id} の管理者権限を解除しました！`);
                                          setAdminChangeSignal((s) => s + 1);
                                        } catch (err: any) {
                                          showToast(formatFirestoreWriteError(err, '管理者権限の解除に失敗しました。'));
                                        }
                                      }
                                    }}
                                    className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-[10px] font-black transition border-0 cursor-pointer shadow-sm"
                                  >
                                    権限を剥奪
                                  </button>
                                )
                              ) : (
                                  <button
                                    onClick={async () => {
                                      if (!ensureUidOwnershipForWrite('管理者権限の付与')) return;
                                      if (await confirmDialog({ title: '管理者権限の付与', message: `@${u.id} を管理者（Admin）に指名しますか？`, confirmLabel: '付与する' })) {
                                        try {
                                          await fb.upd(getDocRef('users', u.id), { role: 'admin', isAdmin: true });
                                          for (const targetUid of targetUids) {
                                            await fb.setDoc(getDocRef('admins', targetUid), {
                                              role: 'admin',
                                              userId: u.id,
                                              active: true,
                                              grantedByUid: currentFbUid || '',
                                              time: Date.now()
                                            }).catch(() => {});
                                          }
                                          showToast(`@${u.id} に管理者権限を付与しました！`);
                                          setAdminChangeSignal((s) => s + 1);
                                        } catch (err: any) {
                                        showToast(formatFirestoreWriteError(err, '管理者権限の付与に失敗しました。'));
                                      }
                                    }
                                  }}
                                  className="px-2 py-1 bg-purple-600 hover:bg-purple-750 text-white rounded text-[10px] font-black transition border-0 cursor-pointer shadow-sm"
                                >
                                  管理者にする
                                </button>
                              )
                            ) : null}
                            <button
                              onClick={() => handleAdminSetOfficialStatus(u, !isOfficial)}
                              disabled={isPending}
                              className={`px-2 py-1 rounded text-[10px] font-black transition border-0 cursor-pointer shadow-sm ${isOfficial ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300'}`}
                            >
                              {isOfficial ? '公式解除' : '公式にする'}
                            </button>
                            {isOfficial && (
                              <button
                                onClick={() => handleAdminSetOfficialVerified(u, !isOfficialUserVerified(u))}
                                disabled={isPending}
                                className={`px-2 py-1 rounded text-[10px] font-black transition border-0 cursor-pointer shadow-sm ${
                                  isOfficialUserVerified(u)
                                    ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500 hover:text-white'
                                    : 'bg-sky-500 hover:bg-sky-600 text-white'
                                }`}
                              >
                                {isOfficialUserVerified(u) ? '認証解除' : '公式認証する'}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex flex-col gap-1 items-end">
                            <button
                              onClick={() => onOpenAvatarReset(u.id)}
                              className="px-3 py-1.5 bg-slate-500/10 text-slate-600 dark:text-slate-300 hover:bg-amber-500 hover:text-white rounded text-[10px] font-black transition border-0 cursor-pointer"
                              title="プロフィール画像を初期版に戻す（理由付き）"
                            >
                              画像初期化
                            </button>
                            {handleSetUserTimeout && u.id !== loginUser?.id && !isProtectedAdmin && !isUidAdmin && !isDynAdmin && (() => {
                              const tRec = activeTimeouts[u.id];
                              const isMutedNow = isUserTimedOut(tRec, Date.now());
                              return isMutedNow && tRec ? (
                                <button
                                  type="button"
                                  onClick={() => handleSetUserTimeout(u.id, 0)}
                                  disabled={isPending}
                                  className="px-3 py-1.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500 hover:text-white rounded text-[10px] font-black transition border-0 cursor-pointer"
                                >
                                  ミュート解除（残{formatTimeoutRemaining(tRec.mutedUntil)}）
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleSetUserTimeout(u.id, 10 * 60 * 1000)}
                                  disabled={isPending}
                                  className="px-3 py-1.5 bg-amber-500/15 text-amber-600 dark:text-amber-300 hover:bg-amber-500 hover:text-white rounded text-[10px] font-black transition border-0 cursor-pointer"
                                >
                                  10分ミュート
                                </button>
                              );
                            })()}
                            {u.id !== loginUser?.id && !isProtectedAdmin && !isUidAdmin && !isDynAdmin && (
                              <button
                                onClick={() => handleAddBan(u.id, !isUserBanned)}
                                disabled={isPending}
                                className={`px-3 py-1.5 rounded text-[10px] font-black transition border-0 cursor-pointer ${isUserBanned ? 'bg-emerald-500 text-white hover:bg-emerald-600' : 'bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white'}`}
                              >
                                {isUserBanned ? 'BAN解除' : 'BANする'}
                              </button>
                            )}
                            <button
                              onClick={async () => {
                                if (!ensureUidOwnershipForWrite('マスターキー発行')) return;
                                const bytes = randomBytes(12);
                                const key = `MK-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
                                if (await confirmDialog({
                                  title: 'マスターキー発行',
                                  message: `@${u.id} のマスターキーを発行しますか？\nキー: ${key}\n\nこのキーはDBにはSHA3-512ハッシュ化して保存されます。ユーザーに安全な経路で伝えてください。`,
                                  confirmLabel: '発行する',
                                })) {
                                  try {
                                    await fb.setDoc(getDocRef('users_secrets', u.id), { masterKey: hashNewInput(key) }, { merge: true });
                                    await promptDialog({
                                      title: 'マスターキーをコピー',
                                      message: 'このキーは再表示できません。安全な経路でユーザーに伝えてください。',
                                      defaultValue: key,
                                      readOnly: true,
                                      confirmLabel: '閉じる',
                                    });
                                    showToast('マスターキーをハッシュ化して保護保存しました');
                                  } catch (e: any) { showToast(formatFirestoreWriteError(e, 'マスターキー発行に失敗しました。')); }
                                }
                              }}
                              className="px-3 py-1.5 bg-amber-500/10 text-amber-600 hover:bg-amber-500 hover:text-white rounded text-[10px] font-black transition border-0 cursor-pointer"
                            >
                              キー発行
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
            <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-teal-400"><Icon name="Megaphone" size={16} /> 公式ニュースの作成と配信</h4>
            <div className="space-y-3">
              <input value={newsTitleInput} onChange={(e) => setNewsTitleInput(e.target.value)} placeholder="ニュースタイトルを入力..." className={`w-full p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-teal-500`} />
              <textarea value={newsContentInput} onChange={(e) => setNewsContentInput(e.target.value)} placeholder="ニュースの内容を入力してください... Markdown調リンクやハッシュタグも利用できます。" className={`w-full p-3 ${styles.bgInput} rounded-xl text-xs outline-none min-h-[100px] border focus:border-teal-500`} />
              <button onClick={handlePostNews} disabled={isPending} className="px-6 py-2.5 bg-[#7c3aed] text-white rounded-xl text-xs font-black shadow-md flex items-center gap-1 select-none">
                <Icon name="Send" size={14} /> 公式ニュースを発信
              </button>
            </div>
          </div>

          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
            <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-amber-500"><Icon name="FileText" size={16} /> 利用規約 ＆ プライバシーポリシーの管理</h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-amber-500 uppercase tracking-wider block">利用規約 (プレーンテキスト/Markdown調)</label>
                <textarea
                  value={adminTermsInput}
                  onChange={(e) => setAdminTermsInput(e.target.value)}
                  placeholder="利用規約を入力してください..."
                  className={`w-full p-3 ${styles.bgInput} rounded-xl text-xs outline-none min-h-[220px] border focus:border-amber-500 font-mono`}
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black text-amber-500 uppercase tracking-wider block">プライバシーポリシー (プレーンテキスト/Markdown調)</label>
                <textarea
                  value={adminPrivacyInput}
                  onChange={(e) => setAdminPrivacyInput(e.target.value)}
                  placeholder="プライバシーポリシーを入力してください..."
                  className={`w-full p-3 ${styles.bgInput} rounded-xl text-xs outline-none min-h-[220px] border focus:border-amber-500 font-mono`}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={async () => {
                  try {
                    setIsPending(true);
                    await fb.setDoc(fb.doc(getColRef('policy'), 'terms_and_privacy'), {
                      terms: adminTermsInput,
                      privacy: adminPrivacyInput,
                      updatedAt: Date.now()
                    });
                    showToast("利用規約とプライバシーポリシーを保存しました！");
                  } catch (err: any) {
                    showToast("保存エラー: " + err.message);
                  } finally {
                    setIsPending(false);
                  }
                }}
                disabled={isPending}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black shadow-md flex items-center gap-1.5 leading-none select-none transition cursor-pointer border-0"
              >
                <Icon name="Save" size={14} /> 規約・ポリシーを保存
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminControlPanel;
