import { useCallback, useEffect, useRef, useState } from 'react';
import { fb } from '../firebase/firebase';
import { getUserSessionDocRef, getUserSessionsColRef } from '../lib/firebase/refs';
import { safeStorage } from '../lib/storage/storage';
import {
  buildSessionCreatePayload,
  buildSessionHeartbeatPayload,
  buildSessionRevokePayload,
  getOrCreateLocalSessionId,
  MAX_ACTIVE_SESSIONS_QUERY,
  normalizeAndSortSessions,
  parseSessionClientInfo,
  rotateLocalSessionId,
  SESSION_HEARTBEAT_INTERVAL_MS,
  SESSION_REVOKED_PRUNE_AGE_MS,
  shouldSendSessionHeartbeat,
  type UserSessionRecord,
} from '../lib/security/sessionManager';

export interface UseSessionManagerParams {
  enabled: boolean;
  isDbReady: boolean;
  currentUser: any;
  loginUser: any;
  hasActiveFirebaseOwnership: boolean;
  onRemoteRevoked: (reasonToast: string) => Promise<void> | void;
  showToast: (msg: string) => void;
}

export function useSessionManager(p: UseSessionManagerParams) {
  const [currentSessionId, setCurrentSessionId] = useState<string>(() =>
    getOrCreateLocalSessionId(safeStorage)
  );
  const [activeSessions, setActiveSessions] = useState<UserSessionRecord[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState<boolean>(false);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [isRevokingAllOthers, setIsRevokingAllOthers] = useState<boolean>(false);

  const currentSessionIdRef = useRef<string>(currentSessionId);
  useEffect(() => {
    currentSessionIdRef.current = currentSessionId;
  }, [currentSessionId]);

  const registeredKeyRef = useRef<string>('');
  const revokingSelfRef = useRef<string>('');
  const lastHeartbeatWriteAtRef = useRef<number>(0);
  const prunedForKeyRef = useRef<string>('');
  const mySessionCreatedAtRef = useRef<number>(0);
  const onRemoteRevokedRef = useRef(p.onRemoteRevoked);
  useEffect(() => {
    onRemoteRevokedRef.current = p.onRemoteRevoked;
  }, [p.onRemoteRevoked]);

  const activeUserId = p.loginUser?.id || '';
  const activeAuthUid = p.currentUser?.uid || '';

  useEffect(() => {
    if (!p.enabled || !p.isDbReady || !p.hasActiveFirebaseOwnership || !activeUserId || !activeAuthUid) {
      setActiveSessions([]);
      setSessionsLoading(false);
      registeredKeyRef.current = '';
      mySessionCreatedAtRef.current = 0;
      return;
    }

    const sessionId = getOrCreateLocalSessionId(safeStorage);
    if (sessionId !== currentSessionIdRef.current) {
      currentSessionIdRef.current = sessionId;
      setCurrentSessionId(sessionId);
    }

    const activeKey = `${activeUserId}:${sessionId}`;
    let cancelled = false;
    let registeringInFlight = false;
    setSessionsLoading(true);

    const triggerRemoteDisconnect = () => {
      if (cancelled || revokingSelfRef.current === activeKey) return;
      revokingSelfRef.current = activeKey;
      registeredKeyRef.current = '';

      fb.del(getUserSessionDocRef(activeUserId, sessionId)).catch(() => {});
      const nextId = rotateLocalSessionId(safeStorage);
      currentSessionIdRef.current = nextId;
      setCurrentSessionId(nextId);
      setActiveSessions([]);

      Promise.resolve(
        onRemoteRevokedRef.current('他のセッションからこの端末が切断（ログアウト）されました')
      ).catch(() => {});
    };

    const sessionsQuery = fb.query(
      getUserSessionsColRef(activeUserId),
      fb.where('userId', '==', activeUserId),
      fb.limit(MAX_ACTIVE_SESSIONS_QUERY)
    );

    const unsub = fb.onSnap(
      sessionsQuery,
      (snap: any) => {
        if (cancelled) return;
        const rawDocs: any[] = [];
        snap.forEach((docSnap: any) => {
          rawDocs.push({ id: docSnap.id, ...docSnap.data() });
        });

        const { active, revoked, current } = normalizeAndSortSessions(rawDocs, sessionId);
        setActiveSessions(active);
        setSessionsLoading(false);

        if (current?.revoked === true) {
          triggerRemoteDisconnect();
          return;
        }

        const fromCache = Boolean(snap?.metadata?.fromCache);
        if (!current && registeredKeyRef.current === activeKey && !fromCache) {
          triggerRemoteDisconnect();
          return;
        }

        if (prunedForKeyRef.current !== activeKey && !fromCache && revoked.length > 0) {
          prunedForKeyRef.current = activeKey;
          const nowTs = Date.now();
          revoked.forEach((revDoc) => {
            if (revDoc.id === sessionId) return;
            const ageBase = revDoc.revokedAt || revDoc.lastActiveAt || revDoc.createdAt || 0;
            if (ageBase > 0 && nowTs - ageBase > SESSION_REVOKED_PRUNE_AGE_MS) {
              fb.del(getUserSessionDocRef(activeUserId, revDoc.id)).catch(() => {});
            }
          });
        }

        const clientInfo = parseSessionClientInfo();
        const now = Date.now();

        if (!current) {
          if (!fromCache && !registeringInFlight && registeredKeyRef.current !== activeKey && revokingSelfRef.current !== activeKey) {
            registeringInFlight = true;
            const payload = buildSessionCreatePayload({
              sessionId,
              userId: activeUserId,
              authUid: activeAuthUid,
              clientInfo,
              now,
            });
            mySessionCreatedAtRef.current = payload.createdAt;
            lastHeartbeatWriteAtRef.current = now;
            registeredKeyRef.current = activeKey;
            fb.setDoc(getUserSessionDocRef(activeUserId, sessionId), payload)
              .catch((err) => {
                registeredKeyRef.current = '';
                console.warn('[SessionManager] create session warning:', err);
              })
              .finally(() => {
                registeringInFlight = false;
              });
          }
          return;
        }

        registeredKeyRef.current = activeKey;
        mySessionCreatedAtRef.current = current.createdAt || mySessionCreatedAtRef.current || now;

        if (
          current.authUid === activeAuthUid &&
          now - lastHeartbeatWriteAtRef.current >= 30_000 &&
          shouldSendSessionHeartbeat(current, clientInfo, now, SESSION_HEARTBEAT_INTERVAL_MS)
        ) {
          lastHeartbeatWriteAtRef.current = now;
          fb.upd(
            getUserSessionDocRef(activeUserId, sessionId),
            buildSessionHeartbeatPayload({
              clientInfo,
              createdAt: current.createdAt,
              now,
            })
          ).catch(() => {});
        }
      },
      (err: any) => {
        console.warn('[SessionManager] snapshot warning:', err);
        setSessionsLoading(false);
      }
    );

    const sendHeartbeatIfStale = () => {
      if (cancelled || revokingSelfRef.current === activeKey) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastHeartbeatWriteAtRef.current < SESSION_HEARTBEAT_INTERVAL_MS) return;
      if (registeredKeyRef.current !== activeKey) return;
      lastHeartbeatWriteAtRef.current = now;
      const clientInfo = parseSessionClientInfo();
      fb.upd(
        getUserSessionDocRef(activeUserId, sessionId),
        buildSessionHeartbeatPayload({
          clientInfo,
          createdAt: mySessionCreatedAtRef.current || now,
          now,
        })
      ).catch(() => {});
    };

    const intervalId = setInterval(sendHeartbeatIfStale, SESSION_HEARTBEAT_INTERVAL_MS);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        sendHeartbeatIfStale();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      cancelled = true;
      unsub();
      clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [p.enabled, p.isDbReady, p.hasActiveFirebaseOwnership, activeUserId, activeAuthUid]);

  const revokeSession = useCallback(
    async (targetSessionId: string): Promise<boolean> => {
      if (!activeUserId || !targetSessionId || targetSessionId === currentSessionIdRef.current) {
        return false;
      }
      setRevokingSessionId(targetSessionId);
      try {
        await fb.upd(
          getUserSessionDocRef(activeUserId, targetSessionId),
          buildSessionRevokePayload(currentSessionIdRef.current)
        );
        p.showToast('対象セッションを切断しました');
        return true;
      } catch (err: any) {
        console.warn('[SessionManager] revokeSession failed:', err);
        p.showToast('セッションの切断に失敗しました: ' + (err?.message || '権限エラー'));
        return false;
      } finally {
        setRevokingSessionId(null);
      }
    },
    [activeUserId, p.showToast]
  );

  const revokeAllOtherSessions = useCallback(async (): Promise<number> => {
    if (!activeUserId) return 0;
    const targets = activeSessions.filter((s) => s.id !== currentSessionIdRef.current && !s.revoked);
    if (targets.length === 0) return 0;
    setIsRevokingAllOthers(true);
    try {
      const batch = fb.writeBatch();
      const revokePayload = buildSessionRevokePayload(currentSessionIdRef.current);
      targets.forEach((sess) => {
        batch.update(getUserSessionDocRef(activeUserId, sess.id), revokePayload);
      });
      await batch.commit();
      p.showToast(`他の${targets.length}件のセッションを切断しました`);
      return targets.length;
    } catch (err: any) {
      console.warn('[SessionManager] revokeAllOtherSessions failed:', err);
      p.showToast('他セッションの一括切断に失敗しました: ' + (err?.message || '権限エラー'));
      return 0;
    } finally {
      setIsRevokingAllOthers(false);
    }
  }, [activeUserId, activeSessions, p.showToast]);

  const cleanupCurrentSessionOnLogout = useCallback(async () => {
    const uid = activeUserId;
    const sid = currentSessionIdRef.current;
    registeredKeyRef.current = '';
    if (uid && sid && fb.auth.currentUser) {
      try {
        await Promise.race([
          fb.del(getUserSessionDocRef(uid, sid)).catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 1200)),
        ]);
      } catch {}
    }
    const nextId = rotateLocalSessionId(safeStorage);
    currentSessionIdRef.current = nextId;
    setCurrentSessionId(nextId);
    setActiveSessions([]);
  }, [activeUserId]);

  return {
    activeSessions,
    currentSessionId,
    sessionsLoading,
    revokingSessionId,
    isRevokingAllOthers,
    revokeSession,
    revokeAllOtherSessions,
    cleanupCurrentSessionOnLogout,
  };
}
