import React, { useState } from 'react';
import Icon from '../common/Icon';
import { fb } from '../../firebase/firebase';
import { CF_PUSH_WORKER_HEALTH_URL } from '../../lib/network/webPushHelpers';

export interface NotificationTestViewProps {
  appId: string;
  styles: any;
  customCardStyle: React.CSSProperties;
  customBgStyle: React.CSSProperties;
  customPrimaryStyle: React.CSSProperties;
  loginUser: any;
  notifPermission: NotificationPermission;
  setNotifPermission: (p: NotificationPermission) => void;
  requestNotificationPermissionSafely: () => Promise<NotificationPermission>;
  subscribeToWebPush: () => void;
  showOsNotificationSafely: (title: string, body: string, tag?: string, extraData?: Record<string, any>) => Promise<void>;
  extractCleanSubFromBrowser: (sub: any) => any;
  extractValidPushSubscriptions: (data: any) => any[];
  postPushPayloadWithFailover: (payload: string, keepalive?: boolean) => Promise<Response | null>;
  expectedVapidPublicKey?: string;
  showToast: (msg: string) => void;
  embedded?: boolean;
}

interface PushDiagState {
  checked: boolean;
  swState: string;
  endpointHost: string;
  browserKeyMatches: boolean | null;
  firestoreSubCount: number | null;
  currentDeviceSynced: boolean | null;
  workerOk: boolean | null;
  workerVapidConfigured: boolean | null;
  workerVapidValid: boolean | null;
  workerVapidMatchesClient: boolean | null;
  workerSaConfigured: boolean | null;
  workerSaTokenOk: boolean | null;
  workerError: string;
}

