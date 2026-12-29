import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rtdb, rtdbOps } from '../firebase/firebase';
import {
  TYPING_IDLE_STOP_MS,
  TYPING_THROTTLE_MS,
  TYPING_TTL_MS,
  filterActiveTypers,
  formatTypingIndicatorText,
  sanitizeTypingRoomId,
  type TypingEntry,
} from '../lib/chat/typingIndicator';

export interface UseTypingIndicatorParams {
  roomId: string;
  enabled: boolean;
  firebaseUid: string | null | undefined;
  loginUser: any;
  isAnonymousPost: boolean;
  blockedUsers: string[];
  dbUsers: Record<string, any>;
}

export function useTypingIndicator({
  roomId,
  enabled,
  firebaseUid,
  loginUser,
  isAnonymousPost,
  blockedUsers,
  dbUsers,
}: UseTypingIndicatorParams) {
  const [rawMap, setRawMap] = useState<Record<string, TypingEntry>>({});
  const [clockTick, setClockTick] = useState(0);
  const lastWriteRef = useRef<{ path: string; at: number }>({ path: '', at: 0 });
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deniedRef = useRef(false);

  const safeRoomId = useMemo(() => sanitizeTypingRoomId(roomId), [roomId]);
  const myRoomPath = firebaseUid ? `typing/${safeRoomId}/${firebaseUid}` : '';
  const roomTypingPath = `typing/${safeRoomId}`;

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const stopTyping = useCallback(async (overridePath?: string) => {
    clearIdleTimer();
    const targetPath = overridePath || myRoomPath;
    if (!rtdb || !targetPath || deniedRef.current) return;
    lastWriteRef.current = { path: '', at: 0 };
    try {
      await rtdbOps.cancelOnDisconnect(targetPath);
      await rtdbOps.remove(targetPath);
    } catch {
      // Silently ignore when RTDB rules aren't deployed yet or offline
    }
  }, [clearIdleTimer, myRoomPath]);

  const notifyTyping = useCallback((text: string) => {
    if (!enabled || !rtdb || !firebaseUid || !loginUser?.id || isAnonymousPost || deniedRef.current) {
      return;
    }
    const trimmed = String(text || '').trim();
    if (!trimmed) {
      void stopTyping();
      return;
    }

    const now = Date.now();
    clearIdleTimer();
    idleTimerRef.current = setTimeout(() => {
      void stopTyping();
    }, TYPING_IDLE_STOP_MS);

    if (
      lastWriteRef.current.path === myRoomPath &&
      now - lastWriteRef.current.at < TYPING_THROTTLE_MS
    ) {
      return;
    }

    lastWriteRef.current = { path: myRoomPath, at: now };
    const displayName =
      (typeof loginUser.name === 'string' && loginUser.name.trim()) || loginUser.id;
    void (async () => {
      try {
        await rtdbOps.set(myRoomPath, {
          userId: String(loginUser.id).slice(0, 48),
          name: String(displayName).slice(0, 40),
          updatedAt: now,
        });
        await rtdbOps.onDisconnectRemove(myRoomPath);
      } catch (err: any) {
        const msg = String(err?.code || err?.message || '').toLowerCase();
        if (msg.includes('permission_denied') || msg.includes('permission denied')) {
          deniedRef.current = true;
        }
      }
    })();
  }, [enabled, firebaseUid, loginUser, isAnonymousPost, clearIdleTimer, stopTyping, myRoomPath]);

  // Subscribe to current room typing state
  useEffect(() => {
    if (!enabled || !rtdb || !firebaseUid || deniedRef.current) {
      setRawMap({});
      return;
    }
    const currentPathForCleanup = myRoomPath;
    const unsub = rtdbOps.onValue(
      roomTypingPath,
      (snap) => {
        const val = snap?.val?.();
        setRawMap(val && typeof val === 'object' ? val : {});
      },
      (err) => {
        const msg = String(err?.code || err?.message || '').toLowerCase();
        if (msg.includes('permission_denied') || msg.includes('permission denied')) {
          deniedRef.current = true;
        }
        setRawMap({});
      }
    );

    return () => {
      if (typeof unsub === 'function') unsub();
      if (currentPathForCleanup) {
        void stopTyping(currentPathForCleanup);
      }
      setRawMap({});
    };
  }, [enabled, firebaseUid, roomTypingPath, myRoomPath, stopTyping]);

  // Stop typing immediately if user switches to anonymous mode
  useEffect(() => {
    if (isAnonymousPost) {
      void stopTyping();
    }
  }, [isAnonymousPost, stopTyping]);

  const activeTypers = useMemo(
    () => filterActiveTypers(rawMap, loginUser?.id, Date.now(), blockedUsers),
    // clockTick intentionally triggers TTL pruning while typers are shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawMap, loginUser?.id, blockedUsers, clockTick]
  );

  useEffect(() => {
    if (activeTypers.length === 0) return;
    const timer = setInterval(() => {
      setClockTick((t) => t + 1);
    }, Math.min(2000, Math.floor(TYPING_TTL_MS / 3)));
    return () => clearInterval(timer);
  }, [activeTypers.length]);

  const typingIndicatorText = useMemo(
    () => formatTypingIndicatorText(activeTypers, dbUsers),
    [activeTypers, dbUsers]
  );

  return {
    activeTypers,
    typingIndicatorText,
    notifyTyping,
    stopTyping,
  };
}
