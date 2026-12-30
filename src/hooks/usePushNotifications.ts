import { useEffect, useRef } from 'react';
import { fb } from '../firebase/firebase';
import { getDocRef } from '../lib/firebase/refs';
import { safeStorage } from '../lib/storage/storage';
import { isRoomMutedForUser } from '../lib/chat/roomHelpers';
import { extractMentionUserIds } from '../lib/chat/mentionHelpers';
import { isE2eeText, isE2eeImage } from '../lib/security/e2ee';
import { formatSpoilerPreview } from '../lib/chat/spoiler';
import {
  VAPID_PUBLIC_KEY,
  urlBase64ToUint8Array,
  extractValidPushSubscriptions,
  mergeDevicePushSubscription,
  removeExpiredEndpointsFromPushSub,
  extractCleanSubFromBrowser,
  postPushPayloadWithFailover,
  postServerResolvedPushPayload,
} from '../lib/network/webPushHelpers';

export interface UsePushNotificationsParams {
  isDbReady: boolean;
  bootTier2Ready: boolean;
  loginUser: any;
  isAdmin: boolean;
  hasActiveFirebaseOwnership: boolean;
  currentFbUid: string;
  dbUsers: Record<string, any>;
  dbUsersRef: React.MutableRefObject<any>;
  allRoomsList: any[];
  notifPermission: NotificationPermission;
  setNotifPermission: React.Dispatch<React.SetStateAction<NotificationPermission>>;
  setRoom: (roomId: string) => void;
  setIsMobileSidebarOpen: (v: boolean) => void;
  showToast: (msg: string) => void;
  resolveDmPeerId: (roomId?: string, myId?: string, participants?: string[]) => string;
  decryptRoomTextWithCompat: (
    targetRoomId: string,
    cipherText: string,
    participants?: string[]
  ) => Promise<{ text: string | null; legacyWeak: boolean }>;
}

