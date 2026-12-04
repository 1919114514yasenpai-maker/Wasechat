import React from 'react';
import Icon from '../common/Icon';
import { fb } from '../../firebase/firebase';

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
  const getDocRef = (colName: string, docId: string) => fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);

  const content = (
        <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl ${embedded ? 'p-4 sm:p-5' : 'rounded-3xl p-6 shadow-xl'}`} style={customCardStyle}>
          <div className="flex items-center gap-3 border-b pb-4 mb-4 border-slate-200 dark:border-slate-800">
            <span className="p-3 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-2xl text-white shadow-lg">
              <Icon name="BellRing" size={24} />
            </span>
            <div>
              <h2 className="font-black text-lg text-slate-800 dark:text-white">iPad通知センター 連携テスト</h2>
            </div>
          </div>

          <div className={`${styles.bgInput} rounded-2xl p-4 mb-6 border ${styles.borderMain} flex flex-col gap-4`} style={customBgStyle}>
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
                        <span className="text-rose-600 dark:text-rose-400 font-extrabold text-sm">拒否されています (iPadの「設定」アプリ ➔「通知」からWasechatを許可してください)</span>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t pt-6 border-slate-200 dark:border-slate-800">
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
              className={`p-5 ${styles.bgInput} hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-800 dark:text-white rounded-2xl border ${styles.borderMain} transition flex flex-col items-center justify-center text-center gap-2 cursor-pointer`}
              style={customBgStyle}
            >
              <Icon name="Zap" size={28} className="text-amber-500 animate-bounce" />
              <span className="font-extrabold text-xs">DM即時通知テスト</span>
              <span className="text-[10px] text-slate-550 dark:text-slate-400">アプリを開いた状態で今すぐ確認</span>
            </button>

            <button
              onClick={async () => {
                if (!loginUser) {
                  showToast("ログインしてください！");
                  return;
                }
                if (notifPermission !== 'granted') {
                  showToast("先に通知許可のリクエストを行ってください！");
                  return;
                }

                let sub: { endpoint: string; keys: { p256dh: string; auth: string } } | null = null;
                try {
                  if (navigator.serviceWorker) {
                    let reg = await navigator.serviceWorker.getRegistration('/sw.js') || await navigator.serviceWorker.getRegistration();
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

                if (!sub) {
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

                if (!sub || !sub.endpoint) {
                  showToast("先に「24時間バックグラウンド通知を有効にする」を完了してください！");
                  return;
                }

                try {
                  showToast("🚨 5秒後にサーバーから本物のWeb Pushを送信します。すぐにホーム画面に戻してください！（※タスクキルはしないでください）");
                  const testPayload = JSON.stringify({
                    subscription: sub,
                    targetUserId: loginUser.id,
                    senderUserId: loginUser.id,
                    title: '💬 @Mutsu_0120 (DM)',
                    body: '新着DM: 「24時間いつでも届く本物のバックグラウンドプッシュ通知のテスト成功です！🎉」',
                    tag: 'test_push_' + Date.now(),
                    url: '/',
                    delay: 5000
                  });
                  postPushPayloadWithFailover(testPayload, true)
                    .then(async (res) => {
                      if (!res) {
                        showToast("❌ プッシュサーバーへ接続できませんでした");
                        return;
                      }
                      if (res.ok) {
                        showToast("✅ Pushサーバーへの送信は成功しました（通知が表示されない場合は端末の通知設定またはiPad PWAの再読み込みをご確認ください）");
                      } else {
                        let errorMsg = "";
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
                        if (res.status === 410 || errorMsg.includes("expired") || errorMsg.includes("gone") || errorMsg.includes("invalid")) {
                          showToast("❌ 送信失敗: 古いまたは無効な購読です。「24時間バックグラウンド通知を有効にする」をもう一度タップして、最新の鍵で購読を更新してください！ ⚠️");
                        } else {
                          showToast(`❌ プッシュ送信エラー (${res.status}): ${errorMsg}`);
                        }
                      }
                    })
                    .catch((e) => {
                      if (!(String(e.message).includes("Load failed") || String(e.message).includes("Failed to fetch") || String(e.message).includes("network"))) {
                        showToast(`❌ 送信リクエストエラー: ${e.message}`);
                      }
                    });
                } catch (e: any) {
                  showToast(`❌ エラー: ${e.message}`);
                }
              }}
              className="p-5 bg-[#7c3aed]/10 hover:bg-[#7c3aed]/20 dark:bg-[#7c3aed]/20 dark:hover:bg-[#7c3aed]/30 text-[#7c3aed] dark:text-purple-300 rounded-2xl border border-purple-500/20 transition flex flex-col items-center justify-center text-center gap-2 cursor-pointer"
            >
              <Icon name="Timer" size={28} className="text-purple-500 animate-pulse" />
              <span className="font-extrabold text-xs">5秒後に疑似DMを受信 (バックグラウンド用)</span>
              <span className="text-[10px] text-purple-650 dark:text-purple-400">本物のWeb Push: アプリを閉じてスリープ状態で検証可能</span>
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
