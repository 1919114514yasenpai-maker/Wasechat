import { useEffect, useRef } from 'react';
import { fb, getAppCheckToken, testConnection } from '../firebase/firebase';
import { getColRef, getDocRef, sanitizePublicUserRecord, stripSensitiveUserFields } from '../lib/firebase/refs';
import { safeStorage } from '../lib/storage/storage';
import {
  getNetworkConnection,
  isSlowConnectionInfo,
  hasSufficientSpeedForVerification,
  scheduleIdleTask,
} from '../lib/network/speedGate';
import { isChannelNavigationInProgress } from '../lib/network/channelSwitch';
import { persistListLight, persistMessagesLight, persistUsersLight } from '../lib/storage/persistLight';
import {
  deriveSharedScopeAesKey,
  derivePersonalAesKey,
  decryptRecordFields,
  decryptKeyVaultFromCloud,
  deriveLegacyAutoVaultPassphrase,
  extractUserE2eePubKey,
  extractUserE2eePubKeyList,
  getUserE2eeKeyPairHistory,
  getOrCreateUserE2eeKeyPair,
  clearE2eeRuntimeCaches,
  type StoredE2eeKeyPair,
  type E2eeKeyVaultRecord,
} from '../lib/security/e2ee';
import { getOrCreateHybridKemKeypair } from '../lib/security/quantumCrypto';
import { MAX_BOOKMARKS, MAX_BOOKMARK_LISTS, type BookmarkItem, type BookmarkListItem } from '../lib/social/bookmarkHelpers';
import { MAX_INBOX_NOTIFICATIONS, type InboxNotificationItem } from '../lib/chat/mentionHelpers';
import { isUserBlocked, type BlockedUsersMap } from '../lib/social/blockHelpers';
import type { PollItem, CoinGiftItem } from '../components/chat/modals/PollsGiftsModals';
import type { ShopFrameItem } from '../lib/social/creatorEconomy';
import { QA_WORKSPACE_DOC_ID, type QaWorkspaceConfig } from '../lib/workspace/googleWorkspaceQa';
import type { MaintenanceConfig } from '../components/common/MaintenanceScreen';
import { isUserTimedOut, parseTimeoutFromBanDoc, type TimeoutRecord } from '../lib/admin/timeoutHelpers';

export interface UseFirestoreListenersParams {
  isDbReady: boolean;
  currentUser: any;
  loginUser: any;
  setLoginUser: React.Dispatch<React.SetStateAction<any>>;
  isAdmin: boolean;
  room: string;
  lowDataMode: boolean;
  setLowDataMode: React.Dispatch<React.SetStateAction<boolean>>;
  bootTier2Ready: boolean;
  setBootTier2Ready: React.Dispatch<React.SetStateAction<boolean>>;
  initialLoadSettled: boolean;
  setInitialLoadSettled: React.Dispatch<React.SetStateAction<boolean>>;
  measuredBootLatencyMs: number | null;
  setMeasuredBootLatencyMs: React.Dispatch<React.SetStateAction<number | null>>;
  speedVerifyTrigger: number;
  setSpeedVerifyTrigger: React.Dispatch<React.SetStateAction<number>>;
  hasActiveFirebaseOwnership: boolean;
  hybridKemReady: boolean;
  setHybridKemReady: React.Dispatch<React.SetStateAction<boolean>>;
  timelineLimitBoost: number;

  dbUsers: Record<string, any>;
  dbUsersRef: React.MutableRefObject<any>;
  blockedUsersRef?: React.MutableRefObject<BlockedUsersMap>;
  setDbUsers: React.Dispatch<React.SetStateAction<any>>;
  setBanList: React.Dispatch<React.SetStateAction<any[]>>;
  setActiveTimeouts?: React.Dispatch<React.SetStateAction<Record<string, TimeoutRecord>>>;
  setPinnedTweetId: React.Dispatch<React.SetStateAction<any>>;
  setRoom: (r: string) => void;
  showToast: (msg: string) => void;

  myE2eeKeyPair: StoredE2eeKeyPair | null;
  setMyE2eeKeyPair: React.Dispatch<React.SetStateAction<StoredE2eeKeyPair | null>>;
  myE2eeKeyPairRef: React.MutableRefObject<StoredE2eeKeyPair | null>;
  myE2eeKeyPairHistoryRef: React.MutableRefObject<StoredE2eeKeyPair[]>;
  e2eeKeyHistoryVersion: number;
  setE2eeKeyHistoryVersion: React.Dispatch<React.SetStateAction<number>>;
  setPrivateRoomE2eeKeys: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setDecryptedMessages: React.Dispatch<React.SetStateAction<any>>;
  e2eePubSyncedRef: React.MutableRefObject<string>;
  setE2eeCloudVault: React.Dispatch<React.SetStateAction<E2eeKeyVaultRecord | null>>;
  setE2eeCloudVaultChecked: React.Dispatch<React.SetStateAction<boolean>>;
  setE2eeAutoSyncStatus: React.Dispatch<React.SetStateAction<any>>;

  setAllRoomsList: React.Dispatch<React.SetStateAction<any[]>>;
  setPublicRooms: React.Dispatch<React.SetStateAction<any>>;
  setThreadRooms: React.Dispatch<React.SetStateAction<any>>;
  setStories: React.Dispatch<React.SetStateAction<any[]>>;
  setAllReplies: React.Dispatch<React.SetStateAction<any[]>>;
  setNewsList: React.Dispatch<React.SetStateAction<any[]>>;
  policyTerms: string;
  setPolicyTerms: React.Dispatch<React.SetStateAction<string>>;
  policyPrivacy: string;
  setPolicyPrivacy: React.Dispatch<React.SetStateAction<string>>;
  setQaWorkspaceConfig?: React.Dispatch<React.SetStateAction<QaWorkspaceConfig | null>>;
  setMaintenanceConfig?: React.Dispatch<React.SetStateAction<MaintenanceConfig>>;
  activePolicyDoc: 'privacy' | 'terms' | null;
  setTweets: React.Dispatch<React.SetStateAction<any[]>>;
  setBlogs: React.Dispatch<React.SetStateAction<any[]>>;
  setShopFrames: React.Dispatch<React.SetStateAction<ShopFrameItem[]>>;
  shopStickerPacks: any[];
  setShopStickerPacks: React.Dispatch<React.SetStateAction<any[]>>;
  setShopThemes: React.Dispatch<React.SetStateAction<any[]>>;
  isStickerMenuOpen: boolean;
  isTweetStickerMenuOpen: boolean;
  isSettingsOpen: boolean;
  isTweetFormOpen: boolean;
  stickerReactTarget: any;
  creatorShowcaseId: string | null;
  setPublicCheers: React.Dispatch<React.SetStateAction<any[]>>;
  setSpotlightBoosts: React.Dispatch<React.SetStateAction<any[]>>;
  allMessages: any[];
  setAllMessages: React.Dispatch<React.SetStateAction<any[]>>;
  setAllFriends: React.Dispatch<React.SetStateAction<any[]>>;
  polls: PollItem[];
  setPolls: React.Dispatch<React.SetStateAction<PollItem[]>>;
  coinGifts: CoinGiftItem[];
  setCoinGifts: React.Dispatch<React.SetStateAction<CoinGiftItem[]>>;
  fetchedEmbedIdsRef: React.MutableRefObject<Set<string>>;
  rawBookmarksRef: React.MutableRefObject<BookmarkItem[]>;
  rawBookmarksVersion: number;
  setRawBookmarksVersion: React.Dispatch<React.SetStateAction<number>>;
  setBookmarks: React.Dispatch<React.SetStateAction<BookmarkItem[]>>;
  setBookmarkLists: React.Dispatch<React.SetStateAction<BookmarkListItem[]>>;
  setInboxNotifications: React.Dispatch<React.SetStateAction<InboxNotificationItem[]>>;
  prevInboxIdsRef: React.MutableRefObject<Set<string> | null>;
  appStartTimeRef: React.MutableRefObject<number>;
  focusedTweetId: string | null;
  setFocusedTweetId: React.Dispatch<React.SetStateAction<string | null>>;
  joinedPrivateRooms: string[];
  setReports: React.Dispatch<React.SetStateAction<any[]>>;
  setBugs: React.Dispatch<React.SetStateAction<any[]>>;
}