export function usePushNotifications({
  isDbReady,
  bootTier2Ready,
  loginUser,
  isAdmin,
  hasActiveFirebaseOwnership,
  currentFbUid,
  dbUsers,
  dbUsersRef,
  allRoomsList,
  notifPermission,
  setNotifPermission,
  setRoom,
  setIsMobileSidebarOpen,
  showToast,
  resolveDmPeerId,
  decryptRoomTextWithCompat,
}: UsePushNotificationsParams) {
  const hasActiveWebPushSubRef = useRef<boolean>(false);
  const pushAutoSyncedUidRef = useRef<string>('');
  const notifiedMessageIdsRef = useRef<Set<string>>(
    (() => {
      try {
        const saved = safeStorage.getItem('wase_notified_msg_ids');
        const arr = saved ? JSON.parse(saved) : [];
        return new Set<string>(Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []);
      } catch {
        return new Set<string>();
      }
    })()
  );

  const requestNotificationPermissionSafely = async (): Promise<NotificationPermission> => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
    if (Notification.permission !== 'default') return Notification.permission;
    return await new Promise<NotificationPermission>((resolve) => {
      const timeoutId = setTimeout(() => {
        resolve(Notification.permission);
      }, 15000);
      try {
        const p = Notification.requestPermission((res) => {
          clearTimeout(timeoutId);
          resolve(res);
        });
        if (p && typeof p.then === 'function') {
          p.then((res) => {
            clearTimeout(timeoutId);
            resolve(res);
          }).catch(() => {
            clearTimeout(timeoutId);
            resolve(Notification.permission);
          });
        }
      } catch {
        clearTimeout(timeoutId);
        resolve(Notification.permission);
      }
    });
  };

  const showOsNotificationSafely = async (
    title: string,
    body: string,
    tag?: string,
    extraData?: Record<string, any>
  ) => {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
    const iconUrl = window.location.origin + '/pwa_icon_512.jpg';
    const notifTag = tag || 'wasechat_' + Date.now();
    try {
      if (navigator.serviceWorker) {
        let reg: ServiceWorkerRegistration | undefined;
        try {
          reg =
            (await navigator.serviceWorker.getRegistration('/sw.js')) ||
            (await navigator.serviceWorker.getRegistration());
          if (!reg) {
            reg = await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1200)),
            ]);
          }
        } catch {}
        if (reg && typeof reg.showNotification === 'function') {
          const targetUrl = extraData?.roomId
            ? `/?room=${encodeURIComponent(extraData.roomId)}`
            : extraData?.url || '/';
          try {
            await reg.showNotification(title, {
              body,
              icon: iconUrl,
              tag: notifTag,
              renotify: false,
              data: { url: targetUrl, ...(extraData || {}) },
            } as any);
            return;
          } catch {
            try {
              await reg.showNotification(title, {
                body,
                icon: iconUrl,
                tag: notifTag,
                data: { url: targetUrl, ...(extraData || {}) },
              } as any);
              return;
            } catch {}
          }
        }
      }
      const n = new Notification(title, {
        body,
        icon: iconUrl,
        tag: notifTag,
      });
      n.onclick = () => {
        try {
          window.focus();
        } catch {}
        if (extraData?.roomId) {
          setRoom(extraData.roomId);
          setIsMobileSidebarOpen(false);
        }
        try {
          n.close();
        } catch {}
      };
    } catch (err) {
      console.warn('OS notification fallback error:', err);
    }
  };

  const subscribeToWebPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window) || !loginUser) return;
    try {
      const permission = await requestNotificationPermissionSafely();
      setNotifPermission(permission);
      if (permission !== 'granted') {
        showToast('通知権限が許可されていません。端末またはブラウザの通知設定をご確認ください。');
        return;
      }
      if (!navigator.serviceWorker) {
        showToast('Service Workerが非対応です');
        return;
      }

      let reg: ServiceWorkerRegistration;
      try {
        reg = await navigator.serviceWorker.register('/sw.js');
        await reg.update().catch(() => {});

        const activeSW = reg.installing || reg.waiting || reg.active;
        if (activeSW && activeSW.state !== 'activated') {
          await new Promise<void>((resolve) => {
            const stateListener = () => {
              if (activeSW.state === 'activated') {
                activeSW.removeEventListener('statechange', stateListener);
                resolve();
              }
            };
            activeSW.addEventListener('statechange', stateListener);
            setTimeout(resolve, 5000);
          });
        }
      } catch (swErr) {
        console.warn('Service Worker register/update failed, falling back to ready...', swErr);
        reg = await navigator.serviceWorker.ready;
      }

      if (!reg.pushManager) {
        showToast('Web Pushが利用できません（Safariの場合は「ホーム画面に追加」から起動してください）');
        return;
      }
      const convertedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);

      try {
        const existingSub = await reg.pushManager.getSubscription();
        const existingKeyBuf = existingSub?.options?.applicationServerKey;
        if (existingSub && existingKeyBuf) {
          const existingBytes = new Uint8Array(existingKeyBuf);
          const mismatch =
            existingBytes.length !== convertedKey.length ||
            existingBytes.some((b, idx) => b !== convertedKey[idx]);
          if (mismatch) {
            await existingSub.unsubscribe().catch(() => {});
          }
        }
      } catch {}

      let subscription;
      try {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedKey,
        });
      } catch (err: any) {
        console.warn('Direct subscription failed, clearing old subscription first and retrying...', err);
        try {
          const existingSub = await reg.pushManager.getSubscription();
          if (existingSub) {
            await existingSub.unsubscribe().catch(() => {});
          }
        } catch {}
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedKey,
        });
      }

      const cleanSubscription = extractCleanSubFromBrowser(subscription);
      if (!cleanSubscription) {
        showToast('Push購読鍵の取得に失敗しました。再試行してください。');
        return;
      }

      const privDocRef = getDocRef('users_private', loginUser.id);
      const userDocRef = getDocRef('users', loginUser.id);
      const [privSnap, userSnap] = await Promise.all([
        fb.getDocFromServer(privDocRef).catch(() => null),
        fb.getDocFromServer(userDocRef).catch(() => null),
      ]);
      const currentPrivateDoc =
        privSnap && privSnap.exists?.() ? privSnap.data() : undefined;
      const legacyUserDoc =
        userSnap && userSnap.exists?.() ? userSnap.data() : dbUsersRef.current?.[loginUser.id] || loginUser;
      const existingPushSub = currentPrivateDoc?.pushSubscription || legacyUserDoc?.pushSubscription;
      const mergedPushSub = mergeDevicePushSubscription(existingPushSub, cleanSubscription);
      delete (mergedPushSub as any).e2eePubKey;
      delete (mergedPushSub as any).e2eePubHistory;
      delete (mergedPushSub as any).e2eeUpdatedAt;
      await fb.setDoc(
        privDocRef,
        {
          id: loginUser.id,
          pushSubscription: mergedPushSub,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      hasActiveWebPushSubRef.current = true;
      showToast('🎉 バックグラウンドプッシュ通知を購読しました！');
    } catch (err: any) {
      console.error('Push subscription error:', err);
      showToast(`購読エラー: ${err.message || err}`);
    }
  };

  useEffect(() => {
    if (!isDbReady || !bootTier2Ready || !loginUser?.id || !hasActiveFirebaseOwnership) return;
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
      hasActiveWebPushSubRef.current = false;
      return;
    }
    if (!navigator.serviceWorker) return;
    const syncKey = `${loginUser.id}:${currentFbUid}`;
    if (pushAutoSyncedUidRef.current === syncKey) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      (async () => {
        try {
          let reg = await navigator.serviceWorker.getRegistration('/sw.js');
          if (!reg) {
            reg = await navigator.serviceWorker.register('/sw.js').catch(() => undefined);
          }
          if (!reg) return;
          if (!reg.active) {
            const readyReg = await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 5000)),
            ]).catch(() => undefined);
            if (readyReg) reg = readyReg;
          }
          if (!reg || !reg.pushManager || cancelled) return;

          const expectedKeyBytes = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
          let browserSub = await reg.pushManager.getSubscription().catch(() => null);
          if (browserSub?.options?.applicationServerKey) {
            const actualBytes = new Uint8Array(browserSub.options.applicationServerKey);
            const keyMismatch =
              actualBytes.length !== expectedKeyBytes.length ||
              actualBytes.some((b, idx) => b !== expectedKeyBytes[idx]);
            if (keyMismatch) {
              await browserSub.unsubscribe().catch(() => {});
              browserSub = null;
            }
          }
          if (!browserSub) {
            browserSub = await reg.pushManager
              .subscribe({
                userVisibleOnly: true,
                applicationServerKey: expectedKeyBytes,
              })
              .catch((subErr) => {
                console.warn('[PushAutoSync] subscribe failed:', subErr?.message || subErr);
                return null;
              });
          }
          if (!browserSub || cancelled) return;

          const cleanSub = extractCleanSubFromBrowser(browserSub);
          if (!cleanSub) return;

          hasActiveWebPushSubRef.current = true;

          const privDocRef = getDocRef('users_private', loginUser.id);
          const privSnap: any = await fb.getDocFromServer(privDocRef).catch(() => null);
          if (cancelled) return;
          const existingData =
            privSnap && privSnap.exists?.()
              ? privSnap.data()?.pushSubscription
              : (dbUsersRef.current?.[loginUser.id] || loginUser)?.pushSubscription;
          const rawDeviceCount = Array.isArray(existingData?.devices) ? existingData.devices.length : 0;
          const hasUntaggedLegacyDevices =
            Array.isArray(existingData?.devices) && existingData.devices.some((d: any) => d && !d.deviceId);
          const existingSubs = extractValidPushSubscriptions(existingData);
          const alreadySynced =
            !hasUntaggedLegacyDevices &&
            rawDeviceCount <= existingSubs.length &&
            existingSubs.some(
              (s) =>
                s.endpoint === cleanSub.endpoint &&
                s.keys.p256dh === cleanSub.keys.p256dh &&
                s.keys.auth === cleanSub.keys.auth &&
                s.deviceId === cleanSub.deviceId
            );
          if (!alreadySynced) {
            const mergedPushSub = mergeDevicePushSubscription(existingData, cleanSub);
            delete (mergedPushSub as any).e2eePubKey;
            delete (mergedPushSub as any).e2eePubHistory;
            delete (mergedPushSub as any).e2eeUpdatedAt;
            await fb.setDoc(
              privDocRef,
              {
                id: loginUser.id,
                pushSubscription: mergedPushSub,
                updatedAt: Date.now(),
              },
              { merge: true }
            );
          }
          if (!cancelled) {
            pushAutoSyncedUidRef.current = syncKey;
          }
        } catch (err) {
          console.warn('[PushAutoSync] deferred retry needed:', err);
        }
      })();
    }, 1200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isDbReady, bootTier2Ready, loginUser?.id, hasActiveFirebaseOwnership, currentFbUid, notifPermission]);

  const sendPushNotificationToUser = async (
    targetUserId: string,
    title: string,
    body: string,
    pushTag?: string,
    roomId?: string,
    messageId?: string
  ) => {
    try {
      if (!targetUserId || !loginUser?.id) return;

      if (targetUserId !== loginUser.id) {
        const serverPayload = JSON.stringify({
          targetUserId,
          senderUserId: loginUser.id,
          ...(messageId ? { messageId } : {}),
          title,
          body,
          ...(pushTag ? { tag: pushTag } : {}),
          ...(roomId ? { roomId } : {}),
          url: roomId ? `/?room=${encodeURIComponent(roomId)}` : '/',
        });
        const res = await postServerResolvedPushPayload(serverPayload, true);
        if (!res) {
          console.warn('[Push] cross-user request failed (no response):', targetUserId);
        } else if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          console.warn(
            '[Push] cross-user send failed:',
            targetUserId,
            res.status,
            errJson?.error || res.statusText || ''
          );
        }
        return;
      }

      let targetUserData = dbUsers?.[targetUserId];
      if (!targetUserData || !targetUserData.pushSubscription) {
        const privSnap = await fb.getDoc(getDocRef('users_private', targetUserId)).catch(() => null);
        if (privSnap?.exists?.()) {
          targetUserData = { ...(targetUserData || {}), ...privSnap.data() };
        }
      }
      if (!targetUserData || !targetUserData.pushSubscription) {
        const targetUserSnap = await fb.getDoc(getDocRef('users', targetUserId)).catch(() => null);
        if (targetUserSnap?.exists?.()) {
          targetUserData = { ...targetUserSnap.data(), ...(targetUserData || {}) };
        }
      }
      if (roomId && isRoomMutedForUser(targetUserData?.mutedRooms, roomId)) {
        return;
      }
      const targetPushData = targetUserData?.pushSubscription;
      const subscriptions = extractValidPushSubscriptions(targetPushData);
      if (subscriptions.length === 0) return;

      const expiredEndpoints = new Set<string>();
      await Promise.allSettled(
        subscriptions.map(async (subscription) => {
          const payload = JSON.stringify({
            subscription,
            targetUserId,
            senderUserId: loginUser.id,
            ...(messageId ? { messageId } : {}),
            title,
            body,
            ...(pushTag ? { tag: pushTag } : {}),
            ...(roomId ? { roomId } : {}),
            url: roomId ? `/?room=${encodeURIComponent(roomId)}` : '/',
          });
          const res = await postPushPayloadWithFailover(payload, true);
          if (res) {
            if (res.status === 410) {
              expiredEndpoints.add(subscription.endpoint);
            } else if (res.ok) {
              const data = await res.json().catch(() => ({}));
              if (data?.gone) {
                expiredEndpoints.add(subscription.endpoint);
              }
            }
          }
        })
      );

      if (expiredEndpoints.size > 0 && (targetUserId === loginUser?.id || isAdmin)) {
        const nextPushSub = removeExpiredEndpointsFromPushSub(targetPushData, expiredEndpoints);
        await fb
          .setDoc(
            getDocRef('users_private', targetUserId),
            {
              id: targetUserId,
              pushSubscription: nextPushSub,
              updatedAt: Date.now(),
            },
            { merge: true }
          )
          .catch(() => {});
      }
    } catch (error) {
      console.error('Failed to send push notification to user:', targetUserId, error);
    }
  };

  const triggerPushForMessage = async (msgDoc: any, plainTextOverride?: string) => {
    if (!loginUser || !msgDoc?.roomId) return;
    const isDm = msgDoc.roomId.startsWith('dm_');
    const isPrivateRoom = msgDoc.roomId.startsWith('pri_') && msgDoc.roomId !== 'private_rooms';
    const isEncryptedPayload = isE2eeText(msgDoc.t) || isE2eeImage(msgDoc.img);
    const isConfidential = isDm || isPrivateRoom || isEncryptedPayload;

    let displayText = '🔒 新着メッセージが届きました';
    if (msgDoc.viewOnce === true) {
      displayText = '🔒 一度きりのメッセージが届きました';
    } else if (isConfidential) {
      if (msgDoc.isSticker) {
        displayText = '🔒 スタンプが届きました';
      } else if (isDm) {
        displayText = '🔒 新着のダイレクトメッセージが届きました';
      } else {
        displayText = '🔒 プライベートルームに新着メッセージが届きました';
      }
    } else {
      const rawResolved = typeof plainTextOverride === 'string' ? plainTextOverride : String(msgDoc.t || '');
      const resolvedBody = isE2eeText(rawResolved) ? '' : formatSpoilerPreview(rawResolved, '[ネタバレ]');
      displayText = msgDoc.isSticker
        ? 'スタンプを送信しました 🎨'
        : resolvedBody
        ? resolvedBody
        : '画像を送信しました 📷';
    }

    const pushTag = msgDoc.id ? `msg_${msgDoc.id}` : `msg_${Date.now()}`;
    const pushedUserIds = new Set<string>();
    const senderLabel = msgDoc.isAnonymous ? '匿名' : `@${loginUser.id}`;
    const verifiedMessageId = typeof msgDoc.id === 'string' && msgDoc.id.startsWith('msg_') ? msgDoc.id : undefined;

    let dmTargetUserId = '';
    if (isDm) {
      dmTargetUserId = resolveDmPeerId(msgDoc.roomId, loginUser.id, msgDoc.participants);
      if (dmTargetUserId && dmTargetUserId !== loginUser.id) {
        pushedUserIds.add(dmTargetUserId);
        sendPushNotificationToUser(
          dmTargetUserId,
          `💬 ${senderLabel} (DM)`,
          displayText,
          pushTag,
          msgDoc.roomId,
          verifiedMessageId
        );
      }
    }

    let priRoomMembers: string[] | null = null;
    let priRoomName = 'プライベートルーム';
    if (isPrivateRoom) {
      let priRoom = allRoomsList.find((r) => r.id === msgDoc.roomId);
      if (!priRoom) {
        try {
          const roomSnap = await fb.getDoc(getDocRef('rooms', msgDoc.roomId));
          if (roomSnap.exists()) priRoom = { id: roomSnap.id, ...roomSnap.data() };
        } catch {}
      }
      if (priRoom) {
        priRoomName = priRoom.name || 'プライベートルーム';
        const memberSet = new Set<string>([
          ...(Array.isArray(priRoom.members) ? priRoom.members : []),
          ...(priRoom.creator ? [priRoom.creator] : []),
        ]);
        priRoomMembers = Array.from(memberSet).filter(
          (uid) => uid && uid !== loginUser.id && /^[a-zA-Z0-9_\-]{1,48}$/.test(uid)
        );
      }
    }

    if (!isConfidential && msgDoc.t && !isE2eeText(msgDoc.t)) {
      const mentions = extractMentionUserIds(msgDoc.t);
      mentions.forEach((targetId) => {
        if (!targetId || targetId === loginUser.id || pushedUserIds.has(targetId)) return;
        pushedUserIds.add(targetId);
        sendPushNotificationToUser(
          targetId,
          `🔔 ${senderLabel} からのメンション`,
          displayText,
          pushTag,
          msgDoc.roomId,
          verifiedMessageId
        );
      });
    }

    if (priRoomMembers && priRoomMembers.length > 0) {
      priRoomMembers.forEach((memberId) => {
        if (pushedUserIds.has(memberId)) return;
        pushedUserIds.add(memberId);
        sendPushNotificationToUser(
          memberId,
          `🔒 ${priRoomName}`,
          `${senderLabel}: ${displayText}`,
          pushTag,
          msgDoc.roomId,
          verifiedMessageId
        );
      });
    }
  };

  return {
    hasActiveWebPushSubRef,
    notifiedMessageIdsRef,
    requestNotificationPermissionSafely,
    showOsNotificationSafely,
    subscribeToWebPush,
    sendPushNotificationToUser,
    triggerPushForMessage,
  };
}
