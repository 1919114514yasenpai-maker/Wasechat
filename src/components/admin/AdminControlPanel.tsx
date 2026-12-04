import React from 'react';
import Icon from '../common/Icon';
import OfficialBadge, { isOfficialUserVerified } from '../common/OfficialBadge';
import { fb } from '../../firebase/firebase';
import { randomBytes, sanitizeImageSrc } from '../../lib/security/quantumCrypto';
import { DEFAULT_THEMES, DEFAULT_STICKERS } from '../../lib/constants/appDefaults';
import { submitGithubBugIssue } from '../../lib/network/githubIssue';

export interface AdminControlPanelProps {
  appId: string;
  adminUsers: string[];
  styles: any;
  dbUsers: Record<string, any>;
  tweetsCount: number;
  allMessagesCount: number;
  banList: string[];
  allRoomsList: any[];
  reports: any[];
  bugs: any[];
  loginUser: any;
  isPending: boolean;
  setIsPending: (v: boolean) => void;
  adminBonusAmount: string;
  setAdminBonusAmount: (v: string) => void;
  handleGiveCoinsToAll: () => void;
  banUserIdInput: string;
  setBanUserIdInput: (v: string) => void;
  handleAddBan: (uid: string, shouldBan: boolean, reason?: string) => Promise<boolean>;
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
  styles,
  dbUsers,
  tweetsCount,
  allMessagesCount,
  banList,
  allRoomsList,
  reports,
  bugs,
  loginUser,
  isPending,
  setIsPending,
  adminBonusAmount,
  setAdminBonusAmount,
  handleGiveCoinsToAll,
  banUserIdInput,
  setBanUserIdInput,
  handleAddBan,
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
  const getColRef = (colName: string) => fb.col(fb.db, 'artifacts', appId, 'public', 'data', colName);
  const getDocRef = (colName: string, docId: string) => fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);
  const [bugStatusFilter, setBugStatusFilter] = React.useState<string>('All');
  const [creatingIssueId, setCreatingIssueId] = React.useState<string | null>(null);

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
                        if (confirm(`本当に「${r.name || r.id}」を削除しますか？`)) {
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
                  if (!confirm("全ユーザーのデータベースをスキャンし、レガシーなセキュリティ情報を削除しますか？\n(実行中、多くの書き込みが発生する可能性があります)")) return;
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
                  placeholder="BANするユーザーID (例: user_123)"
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

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <span className="text-[10px] font-bold text-slate-400 block mb-2">現在BANされている制限ユーザー一覧</span>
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

          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-4`}>
            <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-rose-500"><Icon name="Flag" size={16} /> 通報レポート管理</h4>
            <div className="space-y-3 max-h-64 overflow-y-auto pr-2">
              {reports.length === 0 ? (
                <div className="text-xs text-slate-500 italic">通報はありません。</div>
              ) : (
                reports.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl border border-rose-500/20 bg-rose-500/5 text-[10px] space-y-1.5">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-black text-rose-500">通報者: @{r.reporter}</span>
                        <span className="ml-2 text-slate-400">{new Date(r.time).toLocaleString('ja-JP')}</span>
                      </div>
                      <button
                        onClick={async () => {
                          if (confirm('この通報を削除（解決済み）にしますか？')) {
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
                    <div className="mt-2 flex gap-2">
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
            {(() => {
              const filteredBugs = bugs.filter((b) => {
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
                        <option value="All">すべて ({bugs.length})</option>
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
                                    if (confirm('このバグ報告を削除しますか？')) {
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
                    const isUserBanned = banList.includes(u.id);
                    const isSuper = adminUsers.includes(u.id);
                    const isDynAdmin = u.role === 'admin' || !!u.isAdmin;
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
                            {isSuper && <span className="text-[8px] text-amber-500 font-black">所有者</span>}
                            {!isSuper && isDynAdmin && <span className="text-[8px] text-purple-500 font-black">管理者</span>}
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
                                    await fb.upd(getDocRef('users', u.id), { coins: newCoins });
                                    showToast(`@${u.id} のコインを ${newCoins} C に設定しました！`);
                                  } catch {
                                    try {
                                      const s = safeStorage.getItem('wase_db_users');
                                      if (s) {
                                        const dict = JSON.parse(s);
                                        if (dict[u.id]) { dict[u.id].coins = newCoins; safeStorage.setItem('wase_db_users', JSON.stringify(dict)); }
                                      }
                                    } catch {}
                                    showToast(`⚠️DB制限中: ローカルでコインを ${newCoins} C に設定しました`);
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
                            {isSuper ? (
                              <span className="text-[10px] text-slate-400 font-bold italic">所有者保護</span>
                            ) : adminUsers.includes(loginUser?.id) ? (
                              isDynAdmin ? (
                                <button
                                  onClick={async () => {
                                    if (u.id === loginUser?.id) {
                                      showToast("自分の管理者権限を解除することはできません！");
                                      return;
                                    }
                                    if (!ensureUidOwnershipForWrite('管理者権限の解除')) return;
                                    if (confirm(`@${u.id} の管理者権限を解除しますか？`)) {
                                      try {
                                        await fb.upd(getDocRef('users', u.id), { role: 'user', isAdmin: false });
                                        const targetUids = Array.from(new Set([u.authUid, ...(Array.isArray(u.authUids) ? u.authUids : [])].filter(Boolean)));
                                        for (const targetUid of targetUids) {
                                          await fb.del(getDocRef('admins', targetUid)).catch(() => {});
                                        }
                                        showToast(`@${u.id} の管理者権限を解除しました！`);
                                      } catch (err: any) {
                                        showToast(formatFirestoreWriteError(err, '管理者権限の解除に失敗しました。'));
                                      }
                                    }
                                  }}
                                  className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-[10px] font-black transition border-0 cursor-pointer shadow-sm"
                                >
                                  権限を剥奪
                                </button>
                              ) : (
                                <button
                                  onClick={async () => {
                                    if (!ensureUidOwnershipForWrite('管理者権限の付与')) return;
                                    if (confirm(`@${u.id} を管理者（Admin）に指名しますか？`)) {
                                      try {
                                        await fb.upd(getDocRef('users', u.id), { role: 'admin', isAdmin: true });
                                        const targetUids = Array.from(new Set([u.authUid, ...(Array.isArray(u.authUids) ? u.authUids : [])].filter(Boolean)));
                                        for (const targetUid of targetUids) {
                                          await fb.setDoc(getDocRef('admins', targetUid), { role: 'admin', userId: u.id, time: Date.now() }).catch(() => {});
                                        }
                                        showToast(`@${u.id} に管理者権限を付与しました！`);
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
                            {u.id !== loginUser?.id && !isSuper && (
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
                                if (confirm(`@${u.id} のマスターキーを発行しますか？\nキー: ${key}\n\nこのキーはDBにはSHA3-512ハッシュ化して保存されます。ユーザーに安全な経路で伝えてください。`)) {
                                  try {
                                    await fb.setDoc(getDocRef('users_secrets', u.id), { masterKey: hashNewInput(key) }, { merge: true });
                                    window.prompt("マスターキーをコピーしてください (再表示不可):", key);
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