export function useFirestoreListeners(p: UseFirestoreListenersParams) {
  const timelineFetchStartRef = useRef<number>(Date.now());
  const slowNetPromptedRef = useRef<boolean>(false);
  const loginUserRef = useRef<any>(p.loginUser);
  useEffect(() => {
    loginUserRef.current = p.loginUser;
  }, [p.loginUser]);
  const postLoadVerifyDoneKeyRef = useRef<string>('');
  const lastPostLoadVerifyAttemptRef = useRef<number>(0);
  const hubPreviewFetchedAtRef = useRef<number>(0);
  const dmSubErrorToastAtRef = useRef<number>(0);
  const myPrivateUserRef = useRef<Record<string, any> | null>(null);
  const privateMigrationDoneKeyRef = useRef<string>('');

  useEffect(() => {
    const conn = getNetworkConnection();
    const triggerIfRecovered = () => {
      if (p.initialLoadSettled && !postLoadVerifyDoneKeyRef.current) {
        const check = hasSufficientSpeedForVerification({
          lowDataMode: p.lowDataMode,
          measuredLatencyMs: p.measuredBootLatencyMs,
        });
        if (check.ok) {
          p.setSpeedVerifyTrigger((n) => n + 1);
        }
      }
    };
    const onConnChange = () => {
      try {
        const explicitPref = safeStorage.getItem('wase_low_data_mode');
        if (explicitPref !== 'false' && isSlowConnectionInfo(conn)) {
          p.setLowDataMode((prev) => {
            if (!prev) {
              p.showToast('📡 回線が低速なため「軽量・通信節約モード」を自動ONにしました');
            }
            return true;
          });
        } else {
          triggerIfRecovered();
        }
      } catch {}
    };
    const onOnline = () => {
      triggerIfRecovered();
    };
    if (conn && typeof conn.addEventListener === 'function') {
      conn.addEventListener('change', onConnChange);
    }
    window.addEventListener('online', onOnline);
    return () => {
      try {
        conn?.removeEventListener?.('change', onConnChange);
      } catch {}
      window.removeEventListener('online', onOnline);
    };
  }, [p.initialLoadSettled, p.lowDataMode, p.measuredBootLatencyMs]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser) {
      p.setInitialLoadSettled(false);
      postLoadVerifyDoneKeyRef.current = '';
      return;
    }
    const timer = setTimeout(() => {
      p.setInitialLoadSettled(true);
    }, 2800);
    return () => clearTimeout(timer);
  }, [p.isDbReady, p.currentUser?.uid]);

  useEffect(() => {
    if (!p.initialLoadSettled || !p.isDbReady || !p.currentUser?.uid) return;
    const verifyKey = `${p.currentUser.uid}:${p.loginUser?.id || 'guest'}`;
    if (postLoadVerifyDoneKeyRef.current === verifyKey) return;

    const speedCheck = hasSufficientSpeedForVerification({
      lowDataMode: p.lowDataMode,
      measuredLatencyMs: p.measuredBootLatencyMs,
    });
    if (!speedCheck.ok) return;

    const now = Date.now();
    if (now - lastPostLoadVerifyAttemptRef.current < 15000) return;

    let cancelled = false;
    const cancelIdle = scheduleIdleTask(() => {
      if (cancelled) return;
      lastPostLoadVerifyAttemptRef.current = Date.now();

      (async () => {
        try {
          const ping = await testConnection();
          if (cancelled) return;
          if (typeof ping.latencyMs === 'number') {
            p.setMeasuredBootLatencyMs(ping.latencyMs);
          }
          if (!ping.ok || ping.offline || (typeof ping.latencyMs === 'number' && ping.latencyMs >= 2600)) {
            return;
          }

          const activeLogin = loginUserRef.current;
          if (activeLogin?.id) {
            const [userServerSnap, privServerSnap, banServerSnap] = await Promise.all([
              fb.getDocFromServer(getDocRef('users', activeLogin.id)).catch(() => null),
              fb.getDocFromServer(getDocRef('users_private', activeLogin.id)).catch(() => null),
              fb.getDocFromServer(getDocRef('bans', activeLogin.id)).catch(() => null),
            ]);
            if (cancelled) return;

            if (banServerSnap && banServerSnap.exists?.() && banServerSnap.data()?.banned) {
              p.setBanList((prev) => (prev.includes(activeLogin.id) ? prev : [...prev, activeLogin.id]));
              p.setLoginUser(null);
              safeStorage.removeItem('wase_login_user');
              p.setRoom('timeline');
              p.showToast('このアカウントは現在制限されています');
              postLoadVerifyDoneKeyRef.current = verifyKey;
              return;
            }

            if (privServerSnap && privServerSnap.exists?.()) {
              myPrivateUserRef.current = { ...privServerSnap.data(), id: activeLogin.id };
            }

            if (userServerSnap && userServerSnap.exists?.()) {
              const mergedServer = {
                id: userServerSnap.id,
                ...userServerSnap.data(),
                ...(myPrivateUserRef.current || {}),
              };
              const freshUser = stripSensitiveUserFields(mergedServer);
              p.setDbUsers((prev: any) => ({ ...(prev || {}), [freshUser.id]: freshUser }));
              p.setLoginUser((prev: any) => {
                if (!prev || prev.id !== freshUser.id) return prev;
                if (freshUser.pinnedTweet !== undefined) p.setPinnedTweetId(freshUser.pinnedTweet || null);
                return freshUser;
              });
            }

            const kp = p.myE2eeKeyPairRef.current;
            if (p.hasActiveFirebaseOwnership && kp?.pubB64) {
              const vaultServerSnap: any = await fb
                .getDocFromServer(getDocRef('e2ee_key_vaults', activeLogin.id))
                .catch(() => null);
              if (cancelled) return;
              if (vaultServerSnap && vaultServerSnap.exists?.()) {
                const vaultData = vaultServerSnap.data() as E2eeKeyVaultRecord;
                if (vaultData?.ciphertextB64) {
                  p.setE2eeCloudVault(vaultData);
                  const lastReverifyAt = Number(safeStorage.getItem(`wase_vault_reverified_at_${activeLogin.id}`) || 0);
                  if (Date.now() - lastReverifyAt > 15 * 60 * 1000) {
                    const legacyPass = await deriveLegacyAutoVaultPassphrase(activeLogin.id);
                    const legacyDec = await decryptKeyVaultFromCloud({
                      userId: activeLogin.id,
                      vault: vaultData,
                      passphrase: legacyPass,
                    });
                    if (cancelled) return;
                    safeStorage.setItem(`wase_vault_reverified_at_${activeLogin.id}`, String(Date.now()));
                    if (legacyDec.ok && legacyDec.keyPair) {
                      p.myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(activeLogin.id);
                      p.setE2eeKeyHistoryVersion((v) => v + 1);
                      if (vaultData.pubB64 && vaultData.pubB64 !== kp.pubB64) {
                        clearE2eeRuntimeCaches();
                        p.setMyE2eeKeyPair(legacyDec.keyPair);
                        if (legacyDec.roomKeys) p.setPrivateRoomE2eeKeys(legacyDec.roomKeys);
                        p.setDecryptedMessages({});
                        p.e2eePubSyncedRef.current = '';
                      } else if (legacyDec.roomKeys) {
                        clearE2eeRuntimeCaches();
                        p.setPrivateRoomE2eeKeys(legacyDec.roomKeys);
                      }
                      p.setE2eeAutoSyncStatus('legacy_auto_detected');
                    } else if (vaultData.pubB64 === kp.pubB64) {
                      p.setE2eeAutoSyncStatus('zero_knowledge_synced');
                    } else {
                      p.setE2eeAutoSyncStatus('needs_passphrase');
                    }
                  } else if (vaultData.pubB64 === kp.pubB64) {
                    p.setE2eeAutoSyncStatus((prev: any) =>
                      prev === 'legacy_auto_detected' ? prev : 'zero_knowledge_synced'
                    );
                  } else {
                    p.setE2eeAutoSyncStatus('needs_passphrase');
                  }
                  p.setE2eeCloudVaultChecked(true);
                }
              } else if (vaultServerSnap && vaultServerSnap.exists && !vaultServerSnap.exists()) {
                p.setE2eeCloudVault(null);
                p.setE2eeAutoSyncStatus('local_only');
                p.setE2eeCloudVaultChecked(true);
              }
            }
          }

          if (!p.hybridKemReady) {
            getOrCreateHybridKemKeypair()
              .then(() => {
                if (!cancelled) p.setHybridKemReady(true);
              })
              .catch(() => {});
          }

          postLoadVerifyDoneKeyRef.current = verifyKey;
        } catch {}
      })();
    }, 1400);

    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [
    p.initialLoadSettled,
    p.isDbReady,
    p.currentUser?.uid,
    p.loginUser?.id,
    p.hasActiveFirebaseOwnership,
    p.lowDataMode,
    p.measuredBootLatencyMs,
    p.speedVerifyTrigger,
    p.hybridKemReady,
  ]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser) {
      p.setBootTier2Ready(false);
      return;
    }
    if (p.initialLoadSettled) {
      p.setBootTier2Ready(true);
      return;
    }
    const timer = setTimeout(() => p.setBootTier2Ready(true), 1150);
    return () => clearTimeout(timer);
  }, [p.isDbReady, p.currentUser, p.initialLoadSettled]);

  useEffect(() => {
    if (!p.isDbReady || !p.setMaintenanceConfig) return;
    const unsub = fb.onSnap(
      getDocRef('policy', 'maintenance'),
      (docSnap: any) => {
        if (docSnap && docSnap.exists?.()) {
          const d = docSnap.data() || {};
          p.setMaintenanceConfig?.({
            enabled: d.enabled === true,
            message: typeof d.message === 'string' ? d.message : '',
            updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : undefined,
            updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
          });
        } else {
          p.setMaintenanceConfig?.({ enabled: false, message: '' });
        }
      },
      () => {}
    );
    return () => unsub();
  }, [p.isDbReady]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser) return;
    const oS = (c: string, cb: (arr: any[], dict?: any) => void) =>
      fb.onSnap(
        getColRef(c),
        (snap: any) => {
          const list: any[] = [];
          const dict: any = {};
          let localDeleted: string[] = [];
          try {
            const s = safeStorage.getItem('wase_deleted_docs');
            if (s) {
              const parsed = JSON.parse(s);
              if (Array.isArray(parsed)) localDeleted = parsed;
            }
          } catch {}
          snap.forEach((doc: any) => {
            if (localDeleted.includes(doc.id)) return;
            let d: any = { id: doc.id, ...doc.data() };
            if (c === 'users') d = stripSensitiveUserFields(d);
            list.push(d);
            dict[doc.id] = d;
          });
          cb(list, dict);
        },
        (err: any) => {
          console.warn('oS Warning/Fallback:', c, err);
        }
      );

    let cancelUsersPersist: (() => void) | null = null;
    let u4: () => void = () => {};
    let u4Timer: any = null;
    const startUsersSub = () => {
      u4 = oS('users', (_list, dict) => {
        const safeDict: any = {};
        Object.keys(dict).forEach((k) => {
          safeDict[k] = sanitizePublicUserRecord(dict[k]);
        });
        const mergedDict: any = { ...safeDict };
        const activeId = loginUserRef.current?.id;
        if (activeId && dict[activeId]) {
          mergedDict[activeId] = stripSensitiveUserFields({
            ...dict[activeId],
            ...(myPrivateUserRef.current || {}),
            id: activeId,
          });
        }
        p.setDbUsers(mergedDict);
        if (typeof window !== 'undefined') {
          (window as any).wase_db_users = safeDict;
        }
        if (cancelUsersPersist) cancelUsersPersist();
        cancelUsersPersist = scheduleIdleTask(() => {
          persistUsersLight(safeDict, safeStorage);
        }, 600);
        p.setLoginUser((prev: any) => {
          if (prev && mergedDict[prev.id]) {
            const fresh = stripSensitiveUserFields({ ...mergedDict[prev.id] });
            p.setPinnedTweetId(fresh.pinnedTweet || null);
            return fresh;
          }
          return prev;
        });
      });
    };
    const hasCachedUsers = Object.keys(p.dbUsersRef.current || {}).length > 0;
    if (hasCachedUsers) {
      u4Timer = setTimeout(startUsersSub, 180);
    } else {
      startUsersSub();
    }

    let u7: () => void = () => {};
    const isAdminUser = Boolean(p.isAdmin);
    if (isAdminUser) {
      u7 = oS('bans', (list) => {
        const bans: any[] = [];
        const timeouts: Record<string, TimeoutRecord> = {};
        const now = Date.now();
        list.forEach((d) => {
          if (d.banned) bans.push(d.id);
          const to = parseTimeoutFromBanDoc(d.id, d);
          if (to && isUserTimedOut(to, now)) {
            timeouts[d.id] = to;
          }
        });
        p.setBanList(bans);
        p.setActiveTimeouts?.(timeouts);
        safeStorage.setItem('wase_ban_list', JSON.stringify(bans));
      });
    } else if (p.loginUser?.id) {
      try {
        u7 = fb.onSnap(
          getDocRef('bans', p.loginUser.id),
          (docSnap: any) => {
            if (docSnap && docSnap.exists()) {
              const data = docSnap.data() || {};
              if (data.banned) {
                p.setBanList((prev) => (prev.includes(p.loginUser.id) ? prev : [...prev, p.loginUser.id]));
              }
              const to = parseTimeoutFromBanDoc(p.loginUser.id, data);
              p.setActiveTimeouts?.((prev) => {
                const next = { ...prev };
                if (to && isUserTimedOut(to, Date.now())) {
                  next[p.loginUser.id] = to;
                } else {
                  delete next[p.loginUser.id];
                }
                return next;
              });
            } else {
              p.setActiveTimeouts?.((prev) => {
                if (!prev[p.loginUser.id]) return prev;
                const next = { ...prev };
                delete next[p.loginUser.id];
                return next;
              });
            }
          },
          (err: any) => {
            console.warn('User ban doc listener fallback:', err);
          }
        );
      } catch (err) {
        console.warn('Ban listener setup error:', err);
      }
    }

    const applyRoomsList = (list: any[]) => {
      const dict: any = { public: '公開チャット部屋' };
      const tDict: any = { public_24h: 'スレッド' };
      p.setAllRoomsList(list);
      list.forEach((d) => {
        if (d.isPrivate !== true) {
          if (d.isThread) tDict[d.id] = d.name || d.id;
          else dict[d.id] = d.name || d.id;
        }
      });
      p.setPublicRooms(dict);
      p.setThreadRooms(tDict);
      safeStorage.setItem('wase_public_rooms', JSON.stringify(dict));
    };

    let u8Unsubs: Array<() => void> = [];
    if (isAdminUser) {
      u8Unsubs = [oS('rooms', (list) => applyRoomsList(list))];
    } else {
      const roomsMap = new Map<string, any>();
      let pubPart: any[] = [];
      let memberPart: any[] = [];
      let creatorPart: any[] = [];
      const flushRooms = () => {
        roomsMap.clear();
        [...pubPart, ...memberPart, ...creatorPart].forEach((d) => {
          if (d?.id) roomsMap.set(d.id, d);
        });
        applyRoomsList(Array.from(roomsMap.values()));
      };
      const subRoomQuery = (q: any, assign: (arr: any[]) => void, label: string) =>
        fb.onSnap(
          q,
          (snap: any) => {
            let localDeleted: string[] = [];
            try {
              const s = safeStorage.getItem('wase_deleted_docs');
              if (s) {
                const parsed = JSON.parse(s);
                if (Array.isArray(parsed)) localDeleted = parsed;
              }
            } catch {}
            const items: any[] = [];
            snap.forEach((doc: any) => {
              if (!localDeleted.includes(doc.id)) items.push({ id: doc.id, ...doc.data() });
            });
            assign(items);
            flushRooms();
          },
          (err: any) => console.warn(`Rooms sub (${label}) warning:`, err)
        );
      u8Unsubs.push(
        subRoomQuery(fb.query(getColRef('rooms'), fb.where('isPrivate', '==', false)), (arr) => {
          pubPart = arr;
        }, 'public')
      );
      if (p.currentUser?.uid) {
        u8Unsubs.push(
          subRoomQuery(
            fb.query(getColRef('rooms'), fb.where('memberUids', 'array-contains', p.currentUser.uid)),
            (arr) => {
              memberPart = arr;
            },
            'member'
          )
        );
      }
      if (p.loginUser?.id) {
        u8Unsubs.push(
          subRoomQuery(
            fb.query(getColRef('rooms'), fb.where('creator', '==', p.loginUser.id)),
            (arr) => {
              creatorPart = arr;
            },
            'creator'
          )
        );
      }
    }

    return () => {
      if (u4Timer) clearTimeout(u4Timer);
      if (cancelUsersPersist) cancelUsersPersist();
      [u4, u7, ...u8Unsubs].forEach((f) => f());
    };
  }, [p.isDbReady, p.currentUser, p.loginUser?.id, p.loginUser?.role, p.isAdmin]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.bootTier2Ready) return;

    const oQ = (q: any, cb: (arr: any[]) => void, qName: string) =>
      fb.onSnap(
        q,
        (snap: any) => {
          const list: any[] = [];
          let localDeleted: string[] = [];
          try {
            const s = safeStorage.getItem('wase_deleted_docs');
            if (s) {
              const parsed = JSON.parse(s);
              if (Array.isArray(parsed)) localDeleted = parsed;
            }
          } catch {}
          snap.forEach((doc: any) => {
            if (localDeleted.includes(doc.id)) return;
            list.push({ id: doc.id, ...doc.data() });
          });
          cb(list);
        },
        (err: any) => {
          console.warn('oQ Warning/Fallback:', qName, err);
        }
      );

    const sQ = fb.query(getColRef('stories'), fb.orderBy('time', 'desc'), fb.limit(p.lowDataMode ? 5 : 12));
    const nQ = fb.query(getColRef('news'), fb.orderBy('time', 'desc'), fb.limit(p.lowDataMode ? 5 : 15));

    let storiesCancelled = false;
    let storiesSeq = 0;

    const u1_s = oQ(
      sQ,
      (list) => {
        const mySeq = ++storiesSeq;
        (async () => {
          try {
            const k = await deriveSharedScopeAesKey('stories');
            const decList = k
              ? await Promise.all(list.map((item) => decryptRecordFields(k, item, ['t'], ['img'], 'stories')))
              : list;
            if (storiesCancelled || mySeq !== storiesSeq) return;
            p.setStories(decList);
            persistListLight('wase_stories', decList, 15, safeStorage);
          } catch (err) {
            console.warn('Stories decrypt warning:', err);
            if (!storiesCancelled && mySeq === storiesSeq) {
              p.setStories(list);
            }
          }
        })();
      },
      'stories'
    );

    const u6 = oQ(
      nQ,
      (list) => {
        list.sort((a, b) => (b.time || 0) - (a.time || 0));
        p.setNewsList(list);
        safeStorage.setItem('wase_news_list', JSON.stringify(list));
      },
      'news'
    );

    try {
      const lastPolicyFetch = Number(safeStorage.getItem('wase_policy_fetched_at') || 0);
      const hasCachedPolicy = Boolean(safeStorage.getItem('wase_policy_terms'));
      const policyTtl = p.lowDataMode ? 6 * 60 * 60 * 1000 : 30 * 60 * 1000;
      if (!hasCachedPolicy || Date.now() - lastPolicyFetch > policyTtl) {
        fb.getDoc(getDocRef('policy', 'terms_and_privacy'))
          .then(async (docSnap: any) => {
            if (storiesCancelled) return;
            if (docSnap && docSnap.exists()) {
              const d = docSnap.data() || {};
              let termsVal = d.terms || '';
              let privacyVal = d.privacy || '';
              if (!termsVal || !privacyVal) {
                const defs = await import('../lib/constants/policyDefaults');
                if (!termsVal) termsVal = defs.DEFAULT_TERMS;
                if (!privacyVal) privacyVal = defs.DEFAULT_PRIVACY;
              }
              if (storiesCancelled) return;
              p.setPolicyTerms(termsVal);
              p.setPolicyPrivacy(privacyVal);
              safeStorage.setItem('wase_policy_terms', termsVal);
              safeStorage.setItem('wase_policy_privacy', privacyVal);
              safeStorage.setItem('wase_policy_fetched_at', String(Date.now()));
            }
          })
          .catch(() => {});
      }
    } catch {}

    let uQaConfig: () => void = () => {};
    if (p.setQaWorkspaceConfig) {
      uQaConfig = fb.onSnap(
        getDocRef('policy', QA_WORKSPACE_DOC_ID),
        (docSnap: any) => {
          if (storiesCancelled) return;
          if (docSnap && docSnap.exists?.()) {
            const rawData = docSnap.data() || {};
            const { gasSharedSecret: _ignoredSecret, ...data } = rawData;
            if (data.formResponderUrl || data.spreadsheetUrl || data.gasWebAppUrl || data.formTitle) {
              p.setQaWorkspaceConfig?.(data as QaWorkspaceConfig);
              return;
            }
          }
          p.setQaWorkspaceConfig?.(null);
        },
        () => {}
      );
    }

    return () => {
      storiesCancelled = true;
      [u1_s, u6, uQaConfig].forEach((f) => f());
    };
  }, [p.isDbReady, p.currentUser, p.bootTier2Ready, p.lowDataMode]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.bootTier2Ready) return;

    let publicReplies: any[] = [];
    let ownReplies: any[] = [];
    let parentAuthorReplies: any[] = [];

    const readDeletedIds = (): string[] => {
      try {
        const s = safeStorage.getItem('wase_deleted_docs');
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
      return [];
    };

    let repliesCancelled = false;
    let repliesSeq = 0;

    const mergeAndApplyReplies = async () => {
      const mySeq = ++repliesSeq;
      const mergedMap = new Map<string, any>();
      [...publicReplies, ...ownReplies, ...parentAuthorReplies].forEach((item) => {
        if (item?.id) mergedMap.set(item.id, item);
      });
      const mergedList = Array.from(mergedMap.values()).sort((a, b) => (b.time || 0) - (a.time || 0));
      try {
        const k = await deriveSharedScopeAesKey('replies');
        const decList = k
          ? await Promise.all(mergedList.map((item) => decryptRecordFields(k, item, ['t'], [], 'replies')))
          : mergedList;
        if (repliesCancelled || mySeq !== repliesSeq) return;
        p.setAllReplies(decList);
        persistListLight('wase_all_replies', decList, 35, safeStorage);
      } catch (err) {
        console.warn('Replies decrypt warning:', err);
        if (!repliesCancelled && mySeq === repliesSeq) {
          p.setAllReplies(mergedList);
        }
      }
    };

    const subRepliesQuery = (q: any, fallbackQ: any, assign: (items: any[]) => void, label: string) => {
      let active = true;
      let unsubFallback: (() => void) | undefined;
      const onData = (snap: any) => {
        const localDeleted = readDeletedIds();
        const list: any[] = [];
        snap.forEach((doc: any) => {
          if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
        });
        assign(list);
        void mergeAndApplyReplies();
      };
      const unsubPrimary = fb.onSnap(q, onData, (err: any) => {
        console.warn('Replies sub warning:', label, err);
        if (!active || unsubFallback || !fallbackQ) return;
        try {
          unsubFallback = fb.onSnap(fallbackQ, onData, (fbErr: any) => {
            console.warn('Replies fallback warning:', label, fbErr);
          });
        } catch {}
      });
      return () => {
        active = false;
        unsubPrimary();
        unsubFallback?.();
      };
    };

    const rPublicLimit = p.lowDataMode ? 12 : 30;
    const rPublicQ = fb.query(
      getColRef('replies'),
      fb.where('tweetVisibility', '==', 'public'),
      fb.orderBy(fb.documentId()),
      fb.limitToLast(rPublicLimit)
    );
    const rPublicFallbackQ = fb.query(
      getColRef('replies'),
      fb.where('tweetVisibility', '==', 'public'),
      fb.limit(rPublicLimit * 3)
    );
    const unsubs: Array<() => void> = [
      subRepliesQuery(rPublicQ, rPublicFallbackQ, (items) => {
        publicReplies = items;
      }, 'public'),
    ];

    if (p.loginUser?.id && p.hasActiveFirebaseOwnership) {
      const ownReplyLimit = p.lowDataMode ? 8 : 20;
      unsubs.push(
        subRepliesQuery(
          fb.query(
            getColRef('replies'),
            fb.where('u', '==', p.loginUser.id),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(ownReplyLimit)
          ),
          fb.query(
            getColRef('replies'),
            fb.where('u', '==', p.loginUser.id),
            fb.limit(ownReplyLimit * 3)
          ),
          (items) => {
            ownReplies = items;
          },
          'own'
        )
      );
      unsubs.push(
        subRepliesQuery(
          fb.query(
            getColRef('replies'),
            fb.where('tweetAuthor', '==', p.loginUser.id),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(ownReplyLimit)
          ),
          fb.query(
            getColRef('replies'),
            fb.where('tweetAuthor', '==', p.loginUser.id),
            fb.limit(ownReplyLimit * 3)
          ),
          (items) => {
            parentAuthorReplies = items;
          },
          'parentAuthor'
        )
      );
    }

    return () => {
      repliesCancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [p.isDbReady, p.currentUser, p.bootTier2Ready, p.lowDataMode, p.loginUser?.id, p.hasActiveFirebaseOwnership]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser) return;
    timelineFetchStartRef.current = Date.now();
    const limitCount = (p.lowDataMode ? 10 : 20) + p.timelineLimitBoost;
    let publicItems: any[] = [];
    let mineItems: any[] = [];

    const readDeletedIds = (): string[] => {
      try {
        const s = safeStorage.getItem('wase_deleted_docs');
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
      return [];
    };

    let timelineCancelled = false;
    let timelineSeq = 0;

    const mergeAndApplyTimeline = async () => {
      const mySeq = ++timelineSeq;
      const mergedMap = new Map<string, any>();
      [...publicItems, ...mineItems].forEach((item) => {
        if (item?.id) mergedMap.set(item.id, item);
      });
      const mergedList = Array.from(mergedMap.values()).sort((a, b) => (b.time || 0) - (a.time || 0));
      try {
        const k = await deriveSharedScopeAesKey('timeline');
        const decList = k
          ? await Promise.all(mergedList.map((item) => decryptRecordFields(k, item, ['t'], ['img'], 'timeline')))
          : mergedList;
        if (timelineCancelled || mySeq !== timelineSeq) return;
        p.setTweets(decList);
        persistListLight('wase_tweets', decList, 30, safeStorage);
      } catch (err) {
        console.warn('Timeline decrypt warning:', err);
        if (!timelineCancelled && mySeq === timelineSeq) {
          p.setTweets(mergedList);
        }
      }
    };

    const handleBootMetrics = (snap: any) => {
      const elapsed = Date.now() - timelineFetchStartRef.current;
      if (!snap?.metadata?.fromCache) {
        p.setMeasuredBootLatencyMs((prev) => (prev === null ? elapsed : prev));
        p.setInitialLoadSettled(true);
      }
      if (!snap?.metadata?.fromCache && !slowNetPromptedRef.current && elapsed > 3200) {
        slowNetPromptedRef.current = true;
        try {
          if (safeStorage.getItem('wase_low_data_mode') === null) {
            p.setLowDataMode((prev) => {
              if (!prev) {
                p.showToast('📡 通信が低速なため「軽量・通信節約モード」を自動ONにしました');
              }
              return true;
            });
          }
        } catch {}
      }
    };

    let timelineActive = true;
    let unsubPublicFallback: (() => void) | undefined;
    const handlePublicSnap = (snap: any) => {
      handleBootMetrics(snap);
      const localDeleted = readDeletedIds();
      const list: any[] = [];
      snap.forEach((doc: any) => {
        if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
      });
      publicItems = list;
      void mergeAndApplyTimeline();
    };
    const tPublicQ = fb.query(
      getColRef('timeline'),
      fb.where('visibility', '==', 'public'),
      fb.orderBy(fb.documentId()),
      fb.limitToLast(limitCount)
    );
    const unsubPublic = fb.onSnap(
      tPublicQ,
      handlePublicSnap,
      (err: any) => {
        console.warn('Timeline public sub warning:', err);
        if (timelineActive && !unsubPublicFallback) {
          try {
            const fallbackPublicQ = fb.query(
              getColRef('timeline'),
              fb.where('visibility', '==', 'public'),
              fb.limit(Math.max(limitCount * 3, 60))
            );
            unsubPublicFallback = fb.onSnap(fallbackPublicQ, handlePublicSnap, (fbErr: any) => {
              console.warn('Timeline public fallback warning:', fbErr);
              p.setInitialLoadSettled(true);
            });
            return;
          } catch {}
        }
        p.setInitialLoadSettled(true);
      }
    );

    let unsubMine: () => void = () => {};
    let unsubMineFallback: (() => void) | undefined;
    if (p.loginUser?.id) {
      const mineLimit = p.lowDataMode ? 10 : 20;
      const handleMineSnap = (snap: any) => {
        const localDeleted = readDeletedIds();
        const list: any[] = [];
        snap.forEach((doc: any) => {
          if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
        });
        mineItems = list;
        void mergeAndApplyTimeline();
      };
      const tMineQ = fb.query(
        getColRef('timeline'),
        fb.where('u', '==', p.loginUser.id),
        fb.orderBy(fb.documentId()),
        fb.limitToLast(mineLimit)
      );
      unsubMine = fb.onSnap(
        tMineQ,
        handleMineSnap,
        (err: any) => {
          console.warn('Timeline own sub warning:', err);
          if (!timelineActive || unsubMineFallback) return;
          try {
            const fallbackMineQ = fb.query(
              getColRef('timeline'),
              fb.where('u', '==', p.loginUser.id),
              fb.limit(mineLimit * 3)
            );
            unsubMineFallback = fb.onSnap(fallbackMineQ, handleMineSnap, (fbErr: any) => {
              console.warn('Timeline own fallback warning:', fbErr);
            });
          } catch {}
        }
      );
    }

    return () => {
      timelineActive = false;
      timelineCancelled = true;
      unsubPublic();
      unsubPublicFallback?.();
      unsubMine();
      unsubMineFallback?.();
    };
  }, [p.isDbReady, p.currentUser, p.loginUser?.id, p.lowDataMode, p.timelineLimitBoost]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || p.room !== 'blog_view') return;
    let blogsCancelled = false;
    let blogsSeq = 0;
    const bQ = fb.query(getColRef('blogs'), fb.orderBy('time', 'desc'), fb.limit(p.lowDataMode ? 6 : 12));
    const unsubBlogs = fb.onSnap(
      bQ,
      (snap: any) => {
        const list: any[] = [];
        let localDeleted: string[] = [];
        try {
          const s = safeStorage.getItem('wase_deleted_docs');
          if (s) {
            const parsed = JSON.parse(s);
            if (Array.isArray(parsed)) localDeleted = parsed;
          }
        } catch {}
        snap.forEach((doc: any) => {
          if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
        });
        const mySeq = ++blogsSeq;
        (async () => {
          try {
            const k = await deriveSharedScopeAesKey('blogs');
            const decList = k
              ? await Promise.all(list.map((item) => decryptRecordFields(k, item, ['title', 'content'], [], 'blogs')))
              : list;
            if (blogsCancelled || mySeq !== blogsSeq) return;
            p.setBlogs(decList);
            persistListLight('wase_blogs', decList, 15, safeStorage);
          } catch (err) {
            console.warn('Blogs decrypt warning:', err);
            if (!blogsCancelled && mySeq === blogsSeq) {
              p.setBlogs(list);
            }
          }
        })();
      },
      (err: any) => {
        console.warn('Blogs sub warning:', err);
      }
    );
    return () => {
      blogsCancelled = true;
      unsubBlogs();
    };
  }, [p.isDbReady, p.currentUser, p.room, p.lowDataMode]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser) return;
    const needsShopCatalog =
      p.room === 'shop' ||
      p.room === 'sticker_maker' ||
      p.room === 'settings_page' ||
      p.isStickerMenuOpen ||
      p.isTweetStickerMenuOpen ||
      p.isSettingsOpen ||
      Boolean(p.stickerReactTarget) ||
      Boolean(p.creatorShowcaseId);
    const needsFrames =
      needsShopCatalog ||
      p.room === 'timeline' ||
      p.room === 'reels' ||
      p.room === 'blog_view' ||
      p.room === 'blog_write' ||
      p.isTweetFormOpen;
    if (!needsFrames) return;

    const unsubs: (() => void)[] = [];
    const uFrames = fb.onSnap(
      getColRef('shop_frames'),
      (snap: any) => {
        const list: ShopFrameItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as ShopFrameItem));
        p.setShopFrames(list);
        try {
          safeStorage.setItem('wase_shop_frames', JSON.stringify(list));
        } catch {}
      },
      () => {}
    );
    unsubs.push(uFrames);

    if (needsShopCatalog) {
      const uStickers = fb.onSnap(
        getColRef('shop_stickers'),
        (snap: any) => {
          const list: any[] = [];
          snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
          p.setShopStickerPacks(list);
          try {
            persistListLight('wase_shop_stickers', list, 40, safeStorage);
          } catch {}
        },
        () => {}
      );

      const uThemes = fb.onSnap(
        getColRef('shop_themes'),
        (snap: any) => {
          const list: any[] = [];
          snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
          p.setShopThemes(list);
          try {
            safeStorage.setItem('wase_shop_themes', JSON.stringify(list));
          } catch {}
        },
        () => {}
      );
      unsubs.push(uStickers, uThemes);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [
    p.isDbReady,
    p.currentUser,
    p.room,
    p.isStickerMenuOpen,
    p.isTweetStickerMenuOpen,
    p.isSettingsOpen,
    p.isTweetFormOpen,
    p.stickerReactTarget,
    p.creatorShowcaseId,
  ]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.loginUser?.id || !p.bootTier2Ready) {
      p.setPublicCheers([]);
      p.setSpotlightBoosts([]);
      return;
    }
    const uCheers = fb.onSnap(
      fb.query(getColRef('public_cheers'), fb.where('targetType', 'in', ['tweet', 'blog']), fb.limit(50)),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        p.setPublicCheers(list);
      },
      () => {}
    );
    const uSpots = fb.onSnap(
      fb.query(getColRef('spotlight_boosts'), fb.where('targetType', 'in', ['tweet', 'blog']), fb.limit(20)),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        p.setSpotlightBoosts(list);
      },
      () => {}
    );
    return () => {
      uCheers();
      uSpots();
    };
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.bootTier2Ready]);

  useEffect(() => {
    if (!(p.activePolicyDoc || p.room === 'admin_settings') || (p.policyTerms && p.policyPrivacy)) return;
    import('../lib/constants/policyDefaults')
      .then((defs) => {
        p.setPolicyTerms((prev) => prev || defs.DEFAULT_TERMS);
        p.setPolicyPrivacy((prev) => prev || defs.DEFAULT_PRIVACY);
      })
      .catch(() => {});
  }, [p.activePolicyDoc, p.room, p.policyTerms, p.policyPrivacy]);

  useEffect(() => {
    if (!(p.isStickerMenuOpen || p.isTweetStickerMenuOpen || p.stickerReactTarget) || p.shopStickerPacks.length > 0)
      return;
    import('../lib/constants/appDefaults')
      .then((defs) => {
        p.setShopStickerPacks((prev) => (prev.length > 0 ? prev : defs.DEFAULT_STICKERS));
      })
      .catch(() => {});
  }, [p.isStickerMenuOpen, p.isTweetStickerMenuOpen, p.stickerReactTarget, p.shopStickerPacks.length]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser) return;
    if (p.room !== 'public' && (p.lowDataMode || p.room !== 'messages')) return;
    const isFullPublicSync = p.room === 'public';
    const countLimit = isFullPublicSync ? (p.lowDataMode ? 25 : 50) : 3;
    let active = true;
    let unsubFallback1: (() => void) | undefined;
    let unsubFallback2: (() => void) | undefined;

    const applyPublicSnap = (snap: any, replaceRoomSlice: boolean) => {
      const list: any[] = [];
      let localDeleted: string[] = [];
      try {
        const s = safeStorage.getItem('wase_deleted_docs');
        if (s) {
          const parsed = JSON.parse(s);
          if (Array.isArray(parsed)) localDeleted = parsed;
        }
      } catch {}
      snap.forEach((doc: any) => {
        if (!localDeleted.includes(doc.id)) list.push({ id: doc.id, ...doc.data() });
      });
      const isEmptyCache = Boolean(snap.metadata?.fromCache && list.length === 0);
      const shouldReplace = replaceRoomSlice && !isEmptyCache;
      p.setAllMessages((prev) => {
        const merged = shouldReplace
          ? [...list, ...prev.filter((m) => m.roomId !== 'public')]
          : [...prev, ...list];
        const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
        persistMessagesLight(unique, safeStorage);
        return unique;
      });
    };

    const mQ = fb.query(
      getColRef('messages'),
      fb.where('roomId', '==', 'public'),
      fb.orderBy('time', 'desc'),
      fb.limit(countLimit)
    );
    const uPublic = fb.onSnap(
      mQ,
      (snap: any) => applyPublicSnap(snap, isFullPublicSync),
      (err: any) => {
        console.warn('Public messages time sub warning, trying documentId fallback:', err);
        if (!active || unsubFallback1) return;
        try {
          const fallbackQ1 = fb.query(
            getColRef('messages'),
            fb.where('roomId', '==', 'public'),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(countLimit)
          );
          unsubFallback1 = fb.onSnap(
            fallbackQ1,
            (snap: any) => applyPublicSnap(snap, isFullPublicSync),
            (fbErr1: any) => {
              console.warn('Public messages documentId fallback warning, trying unordered fallback:', fbErr1);
              if (!active || unsubFallback2) return;
              try {
                const fallbackQ2 = fb.query(
                  getColRef('messages'),
                  fb.where('roomId', '==', 'public'),
                  fb.limit(500)
                );
                unsubFallback2 = fb.onSnap(
                  fallbackQ2,
                  (snap: any) => applyPublicSnap(snap, false),
                  (fbErr2: any) => {
                    console.warn('Public messages fallback sub error:', fbErr2);
                  }
                );
              } catch {}
            }
          );
        } catch {}
      }
    );
    return () => {
      active = false;
      uPublic();
      unsubFallback1?.();
      unsubFallback2?.();
    };
  }, [p.isDbReady, p.currentUser, p.room, p.lowDataMode]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.loginUser) {
      p.setAllFriends([]);
      return;
    }
    if (!p.bootTier2Ready) return;

    let list1: any[] = [];
    let list2: any[] = [];
    const updateFriends = () => {
      const merged = [...list1, ...list2];
      const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
      p.setAllFriends(unique);
      safeStorage.setItem('wase_all_friends', JSON.stringify(unique));
    };

    const unsub1 = fb.onSnap(
      fb.query(getColRef('friends'), fb.where('user', '==', p.loginUser.id)),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        list1 = list;
        updateFriends();
      },
      (err: any) => {
        console.warn('Friends Q1 Error:', err);
      }
    );

    const unsub2 = fb.onSnap(
      fb.query(getColRef('friends'), fb.where('friend', '==', p.loginUser.id)),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        list2 = list;
        updateFriends();
      },
      (err: any) => {
        console.warn('Friends Q2 Error:', err);
      }
    );

    return () => {
      unsub1();
      unsub2();
    };
  }, [p.isDbReady, p.currentUser, p.loginUser?.id, p.bootTier2Ready]);

  useEffect(() => {
    const uid = fb.auth.currentUser?.uid || p.currentUser?.uid;
    if (!p.isDbReady || !p.currentUser || !p.loginUser?.id || !uid) {
      p.setPolls([]);
      p.setCoinGifts([]);
      return;
    }
    if (!p.bootTier2Ready) return;

    let myPolls: PollItem[] = [];
    let participantPolls: PollItem[] = [];

    const mergePolls = () => {
      const map = new Map<string, PollItem>();
      [...myPolls, ...participantPolls].forEach((pl) => {
        if (pl && pl.id) map.set(pl.id, pl);
      });
      const merged = Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      p.setPolls((prev) => {
        const mergedMap = new Map(merged.map((pl) => [pl.id, pl]));
        prev.forEach((oldP) => {
          if (oldP.id && !mergedMap.has(oldP.id) && p.fetchedEmbedIdsRef.current.has(oldP.id)) {
            mergedMap.set(oldP.id, oldP);
          }
        });
        return Array.from(mergedMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });
    };

    const unsubMyPolls = fb.onSnap(
      fb.query(getColRef('polls'), fb.where('creatorUid', '==', uid), fb.limit(40)),
      (snap: any) => {
        const list: PollItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as PollItem));
        myPolls = list;
        mergePolls();
      },
      (err: any) => console.warn('Polls creator sub warning:', err)
    );

    const unsubParticipantPolls = fb.onSnap(
      fb.query(getColRef('polls'), fb.where('participantUids', 'array-contains', uid), fb.limit(40)),
      (snap: any) => {
        const list: PollItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as PollItem));
        participantPolls = list;
        mergePolls();
      },
      (err: any) => console.warn('Polls participant sub warning:', err)
    );

    let sentGifts: CoinGiftItem[] = [];
    let receivedGifts: CoinGiftItem[] = [];

    const mergeGifts = () => {
      const map = new Map<string, CoinGiftItem>();
      [...sentGifts, ...receivedGifts].forEach((g) => {
        if (g && g.id) map.set(g.id, g);
      });
      p.setCoinGifts((prev) => {
        const mergedMap = new Map(map);
        prev.forEach((oldG) => {
          if (oldG.id && !mergedMap.has(oldG.id) && p.fetchedEmbedIdsRef.current.has(oldG.id)) {
            mergedMap.set(oldG.id, oldG);
          }
        });
        return Array.from(mergedMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      });
    };

    const unsubSentGifts = fb.onSnap(
      fb.query(getColRef('coin_gifts'), fb.where('fromUid', '==', uid), fb.limit(50)),
      (snap: any) => {
        const list: CoinGiftItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as CoinGiftItem));
        sentGifts = list;
        mergeGifts();
      },
      (err: any) => console.warn('Sent coin gifts sub warning:', err)
    );

    const unsubRecvGifts = fb.onSnap(
      fb.query(getColRef('coin_gifts'), fb.where('recipientUids', 'array-contains', uid), fb.limit(50)),
      (snap: any) => {
        const list: CoinGiftItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as CoinGiftItem));
        receivedGifts = list;
        mergeGifts();
      },
      (err: any) => console.warn('Received coin gifts sub warning:', err)
    );

    return () => {
      unsubMyPolls();
      unsubParticipantPolls();
      unsubSentGifts();
      unsubRecvGifts();
    };
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.bootTier2Ready]);

  useEffect(() => {
    const uid = fb.auth.currentUser?.uid || p.currentUser?.uid;
    if (!p.isDbReady || !p.currentUser || !p.loginUser?.id || !uid) {
      p.rawBookmarksRef.current = [];
      p.setBookmarks([]);
      p.setBookmarkLists([]);
      return;
    }

    const bmCacheKey = `wase_bookmarks_${p.loginUser.id}`;
    const listCacheKey = `wase_bookmark_lists_${p.loginUser.id}`;
    try {
      const cachedBm = safeStorage.getItem(bmCacheKey);
      if (cachedBm) {
        const parsed = JSON.parse(cachedBm);
        if (Array.isArray(parsed)) p.setBookmarks(parsed);
      }
      const cachedLists = safeStorage.getItem(listCacheKey);
      if (cachedLists) {
        const parsedLists = JSON.parse(cachedLists);
        if (Array.isArray(parsedLists)) p.setBookmarkLists(parsedLists);
      }
    } catch {}

    if (!p.bootTier2Ready) return;

    const unsubBookmarks = fb.onSnap(
      fb.query(getColRef('bookmarks'), fb.where('ownerUid', '==', uid), fb.limit(MAX_BOOKMARKS)),
      (snap: any) => {
        const list: BookmarkItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as BookmarkItem));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        p.rawBookmarksRef.current = list;
        p.setRawBookmarksVersion((v) => v + 1);
      },
      (err: any) => console.warn('Bookmarks sub warning:', err)
    );

    const unsubLists = fb.onSnap(
      fb.query(getColRef('bookmark_lists'), fb.where('ownerUid', '==', uid), fb.limit(MAX_BOOKMARK_LISTS)),
      (snap: any) => {
        const list: BookmarkListItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as BookmarkListItem));
        list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
        p.setBookmarkLists(list);
        safeStorage.setItem(listCacheKey, JSON.stringify(list));
      },
      (err: any) => console.warn('Bookmark lists sub warning:', err)
    );

    return () => {
      unsubBookmarks();
      unsubLists();
    };
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.bootTier2Ready]);

  useEffect(() => {
    if (!p.loginUser?.id || p.rawBookmarksRef.current.length === 0) return;
    let cancelled = false;
    const rawList = p.rawBookmarksRef.current;
    const bmCacheKey = `wase_bookmarks_${p.loginUser.id}`;
    (async () => {
      const candidatePairs: StoredE2eeKeyPair[] = [];
      const seen = new Set<string>();
      const pushPair = (kp?: StoredE2eeKeyPair | null) => {
        if (kp?.pubB64 && kp?.privJwk && !seen.has(kp.pubB64)) {
          seen.add(kp.pubB64);
          candidatePairs.push(kp);
        }
      };
      pushPair(p.myE2eeKeyPair);
      p.myE2eeKeyPairHistoryRef.current.forEach(pushPair);
      if (candidatePairs.length === 0) {
        const kp = await getOrCreateUserE2eeKeyPair(p.loginUser.id);
        pushPair(kp);
      }
      const personalKeys = (await Promise.all(candidatePairs.map((kp) => derivePersonalAesKey(kp)))).filter(
        (k): k is CryptoKey => Boolean(k)
      );
      if (cancelled) return;
      let decList = rawList;
      for (const pk of personalKeys) {
        decList = await Promise.all(
          decList.map((b) => decryptRecordFields(pk, b, ['previewText', 'note'], ['previewImg'], `bm:${p.loginUser.id}`))
        );
      }
      if (!cancelled) {
        p.setBookmarks(decList);
        safeStorage.setItem(bmCacheKey, JSON.stringify(decList));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [p.loginUser?.id, p.rawBookmarksVersion, p.myE2eeKeyPair?.pubB64, p.e2eeKeyHistoryVersion]);

  useEffect(() => {
    const uid = fb.auth.currentUser?.uid || p.currentUser?.uid;
    if (!p.isDbReady || !p.currentUser || !p.loginUser?.id || !uid) {
      p.setInboxNotifications([]);
      p.prevInboxIdsRef.current = null;
      return;
    }

    const cacheKey = `wase_inbox_notifications_${p.loginUser.id}`;
    try {
      const cached = safeStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) p.setInboxNotifications(parsed);
      }
    } catch {}

    if (!p.bootTier2Ready) return;

    const unsubInbox = fb.onSnap(
      fb.query(getColRef('inbox_notifications'), fb.where('recipientUid', '==', uid), fb.limit(MAX_INBOX_NOTIFICATIONS)),
      (snap: any) => {
        const list: InboxNotificationItem[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() } as InboxNotificationItem));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        if (p.prevInboxIdsRef.current !== null) {
          const newestUnread = list.find(
            (n) =>
              !n.isRead &&
              !p.prevInboxIdsRef.current!.has(n.id) &&
              (n.createdAt || 0) > p.appStartTimeRef.current - 5000 &&
              !(!n.isAnonymous && isUserBlocked(p.blockedUsersRef?.current, n.senderId, p.loginUser?.id))
          );
          if (newestUnread) {
            const who = newestUnread.isAnonymous ? '匿名ユーザー' : `@${newestUnread.senderId}`;
            const actionText =
              newestUnread.type === 'qa_reply'
                ? '（運営）があなたの質問に返答しました'
                : newestUnread.type === 'mention_tweet' ||
                    newestUnread.type === 'mention_reply' ||
                    newestUnread.type === 'mention_message'
                  ? 'あなたをメンションしました'
                  : newestUnread.type === 'reply_tweet'
                    ? 'あなたの投稿に返信しました'
                    : newestUnread.type === 'cheer_tweet' || newestUnread.type === 'cheer_blog'
                      ? 'あなたにコインエールを送りました'
                      : newestUnread.type === 'sticker_react'
                        ? 'あなたの投稿にスタンプリアクションしました'
                        : 'あなたの投稿にいいねしました';
            p.showToast(`🔔 ${who} が${actionText}`);
          }
        }
        p.prevInboxIdsRef.current = new Set(list.map((n) => n.id));
        p.setInboxNotifications(list);
        safeStorage.setItem(cacheKey, JSON.stringify(list));
      },
      (err: any) => console.warn('Inbox notifications sub warning:', err)
    );

    return () => unsubInbox();
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.bootTier2Ready]);

  useEffect(() => {
    if (!p.focusedTweetId || p.room !== 'timeline') return;
    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`tweet_card_${p.focusedTweetId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    const clearTimer = setTimeout(() => {
      p.setFocusedTweetId((cur) => (cur === p.focusedTweetId ? null : cur));
    }, 4000);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [p.focusedTweetId, p.room]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.loginUser?.id) return;
    const missingPollIds = new Set<string>();
    const missingGiftIds = new Set<string>();
    const knownPollIds = new Set(p.polls.map((pl) => pl.id));
    const knownGiftIds = new Set(p.coinGifts.map((g) => g.id));

    p.allMessages.forEach((m: any) => {
      if (m?.pollId && !knownPollIds.has(m.pollId) && !p.fetchedEmbedIdsRef.current.has(m.pollId)) {
        missingPollIds.add(m.pollId);
      }
      if (m?.giftId && !knownGiftIds.has(m.giftId) && !p.fetchedEmbedIdsRef.current.has(m.giftId)) {
        missingGiftIds.add(m.giftId);
      }
    });

    if (missingPollIds.size === 0 && missingGiftIds.size === 0) return;

    let cancelled = false;
    missingPollIds.forEach(async (pId) => {
      p.fetchedEmbedIdsRef.current.add(pId);
      try {
        const snap = await fb.getDoc(getDocRef('polls', pId));
        if (!cancelled && snap.exists()) {
          const item = { id: snap.id, ...snap.data() } as PollItem;
          p.setPolls((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev]));
        }
      } catch {}
    });

    missingGiftIds.forEach(async (gId) => {
      p.fetchedEmbedIdsRef.current.add(gId);
      try {
        const snap = await fb.getDoc(getDocRef('coin_gifts', gId));
        if (!cancelled && snap.exists()) {
          const item = { id: snap.id, ...snap.data() } as CoinGiftItem;
          p.setCoinGifts((prev) => (prev.some((x) => x.id === item.id) ? prev : [item, ...prev]));
        }
      } catch {}
    });
    return () => {
      cancelled = true;
    };
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.allMessages, p.polls.length, p.coinGifts.length]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.loginUser) return;
    if (
      [
        'timeline',
        'reels',
        'news',
        'shop',
        'admin_settings',
        'public',
        'blog_view',
        'notification_test',
        'messages',
        'public_rooms',
        'thread_rooms',
        'private_rooms',
        'bookmarks',
      ].includes(p.room)
    )
      return;
    if (p.room.startsWith('dm_')) return;

    let active = true;
    let unsubFallback1: (() => void) | undefined;
    let unsubFallback2: (() => void) | undefined;
    const targetRoom = p.room;
    const roomLimit = p.lowDataMode ? 25 : 65;

    const applyRoomSnap = (snap: any, replaceSlice: boolean) => {
      const list: any[] = [];
      snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
      const isEmptyCache = Boolean(snap.metadata?.fromCache && list.length === 0);
      const shouldReplace = replaceSlice && !isEmptyCache;
      p.setAllMessages((prev) => {
        const merged = shouldReplace ? [...list, ...prev.filter((m) => m.roomId !== targetRoom)] : [...prev, ...list];
        const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
        persistMessagesLight(unique, safeStorage);
        return unique;
      });
    };

    const q = fb.query(
      getColRef('messages'),
      fb.where('roomId', '==', targetRoom),
      fb.orderBy('time', 'desc'),
      fb.limit(roomLimit)
    );

    const unsub = fb.onSnap(
      q,
      (snap: any) => applyRoomSnap(snap, true),
      (err: any) => {
        console.warn('Room messages time sub warning, trying documentId fallback:', targetRoom, err);
        if (!active || unsubFallback1) return;
        try {
          const fallbackQ1 = fb.query(
            getColRef('messages'),
            fb.where('roomId', '==', targetRoom),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(roomLimit)
          );
          unsubFallback1 = fb.onSnap(
            fallbackQ1,
            (snap: any) => applyRoomSnap(snap, true),
            (fbErr1: any) => {
              console.warn('Room messages documentId fallback warning, trying unordered fallback:', targetRoom, fbErr1);
              if (!active || unsubFallback2) return;
              try {
                const fallbackQ2 = fb.query(
                  getColRef('messages'),
                  fb.where('roomId', '==', targetRoom),
                  fb.limit(500)
                );
                unsubFallback2 = fb.onSnap(
                  fallbackQ2,
                  (snap: any) => applyRoomSnap(snap, false),
                  (fbErr2: any) => {
                    if (isChannelNavigationInProgress()) return;
                    console.warn('Room messages fallback sub error:', targetRoom, fbErr2);
                    const now = Date.now();
                    if (now - dmSubErrorToastAtRef.current > 60000) {
                      dmSubErrorToastAtRef.current = now;
                      p.showToast('⚠️ ルームのメッセージ読み込みに失敗しました');
                    }
                  }
                );
              } catch {}
            }
          );
        } catch {}
      }
    );

    return () => {
      active = false;
      unsub();
      unsubFallback1?.();
      unsubFallback2?.();
    };
  }, [p.isDbReady, p.currentUser, p.loginUser?.id, p.room, p.lowDataMode]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.loginUser || !p.room.startsWith('dm_')) return;
    const uid = fb.auth.currentUser?.uid || p.currentUser?.uid || '';
    if (!uid) return;

    const targetDmRoom = p.room;
    const dmRoomLimit = p.lowDataMode ? 40 : 80;
    let active = true;
    let unsubFallback1: (() => void) | undefined;
    let unsubFallback2: (() => void) | undefined;

    const applyActiveDmSnap = (snap: any, replaceSlice: boolean) => {
      const list: any[] = [];
      snap.forEach((doc: any) => {
        const data = doc.data();
        if (data?.roomId === targetDmRoom) {
          list.push({ id: doc.id, ...data });
        }
      });
      const isEmptyCache = Boolean(snap.metadata?.fromCache && list.length === 0);
      const shouldReplace = replaceSlice && !isEmptyCache;
      p.setAllMessages((prev) => {
        const merged = shouldReplace
          ? [...list, ...prev.filter((m) => m.roomId !== targetDmRoom)]
          : [...prev, ...list];
        const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
        persistMessagesLight(unique, safeStorage);
        return unique;
      });
    };

    const primaryQ = fb.query(
      getColRef('messages'),
      fb.where('roomId', '==', targetDmRoom),
      fb.where('participantUids', 'array-contains', uid),
      fb.orderBy('time', 'desc'),
      fb.limit(dmRoomLimit)
    );

    const unsub = fb.onSnap(
      primaryQ,
      (snap: any) => applyActiveDmSnap(snap, true),
      (err: any) => {
        console.warn('Active DM time sub warning, trying documentId fallback:', targetDmRoom, err);
        if (!active || unsubFallback1) return;
        try {
          const fallbackQ1 = fb.query(
            getColRef('messages'),
            fb.where('participantUids', 'array-contains', uid),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(250)
          );
          unsubFallback1 = fb.onSnap(
            fallbackQ1,
            (snap: any) => applyActiveDmSnap(snap, false),
            (fbErr1: any) => {
              console.warn('Active DM documentId fallback warning, trying unordered fallback:', targetDmRoom, fbErr1);
              if (!active || unsubFallback2) return;
              try {
                const fallbackQ2 = fb.query(
                  getColRef('messages'),
                  fb.where('participantUids', 'array-contains', uid),
                  fb.limit(500)
                );
                unsubFallback2 = fb.onSnap(
                  fallbackQ2,
                  (snap: any) => applyActiveDmSnap(snap, false),
                  (fbErr2: any) => {
                    if (isChannelNavigationInProgress()) return;
                    console.warn('Active DM fallback sub error:', targetDmRoom, fbErr2);
                    const now = Date.now();
                    if (now - dmSubErrorToastAtRef.current > 60000) {
                      dmSubErrorToastAtRef.current = now;
                      p.showToast('⚠️ DMの読み込みに失敗しました。権限またはネットワークを確認してください');
                    }
                  }
                );
              } catch {}
            }
          );
        } catch {}
      }
    );

    return () => {
      active = false;
      unsub();
      unsubFallback1?.();
      unsubFallback2?.();
    };
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.room, p.lowDataMode]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.loginUser || (!p.bootTier2Ready && !p.room.startsWith('dm_'))) return;
    const uid = fb.auth.currentUser?.uid || p.currentUser?.uid || '';
    if (!uid) return;
    const dmLimit = p.room.startsWith('dm_') ? (p.lowDataMode ? 30 : 60) : p.lowDataMode ? 15 : 40;

    let active = true;
    let unsubPart: (() => void) | undefined;
    let unsubFallback1: (() => void) | undefined;
    let unsubFallback2: (() => void) | undefined;
    const seenDmIds = new Set<string>();
    const applySnap = (snap: any) => {
      const list: any[] = [];
      const nextIds = new Set<string>();
      snap.forEach((doc: any) => {
        const item = { id: doc.id, ...doc.data() };
        list.push(item);
        nextIds.add(doc.id);
      });
      if (list.length === 0 && seenDmIds.size === 0) return;
      const vanishedIds = new Set<string>();
      if (list.length < dmLimit) {
        seenDmIds.forEach((id) => {
          if (!nextIds.has(id)) vanishedIds.add(id);
        });
      }
      seenDmIds.clear();
      nextIds.forEach((id) => seenDmIds.add(id));
      p.setAllMessages((prev) => {
        const retained =
          vanishedIds.size > 0
            ? prev.filter((item) => !vanishedIds.has(item.id) || (p.room.startsWith('dm_') && item.roomId === p.room))
            : prev;
        const map = new Map(retained.map((item) => [item.id, item]));
        list.forEach((item) => map.set(item.id, item));
        const unique = Array.from(map.values());
        persistMessagesLight(unique, safeStorage);
        return unique;
      });
    };
    const notifyDmSubError = (err: any) => {
      if (isChannelNavigationInProgress()) return;
      console.warn('DM participantUids sub error:', err);
      const now = Date.now();
      if (now - dmSubErrorToastAtRef.current > 60000) {
        dmSubErrorToastAtRef.current = now;
        p.showToast('⚠️ DMの読み込みに失敗しました。権限またはネットワークを確認してください');
      }
    };
    try {
      const dmPartQ = fb.query(
        getColRef('messages'),
        fb.where('participantUids', 'array-contains', uid),
        fb.orderBy('time', 'desc'),
        fb.limit(dmLimit)
      );
      unsubPart = fb.onSnap(dmPartQ, applySnap, (err: any) => {
        console.warn('DM participantUids time sub warning, trying documentId fallback:', err);
        if (!active || unsubFallback1) return;
        try {
          const fallbackQ1 = fb.query(
            getColRef('messages'),
            fb.where('participantUids', 'array-contains', uid),
            fb.orderBy(fb.documentId()),
            fb.limitToLast(dmLimit)
          );
          unsubFallback1 = fb.onSnap(fallbackQ1, applySnap, (fallbackErr1: any) => {
            console.warn('DM participantUids documentId fallback warning, trying unordered fallback:', fallbackErr1);
            if (!active || unsubFallback2) return;
            try {
              const fallbackQ2 = fb.query(
                getColRef('messages'),
                fb.where('participantUids', 'array-contains', uid),
                fb.limit(500)
              );
              unsubFallback2 = fb.onSnap(fallbackQ2, applySnap, (fallbackErr2: any) => {
                notifyDmSubError(fallbackErr2);
              });
            } catch {
              notifyDmSubError(fallbackErr1);
            }
          });
        } catch {
          notifyDmSubError(err);
        }
      });
      return () => {
        active = false;
        unsubPart?.();
        unsubFallback1?.();
        unsubFallback2?.();
      };
    } catch {
      return undefined;
    }
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.room, p.lowDataMode, p.bootTier2Ready]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser || !p.loginUser?.id || !p.bootTier2Ready) return;
    if (!['messages', 'public_rooms', 'private_rooms', 'thread_rooms'].includes(p.room)) return;
    const now = Date.now();
    if (now - hubPreviewFetchedAtRef.current < 60000) return;
    hubPreviewFetchedAtRef.current = now;

    const existingRoomIds = new Set(p.allMessages.map((m) => m.roomId));
    const priRoomIds = Array.isArray(p.joinedPrivateRooms)
      ? p.joinedPrivateRooms.filter((rId) => rId && rId.startsWith('pri_') && rId !== 'private_rooms' && !existingRoomIds.has(rId))
      : [];

    const targetRoomIds = Array.from(new Set(priRoomIds)).slice(0, p.lowDataMode ? 3 : 6);
    if (targetRoomIds.length === 0) return;

    let cancelled = false;
    (async () => {
      const snaps = await Promise.all(
        targetRoomIds.map((rId) =>
          fb
            .getDocs(fb.query(getColRef('messages'), fb.where('roomId', '==', rId), fb.orderBy('time', 'desc'), fb.limit(1)))
            .catch(() =>
              fb
                .getDocs(fb.query(getColRef('messages'), fb.where('roomId', '==', rId), fb.orderBy(fb.documentId()), fb.limitToLast(1)))
                .catch(() =>
                  fb
                    .getDocs(fb.query(getColRef('messages'), fb.where('roomId', '==', rId), fb.limit(20)))
                    .catch(() => null)
                )
            )
        )
      );
      if (cancelled) return;
      const fetched: any[] = [];
      snaps.forEach((snap) => {
        if (!snap) return;
        snap.forEach((doc: any) => fetched.push({ id: doc.id, ...doc.data() }));
      });
      if (fetched.length > 0) {
        p.setAllMessages((prev) => {
          const merged = [...prev, ...fetched];
          const unique = Array.from(new Map(merged.map((item) => [item.id, item])).values());
          persistMessagesLight(unique, safeStorage);
          return unique;
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [p.isDbReady, p.currentUser?.uid, p.loginUser?.id, p.room, p.joinedPrivateRooms, p.lowDataMode, p.bootTier2Ready]);

  useEffect(() => {
    if (!p.isDbReady || !p.currentUser) {
      p.setReports([]);
      p.setBugs([]);
      return;
    }

    if (!p.isAdmin) {
      p.setReports([]);
      if (!p.bootTier2Ready || !p.loginUser?.id || p.loginUser.id === 'anon' || !p.hasActiveFirebaseOwnership) {
        p.setBugs([]);
        return;
      }
      const unsubOwnBugs = fb.onSnap(
        fb.query(getColRef('bugs'), fb.where('u', '==', p.loginUser.id)),
        (snap: any) => {
          const list: any[] = [];
          snap.forEach((doc: any) => list.push({ id: doc.id, status: 'Open', ...doc.data() }));
          p.setBugs(list);
        },
        (err: any) => {
          console.warn('Own bugs/QA sub warning:', err);
        }
      );
      return () => {
        unsubOwnBugs();
      };
    }

    const unsub = fb.onSnap(
      getColRef('reports'),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, ...doc.data() }));
        p.setReports(list);
      },
      (err: any) => {
        console.warn('oS Error (reports):', err);
      }
    );
    const prevBugsLenRef = { current: -1 };
    const unsubBugs = fb.onSnap(
      getColRef('bugs'),
      (snap: any) => {
        const list: any[] = [];
        snap.forEach((doc: any) => list.push({ id: doc.id, status: 'Open', ...doc.data() }));
        if (prevBugsLenRef.current !== -1 && list.length > prevBugsLenRef.current) {
          const latest = list[list.length - 1];
          const isQa = String(latest?.id || '').startsWith('qa_') || String(latest?.t || '').startsWith('[質問フォーム]');
          const prefixLabel = isQa ? '新着質問' : '新着バグ報告';
          p.showToast(`[${prefixLabel}] @${latest?.u || 'anon'} さんから届きました`);
          p.setInboxNotifications((prev: any) => [
            {
              id: 'bug_notif_' + Date.now(),
              recipientId: p.loginUser?.id || 'admin',
              recipientUid: p.currentUser?.uid || 'admin',
              senderId: latest?.u || 'anon',
              senderUid: latest?.u || 'anon',
              type: 'mention_message',
              sourceId: latest?.id || '',
              excerpt: `[${prefixLabel}] @${latest?.u || 'anon'}: ${latest?.t || ''}`,
              isRead: false,
              createdAt: Date.now(),
            },
            ...prev,
          ]);
        }
        prevBugsLenRef.current = list.length;
        p.setBugs(list);
      },
      (err: any) => {
        console.warn('oS Error (bugs):', err);
      }
    );
    return () => {
      unsub();
      unsubBugs();
    };
  }, [p.isDbReady, p.currentUser, p.loginUser?.id, p.isAdmin, p.hasActiveFirebaseOwnership, p.bootTier2Ready]);

  useEffect(() => {
    if (!p.isDbReady || !p.hasActiveFirebaseOwnership || !p.loginUser?.id || !p.currentUser?.uid) {
      myPrivateUserRef.current = null;
      return;
    }
    const targetId = p.loginUser.id;
    const targetUid = p.currentUser.uid;
    const migrationKey = `${targetId}:${targetUid}`;

    const unsubPrivate = fb.onSnap(
      getDocRef('users_private', targetId),
      (snap: any) => {
        if (!snap || !snap.exists?.()) return;
        const privData = { ...(snap.data() || {}), id: targetId };
        myPrivateUserRef.current = privData;
        const mergePriv = (prev: any) => {
          const prevRead = prev?.lastReadTimes && typeof prev.lastReadTimes === 'object' ? prev.lastReadTimes : {};
          const nextRead = privData.lastReadTimes && typeof privData.lastReadTimes === 'object' ? privData.lastReadTimes : {};
          const mergedRead: Record<string, number> = {};
          for (const [k, v] of Object.entries({ ...prevRead, ...nextRead })) {
            const pVal = typeof prevRead[k] === 'number' && Number.isFinite(prevRead[k]) ? prevRead[k] : 0;
            const nVal = typeof nextRead[k] === 'number' && Number.isFinite(nextRead[k]) ? nextRead[k] : 0;
            const maxVal = Math.max(pVal, nVal);
            if (maxVal > 0) mergedRead[k] = maxVal;
          }
          const hasAnyRead = Object.keys(mergedRead).length > 0;
          return {
            ...prev,
            ...privData,
            ...(hasAnyRead ? { lastReadTimes: mergedRead } : {}),
            id: targetId,
          };
        };
        p.setDbUsers((prev: any) => {
          const base = prev?.[targetId] || { id: targetId };
          return {
            ...(prev || {}),
            [targetId]: stripSensitiveUserFields(mergePriv(base)),
          };
        });
        p.setLoginUser((prev: any) => {
          if (!prev || prev.id !== targetId) return prev;
          return stripSensitiveUserFields(mergePriv(prev));
        });
      },
      () => {}
    );

    const migrationCacheKey = `wase_priv_migrated_v2_${targetId}_${targetUid}`;
    let alreadyMigratedCached = false;
    try {
      const ts = Number(safeStorage.getItem(migrationCacheKey) || 0);
      if (ts > 0 && Date.now() - ts < 7 * 24 * 60 * 60 * 1000) {
        alreadyMigratedCached = true;
      }
    } catch {}

    if (privateMigrationDoneKeyRef.current !== migrationKey && !alreadyMigratedCached) {
      privateMigrationDoneKeyRef.current = migrationKey;
      (async () => {
        try {
          const userDocRef = getDocRef('users', targetId);
          const privDocRef = getDocRef('users_private', targetId);
          const [userSnap, privSnap] = await Promise.all([
            fb.getDocFromServer(userDocRef).catch(() => null),
            fb.getDocFromServer(privDocRef).catch(() => null),
          ]);
          if (!userSnap || !userSnap.exists?.()) return;
          const legacyData: Record<string, any> = userSnap.data() || {};
          const existingPrivate: Record<string, any> = privSnap && privSnap.exists?.() ? privSnap.data() || {} : {};

          const secretFields = ['pass', 'secretQuestion', 'secretAnswer', 'masterKey'] as const;
          const privateFields = ['email', 'pushSubscription', 'passkeys', 'lastReadTimes', 'mutedRooms'] as const;
          const hasLegacySecrets = secretFields.some((k) => legacyData[k] !== undefined);
          const hasLegacyPrivate = privateFields.some((k) => legacyData[k] !== undefined);
          const hasNestedE2ee = Boolean(
            legacyData.pushSubscription &&
              typeof legacyData.pushSubscription === 'object' &&
              (legacyData.pushSubscription.e2eePubKey ||
                legacyData.pushSubscription.e2eePubHistory ||
                legacyData.pushSubscription.e2eeUpdatedAt)
          );

          if (!hasLegacySecrets && !hasLegacyPrivate && !hasNestedE2ee) {
            try {
              safeStorage.setItem(migrationCacheKey, String(Date.now()));
            } catch {}
            return;
          }

          let serverMigrated = false;
          try {
            const idToken = await fb.auth.currentUser?.getIdToken().catch(() => '');
            if (idToken) {
              const appCheckToken = await getAppCheckToken().catch(() => '');
              const resp = await fetch('/api/account/migrate-private', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                  ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
                },
                body: JSON.stringify({ targetUserId: targetId }),
              });
              const ctype = (resp.headers.get('content-type') || '').toLowerCase();
              if (resp.ok && ctype.includes('application/json')) {
                const json = await resp.json().catch(() => ({}));
                if (json?.migrated) {
                  serverMigrated = true;
                }
              }
            }
          } catch {}

          if (serverMigrated) return;

          const fieldsToDelete: string[] = [];

          const secretPatch: Record<string, any> = {};
          secretFields.forEach((k) => {
            if (typeof legacyData[k] === 'string' && legacyData[k]) {
              secretPatch[k] = legacyData[k];
            } else if (legacyData[k] !== undefined) {
              fieldsToDelete.push(k);
            }
          });
          if (Object.keys(secretPatch).length > 0) {
            try {
              await fb.setDoc(getDocRef('users_secrets', targetId), secretPatch, { merge: true });
              fieldsToDelete.push(...Object.keys(secretPatch));
            } catch {}
          }

          const promotedPub = extractUserE2eePubKey(legacyData);
          const promotedHist = extractUserE2eePubKeyList(legacyData);
          const publicPromotion: Record<string, any> = {};
          if (promotedPub && !legacyData.e2eePubKey) {
            publicPromotion.e2eePubKey = promotedPub;
          }
          if (promotedHist.length > 0 && (!Array.isArray(legacyData.e2eePubHistory) || legacyData.e2eePubHistory.length === 0)) {
            publicPromotion.e2eePubHistory = promotedHist;
          }
          if (promotedPub && !legacyData.e2eeUpdatedAt) {
            publicPromotion.e2eeUpdatedAt = Date.now();
          }

          const privatePatch: Record<string, any> = { id: targetId, updatedAt: Date.now() };
          const migratedPrivKeys: string[] = [];

          if (legacyData.pushSubscription !== undefined) {
            if (legacyData.pushSubscription && typeof legacyData.pushSubscription === 'object') {
              const cleanSub: Record<string, any> = { ...legacyData.pushSubscription };
              delete cleanSub.e2eePubKey;
              delete cleanSub.e2eePubHistory;
              delete cleanSub.e2eeUpdatedAt;
              if (!existingPrivate.pushSubscription) {
                privatePatch.pushSubscription = Object.keys(cleanSub).length > 0 ? cleanSub : null;
              }
            }
            migratedPrivKeys.push('pushSubscription');
          }
          if (Array.isArray(legacyData.passkeys)) {
            if (!Array.isArray(existingPrivate.passkeys) || existingPrivate.passkeys.length === 0) {
              privatePatch.passkeys = legacyData.passkeys.slice(0, 10);
            }
            migratedPrivKeys.push('passkeys');
          }
          if (legacyData.lastReadTimes && typeof legacyData.lastReadTimes === 'object') {
            privatePatch.lastReadTimes = {
              ...(legacyData.lastReadTimes || {}),
              ...(existingPrivate.lastReadTimes || {}),
            };
            migratedPrivKeys.push('lastReadTimes');
          }
          if (legacyData.mutedRooms && typeof legacyData.mutedRooms === 'object') {
            privatePatch.mutedRooms = {
              ...(legacyData.mutedRooms || {}),
              ...(existingPrivate.mutedRooms || {}),
            };
            migratedPrivKeys.push('mutedRooms');
          }
          if (typeof legacyData.email === 'string') {
            const authUser = fb.auth.currentUser;
            const authVerifiedEmail =
              authUser?.emailVerified && typeof authUser.email === 'string' ? authUser.email.trim().toLowerCase() : '';
            const legacyEmailTrimmed = legacyData.email.trim();
            if (!legacyEmailTrimmed) {
              migratedPrivKeys.push('email');
            } else if (existingPrivate.email && existingPrivate.email.trim().toLowerCase() === legacyEmailTrimmed.toLowerCase()) {
              migratedPrivKeys.push('email');
            } else if (!existingPrivate.email && authVerifiedEmail && authVerifiedEmail === legacyEmailTrimmed.toLowerCase()) {
              privatePatch.email = legacyEmailTrimmed;
              migratedPrivKeys.push('email');
            }
          }

          let privateWriteOk = true;
          if (Object.keys(privatePatch).length > 2) {
            privateWriteOk = await fb
              .setDoc(privDocRef, privatePatch, { merge: true })
              .then(() => true)
              .catch(() => false);
          }
          if (privateWriteOk) {
            fieldsToDelete.push(...migratedPrivKeys);
          }

          const finalUserUpdate: Record<string, any> = { ...publicPromotion };
          fieldsToDelete.forEach((k) => {
            if (legacyData[k] !== undefined) {
              finalUserUpdate[k] = fb.delField();
            }
          });
          if (Object.keys(finalUserUpdate).length > 0) {
            await fb.upd(userDocRef, finalUserUpdate).catch(() => {});
          }
        } catch {}
      })();
    }

    return () => {
      unsubPrivate();
    };
  }, [p.isDbReady, p.hasActiveFirebaseOwnership, p.loginUser?.id, p.currentUser?.uid]);
}