export const NotificationTestView: React.FC<NotificationTestViewProps> = ({
  appId,
  styles,
  customCardStyle,
  customBgStyle,
  customPrimaryStyle,
  loginUser,
  notifPermission,
  setNotifPermission,
  requestNotificationPermissionSafely,
  subscribeToWebPush,
  showOsNotificationSafely,
  extractCleanSubFromBrowser,
  extractValidPushSubscriptions,
  postPushPayloadWithFailover,
  expectedVapidPublicKey,
  showToast,
  embedded = false,
}) => {
  const [diag, setDiag] = useState<PushDiagState | null>(null);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [isSendingImmediate, setIsSendingImmediate] = useState(false);

  const getDocRef = (colName: string, docId: string) => fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);

  const resolvePushSubscription = async () => {
    let sub: { endpoint: string; keys: { p256dh: string; auth: string } } | null = null;
    try {
      if (navigator.serviceWorker) {
        let reg = (await navigator.serviceWorker.getRegistration('/sw.js')) || (await navigator.serviceWorker.getRegistration());
        if (!reg) {
          reg = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500))
          ]);
        }
        const localSub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
        if (localSub) {
          let keyMismatch = false;
          if (expectedVapidPublicKey && localSub.options?.applicationServerKey) {
            const pad = '='.repeat((4 - (expectedVapidPublicKey.length % 4)) % 4);
            const b64 = (expectedVapidPublicKey + pad).replace(/-/g, '+').replace(/_/g, '/');
            const raw = window.atob(b64);
            const actual = new Uint8Array(localSub.options.applicationServerKey);
            keyMismatch =
              actual.length !== raw.length ||
              actual.some((byte, idx) => byte !== raw.charCodeAt(idx));
          }
          if (keyMismatch) {
            await localSub.unsubscribe().catch(() => {});
            await Promise.resolve(subscribeToWebPush());
            const refreshedSub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
            if (refreshedSub) {
              sub = extractCleanSubFromBrowser(refreshedSub);
            }
          } else {
            sub = extractCleanSubFromBrowser(localSub);
          }
        }
      }
    } catch {}

    if (!sub && loginUser?.id) {
      const privSnap = await fb.getDoc(getDocRef('users_private', loginUser.id)).catch(() => null);
      if (privSnap?.exists?.()) {
        const privData: any = privSnap.data();
        const savedSubs = extractValidPushSubscriptions(privData?.pushSubscription);
        if (savedSubs.length > 0) sub = savedSubs[0];
      }
      if (!sub) {
        const userSnap = await fb.getDoc(getDocRef('users', loginUser.id)).catch(() => null);
        if (userSnap?.exists?.()) {
          const userData: any = userSnap.data();
          const savedSubs = extractValidPushSubscriptions(userData?.pushSubscription);
          if (savedSubs.length > 0) sub = savedSubs[0];
        }
      }
    }
    return sub;
  };

  const formatPushError = async (res: Response): Promise<string> => {
    let errorMsg = '';
    try {
      const text = await res.text();
      try {
        const errJson = JSON.parse(text);
        errorMsg = errJson.error || text;
      } catch {
        errorMsg = text || `HTTP ${res.status}`;
      }
    } catch {
      errorMsg = res.statusText || `HTTP ${res.status}`;
    }
    return errorMsg;
  };

  const runDiagnostics = async () => {
    setIsDiagnosing(true);
    const next: PushDiagState = {
      checked: true,
      swState: '未対応',
      endpointHost: '',
      browserKeyMatches: null,
      firestoreSubCount: null,
      currentDeviceSynced: null,
      workerOk: null,
      workerVapidConfigured: null,
      workerVapidValid: null,
      workerVapidMatchesClient: null,
      workerSaConfigured: null,
      workerSaTokenOk: null,
      workerError: '',
    };
    try {
      let localEndpoint = '';
      if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
        const reg =
          (await navigator.serviceWorker.getRegistration('/sw.js')) ||
          (await navigator.serviceWorker.getRegistration());
        if (!reg) {
          next.swState = '未登録';
        } else if (reg.active) {
          next.swState = 'active';
        } else if (reg.waiting) {
          next.swState = 'waiting';
        } else if (reg.installing) {
          next.swState = 'installing';
        } else {
          next.swState = 'registered';
        }
        const localSub = reg?.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
        if (localSub) {
          localEndpoint = localSub.endpoint || '';
          try {
            next.endpointHost = new URL(localEndpoint).host;
          } catch {
            next.endpointHost = 'unknown';
          }
          if (expectedVapidPublicKey && localSub.options?.applicationServerKey) {
            const pad = '='.repeat((4 - (expectedVapidPublicKey.length % 4)) % 4);
            const b64 = (expectedVapidPublicKey + pad).replace(/-/g, '+').replace(/_/g, '/');
            const raw = window.atob(b64);
            const actual = new Uint8Array(localSub.options.applicationServerKey);
            next.browserKeyMatches =
              actual.length === raw.length &&
              actual.every((byte, idx) => byte === raw.charCodeAt(idx));
          }
        }
      }

      if (loginUser?.id) {
        const privSnap = await fb.getDocFromServer(getDocRef('users_private', loginUser.id)).catch(() => null);
        const savedSubs = privSnap?.exists?.()
          ? extractValidPushSubscriptions(privSnap.data()?.pushSubscription)
          : [];
        next.firestoreSubCount = savedSubs.length;
        next.currentDeviceSynced = localEndpoint
          ? savedSubs.some((s: any) => s.endpoint === localEndpoint)
          : false;
      }

      try {
        const hRes = await fetch(`${CF_PUSH_WORKER_HEALTH_URL}?check=1`, { cache: 'no-store' });
        const hJson = await hRes.json().catch(() => null);
        if (hRes.ok && hJson) {
          next.workerOk = Boolean(hJson.ok);
          next.workerVapidConfigured = typeof hJson.vapidConfigured === 'boolean' ? hJson.vapidConfigured : null;
          next.workerVapidValid = typeof hJson.vapidKeyValid === 'boolean' ? hJson.vapidKeyValid : null;
          next.workerSaConfigured = typeof hJson.saConfigured === 'boolean' ? hJson.saConfigured : null;
          next.workerSaTokenOk = typeof hJson.saTokenOk === 'boolean' ? hJson.saTokenOk : null;
          if (typeof hJson.vapidPublicKey === 'string' && expectedVapidPublicKey) {
            next.workerVapidMatchesClient =
              hJson.vapidPublicKey.replace(/=+$/, '') === expectedVapidPublicKey.trim().replace(/=+$/, '');
          }
          const errs = [hJson.vapidKeyError, hJson.saError].filter(Boolean);
          next.workerError = errs.join(' / ');
        } else {
          next.workerOk = false;
          next.workerError = `HTTP ${hRes.status}`;
        }
      } catch (e: any) {
        next.workerOk = false;
        next.workerError = e?.message || '接続失敗';
      }
    } finally {
      setDiag(next);
      setIsDiagnosing(false);
    }
  };

  const sendRealWebPushTest = async (delayMs: number) => {
    if (!loginUser) {
      showToast("ログインしてください！");
      return;
    }
    if (notifPermission !== 'granted') {
      showToast("先に通知許可のリクエストを行ってください！");
      return;
    }
    const sub = await resolvePushSubscription();
    if (!sub || !sub.endpoint) {
      showToast("先に「24時間バックグラウンド通知を有効にする」を完了してください！");
      return;
    }

    if (delayMs === 0) setIsSendingImmediate(true);
    try {
      if (delayMs > 0) {
        showToast("🚨 5秒後にサーバーから本物のWeb Pushを送信予約します。ホーム画面に戻ってお待ちください！");
      }
      const testPayload = JSON.stringify({
        subscription: sub,
        targetUserId: loginUser.id,
        senderUserId: loginUser.id,
        title: delayMs > 0 ? '💬 @Mutsu_0120 (DM)' : '🔔 Wasechat Web Pushテスト',
        body: delayMs > 0
          ? '新着DM: 「24時間いつでも届く本物のバックグラウンドプッシュ通知のテスト成功です！🎉」'
          : 'サーバー経由のWeb Push配信に成功しました！',
        tag: 'test_push_' + Date.now(),
        url: '/',
        delay: delayMs
      });
      const res = await postPushPayloadWithFailover(testPayload, delayMs > 0);
      if (!res) {
        showToast("❌ プッシュサーバーへ接続できませんでした");
        return;
      }
      if (res.ok) {
        if (delayMs > 0 && res.status === 202) {
          showToast("⏳ 5秒後にWeb Pushを送信予約しました（画面を閉じてお待ちください。届かない場合は「今すぐWeb Push送信テスト」で原因を確認できます）");
        } else {
          showToast("✅ 配信サーバー(FCM/APNs)への送信成功を確認しました！通知センターをご確認ください。");
        }
      } else {
        const errorMsg = await formatPushError(res);
        if (res.status === 410 || errorMsg.includes("expired") || errorMsg.includes("gone") || errorMsg.includes("subscription_expired")) {
          showToast("❌ 送信失敗: 古いまたは無効な購読です。「24時間バックグラウンド通知を有効にする」をもう一度タップして購読を更新してください！");
        } else {
          showToast(`❌ プッシュ送信エラー (${res.status}): ${errorMsg}`);
        }
      }
    } catch (e: any) {
      if (!(String(e.message).includes("Load failed") || String(e.message).includes("Failed to fetch") || String(e.message).includes("network"))) {
        showToast(`❌ 送信リクエストエラー: ${e.message}`);
      }
    } finally {
      if (delayMs === 0) setIsSendingImmediate(false);
    }
  };

  const content = (
        <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl ${embedded ? 'p-4 sm:p-5' : 'rounded-3xl p-6 shadow-xl'}`} style={customCardStyle}>
          <div className="flex items-center justify-between gap-3 border-b pb-4 mb-4 border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <span className="p-3 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-2xl text-white shadow-lg">
                <Icon name="BellRing" size={24} />
              </span>
              <div>
                <h2 className="font-black text-lg text-slate-800 dark:text-white">Push通知 テスト・診断</h2>
              </div>
            </div>
            <button
              onClick={runDiagnostics}
              disabled={isDiagnosing}
              className={`py-2 px-3.5 text-xs font-extrabold rounded-xl border ${styles.borderMain} ${styles.bgInput} hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition shrink-0 cursor-pointer disabled:opacity-50`}
              style={customBgStyle}
            >
              {isDiagnosing ? '診断中...' : '接続診断'}
            </button>
          </div>

          <div className={`${styles.bgInput} rounded-2xl p-4 mb-4 border ${styles.borderMain} flex flex-col gap-4`} style={customBgStyle}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[10px] font-black text-slate-500 uppercase">通知許可ステータス</div>
                <div className="flex items-center gap-2 mt-1">
                  {typeof window !== 'undefined' && 'Notification' in window ? (
                    notifPermission === 'granted' ? (
                      <>
                        <span className="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse" />
                        <span className="text-emerald-600 dark:text-emerald-400 font-extrabold text-sm">許可されています (テスト通知を受け取り可能です)</span>
                      </>
                    ) : notifPermission === 'denied' ? (
                      <>
                        <span className="w-2.5 h-2.5 bg-rose-500 rounded-full" />
                        <span className="text-rose-600 dark:text-rose-400 font-extrabold text-sm">拒否されています (端末の「設定」アプリ ➔「通知」からWasechatを許可してください)</span>
                      </>
                    ) : (
                      <>
                        <span className="w-2.5 h-2.5 bg-amber-500 rounded-full animate-ping" />
                        <span className="text-amber-600 dark:text-amber-400 font-extrabold text-sm">未設定 (通知を許可する必要があります)</span>
                      </>
                    )
                  ) : (
                    <>
                      <span className="w-2.5 h-2.5 bg-slate-400 rounded-full" />
                      <span className="text-slate-500 dark:text-slate-400 font-extrabold text-sm">お使いのブラウザはWeb通知に対応していません</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex gap-2 flex-wrap sm:flex-nowrap">
                {typeof window !== 'undefined' && 'Notification' in window && notifPermission !== 'granted' && (
                  <button
                    onClick={async () => {
                      try {
                        const res = await requestNotificationPermissionSafely();
                        setNotifPermission(res);
                        showToast(`通知権限を「${res}」に設定しました`);
                        if (res === 'granted') {
                          showToast("続いて自動的に24時間バックグラウンド通知の購読処理を開始します... 🚀");
                          setTimeout(() => {
                            subscribeToWebPush();
                          }, 800);
                        }
                      } catch (e: any) {
                        showToast(`エラー: ${e.message}`);
                      }
                    }}
                    className="py-2.5 px-5 bg-purple-600 hover:bg-purple-700 text-white font-extrabold text-xs rounded-xl shadow-md transition shrink-0 cursor-pointer"
                    style={customPrimaryStyle}
                  >
                    通知許可をリクエストする
                  </button>
                )}
                {typeof window !== 'undefined' && 'Notification' in window && notifPermission === 'granted' && (
                  <button
                    onClick={subscribeToWebPush}
                    className="py-2.5 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-md transition shrink-0 cursor-pointer"
                  >
                    24時間バックグラウンド通知を有効にする
                  </button>
                )}
              </div>
            </div>
          </div>

          {diag && (
            <div className={`${styles.bgInput} rounded-2xl p-3.5 mb-5 border ${styles.borderMain} text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5`} style={customBgStyle}>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Service Worker</span>
                <span className={`font-bold ${diag.swState === 'active' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>{diag.swState}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Push配信先</span>
                <span className={`font-bold truncate ${diag.endpointHost ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{diag.endpointHost || '未購読'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">端末VAPID鍵一致</span>
                <span className={`font-bold ${diag.browserKeyMatches === true ? 'text-emerald-600 dark:text-emerald-400' : diag.browserKeyMatches === false ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                  {diag.browserKeyMatches === true ? 'OK' : diag.browserKeyMatches === false ? '不一致（再購読が必要）' : '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">DB登録状況</span>
                <span className={`font-bold ${diag.currentDeviceSynced ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {diag.firestoreSubCount === null ? '未ログイン' : `${diag.firestoreSubCount}台 / 現端末${diag.currentDeviceSynced ? '同期済' : '未同期'}`}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pushサーバー</span>
                <span className={`font-bold ${diag.workerOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {diag.workerOk ? '接続OK' : '接続NG'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">サーバーVAPID鍵</span>
                <span className={`font-bold ${diag.workerVapidMatchesClient === false || diag.workerVapidValid === false ? 'text-rose-600 dark:text-rose-400' : diag.workerVapidValid === true ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
                  {diag.workerVapidMatchesClient === false
                    ? '不一致'
                    : diag.workerVapidValid === true
                    ? 'OK'
                    : diag.workerVapidValid === false
                    ? '無効'
                    : diag.workerVapidConfigured
                    ? '設定済（詳細確認はWorker更新後）'
                    : '未設定'}
                </span>
              </div>
              <div className="flex justify-between gap-2 sm:col-span-2">
                <span className="text-slate-500">他ユーザー宛て配信認証</span>
                <span className={`font-bold ${diag.workerSaTokenOk === true ? 'text-emerald-600 dark:text-emerald-400' : diag.workerSaTokenOk === false ? 'text-rose-600 dark:text-rose-400' : diag.workerSaConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {diag.workerSaTokenOk === true
                    ? 'OK'
                    : diag.workerSaTokenOk === false
                    ? '認証NG'
                    : diag.workerSaConfigured
                    ? '設定済'
                    : '未設定'}
                </span>
              </div>
              {diag.workerError && (
                <div className="sm:col-span-2 text-rose-600 dark:text-rose-400 font-bold break-all">
                  詳細: {diag.workerError}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t pt-5 border-slate-200 dark:border-slate-800">
            <button
              onClick={async () => {
                if (!('Notification' in window)) {
                  showToast("通知がサポートされていません");
                  return;
                }
                if (notifPermission !== 'granted') {
                  showToast("先に通知許可のリクエストを行ってください！");
                  return;
                }
                const t = '💬 @Mutsu_0120 (DM)';
                const b = '新着DM: 「こんにちは！通知センターのテスト送信です」';
                await showOsNotificationSafely(t, b, 'test_instant_' + Date.now(), { url: '/' });
                showToast("DMの即時テスト通知を送信しました！");
              }}
              className={`p-4 ${styles.bgInput} hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-800 dark:text-white rounded-2xl border ${styles.borderMain} transition flex flex-col items-center justify-center text-center gap-2 cursor-pointer`}
              style={customBgStyle}
            >
              <Icon name="Zap" size={24} className="text-amber-500 animate-bounce" />
              <span className="font-extrabold text-xs">端末内即時テスト</span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">ローカル通知の表示確認</span>
            </button>

            <button
              onClick={() => sendRealWebPushTest(0)}
              disabled={isSendingImmediate}
              className="p-4 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 rounded-2xl border border-emerald-500/25 transition flex flex-col items-center justify-center text-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Icon name="Send" size={24} className="text-emerald-500" />
              <span className="font-extrabold text-xs">{isSendingImmediate ? '送信中...' : '今すぐWeb Push送信'}</span>
              <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80">FCM/APNsの応答結果を即時確認</span>
            </button>

            <button
              onClick={() => sendRealWebPushTest(5000)}
              className="p-4 bg-[#7c3aed]/10 hover:bg-[#7c3aed]/20 dark:bg-[#7c3aed]/20 dark:hover:bg-[#7c3aed]/30 text-[#7c3aed] dark:text-purple-300 rounded-2xl border border-purple-500/20 transition flex flex-col items-center justify-center text-center gap-2 cursor-pointer"
            >
              <Icon name="Timer" size={24} className="text-purple-500 animate-pulse" />
              <span className="font-extrabold text-xs">5秒後に疑似DM受信</span>
              <span className="text-[10px] text-purple-650 dark:text-purple-400">閉じてバックグラウンド受信確認</span>
            </button>
          </div>
        </div>
  );

  if (embedded) {
    return <div className="space-y-4">{content}</div>;
  }

  return (
    <div className="flex-1 overflow-y-auto animate-fadeIn p-4 md:p-6 pb-0 md:pb-0 w-full relative min-h-0 flex flex-col">
      <div className="max-w-3xl mx-auto w-full space-y-6 flex-1 flex flex-col pb-0">
        {content}
      </div>
    </div>
  );
};

export default NotificationTestView;
