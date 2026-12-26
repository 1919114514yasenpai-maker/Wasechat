import { useEffect, useRef } from 'react';
import { fb } from '../firebase/firebase';
import { getColRef, getDocRef } from '../lib/firebase/refs';
import { isUserBlocked, type BlockedUsersMap } from '../lib/social/blockHelpers';
import {
  extractUserE2eePubKeyList,
  loadPeerObservedPubKeys,
  type StoredE2eeKeyPair,
} from '../lib/security/e2ee';
import { unsealSenderEnvelope } from '../lib/security/sealedSender';
import { persistMessagesLight } from '../lib/storage/persistLight';
import { safeStorage } from '../lib/storage/storage';

interface UseSealedInboxParams {
  isDbReady: boolean;
  currentUserUid: string | null | undefined;
  loginUserId: string | null | undefined;
  myE2eeKeyPair: StoredE2eeKeyPair | null;
  myE2eeKeyPairRef: React.MutableRefObject<StoredE2eeKeyPair | null>;
  myE2eeKeyPairHistoryRef: React.MutableRefObject<StoredE2eeKeyPair[]>;
  e2eeKeyHistoryVersion: number;
  dbUsersRef: React.MutableRefObject<Record<string, any>>;
  blockedUsersRef: React.MutableRefObject<BlockedUsersMap>;
  setAllMessages: React.Dispatch<React.SetStateAction<any[]>>;
  setDecryptedMessages: React.Dispatch<
    React.SetStateAction<
      Record<string, { t?: string; img?: string; failed?: boolean; legacyWeak?: boolean; cipherSig?: string }>
    >
  >;
}

export function useSealedInbox(params: UseSealedInboxParams) {
  const {
    isDbReady,
    currentUserUid,
    loginUserId,
    myE2eeKeyPair,
    myE2eeKeyPairRef,
    myE2eeKeyPairHistoryRef,
    e2eeKeyHistoryVersion,
    dbUsersRef,
    blockedUsersRef,
    setAllMessages,
    setDecryptedMessages,
  } = params;

  const processedEnvelopeIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isDbReady || !currentUserUid || !loginUserId || !myE2eeKeyPair?.privJwk) return;
    let active = true;
    let unsub: (() => void) | null = null;

    const processDocs = async (docs: any[]) => {
      if (!active || docs.length === 0) return;
      const candidateKeyPairs: StoredE2eeKeyPair[] = [];
      const seenPub = new Set<string>();
      for (const kp of [myE2eeKeyPairRef.current, ...(myE2eeKeyPairHistoryRef.current || [])]) {
        if (kp?.pubB64 && kp?.privJwk && !seenPub.has(kp.pubB64)) {
          seenPub.add(kp.pubB64);
          candidateKeyPairs.push(kp);
        }
      }
      if (candidateKeyPairs.length === 0) return;

      for (const d of docs) {
        if (!active) break;
        const envId = String(d?.id || '');
        if (!envId || processedEnvelopeIdsRef.current.has(envId)) continue;
        const data = typeof d.data === 'function' ? d.data() : d;
        const envelope = typeof data?.envelope === 'string' ? data.envelope : '';
        if (!envelope) continue;

        processedEnvelopeIdsRef.current.add(envId);

        const unsealed = await unsealSenderEnvelope({
          envelope,
          myUserId: loginUserId,
          recipientKeyPairs: candidateKeyPairs,
          getKnownSenderPubKeys: (senderId) => {
            const userRec = dbUsersRef.current?.[senderId];
            const published = extractUserE2eePubKeyList(userRec);
            const observed = loadPeerObservedPubKeys(loginUserId, senderId);
            return Array.from(new Set([...published, ...observed]));
          },
        });

        // Always delete the sealed envelope from Firestore right after processing
        fb.del(getDocRef('sealed_inbox', envId)).catch(() => {});

        if (!unsealed) continue;
        if (isUserBlocked(blockedUsersRef.current, unsealed.senderId, loginUserId)) continue;

        const msgObj: any = {
          id: unsealed.msgId,
          roomId: unsealed.dmRoomId,
          u: unsealed.senderId,
          t: unsealed.text,
          time: unsealed.time,
          isAnonymous: false,
          sealed: true,
          ...(unsealed.isSticker ? { isSticker: true } : {}),
          ...(unsealed.img ? { img: unsealed.img } : {}),
          ...(unsealed.viewOnce ? { viewOnce: true, viewOnceOpenedBy: {} } : {}),
        };

        setAllMessages((prev) => {
          if (prev.some((m) => m && m.id === msgObj.id)) return prev;
          const next = [...prev, msgObj];
          if (!msgObj.viewOnce) {
            persistMessagesLight(next, safeStorage);
          }
          return next;
        });

        setDecryptedMessages((prev) => ({
          ...prev,
          [msgObj.id]: {
            t: unsealed.text || undefined,
            img: unsealed.img || undefined,
            failed: false,
          },
        }));
      }
    };

    try {
      const q = fb.query(
        getColRef('sealed_inbox'),
        fb.where('recipientUid', '==', currentUserUid),
        fb.limit(50)
      );
      unsub = fb.onSnap(
        q,
        (snap: any) => {
          const docs = Array.isArray(snap?.docs) ? snap.docs : [];
          void processDocs(docs);
        },
        () => {
          // Silently ignore permission race during sign-out or rules rollout
        }
      );
    } catch {
      // Ignore query setup error gracefully
    }

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [
    isDbReady,
    currentUserUid,
    loginUserId,
    myE2eeKeyPair?.pubB64,
    e2eeKeyHistoryVersion,
    myE2eeKeyPairRef,
    myE2eeKeyPairHistoryRef,
    dbUsersRef,
    blockedUsersRef,
    setAllMessages,
    setDecryptedMessages,
  ]);
}
