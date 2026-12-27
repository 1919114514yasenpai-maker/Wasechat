import { useEffect, useMemo, useRef, useState } from 'react';
import { fb } from '../firebase/firebase';
import { getDocRef } from '../lib/firebase/refs';
import { safeStorage } from '../lib/storage/storage';
import { sanitizeImageSrc } from '../lib/security/quantumCrypto';
import {
  isE2eeSupported,
  isE2eeText,
  isE2eeImage,
  extractUserE2eePubKey,
  extractUserE2eePubKeyList,
  loadPeerObservedPubKeys,
  recordPeerObservedPubKey,
  getOrCreateUserE2eeKeyPair,
  exportUserE2eeBackup,
  importUserE2eeBackup,
  getUserE2eeKeyPairHistory,
  savePrivateRoomE2eeKey,
  deriveDmAesKey,
  derivePrivateRoomAesKey,
  decryptE2eeText,
  decryptE2eeImage,
  computeSafetyFingerprint,
  deriveSharedScopeAesKey,
  deriveLegacyAutoVaultPassphrase,
  encryptKeyVaultForCloud,
  decryptKeyVaultFromCloud,
  clearE2eeRuntimeCaches,
  type StoredE2eeKeyPair,
  type E2eeKeyVaultRecord,
} from '../lib/security/e2ee';
import {
  clearPeerSafetyVerification,
  evaluatePeerKeyTrust,
  loadPeerSafetyVerification,
  savePeerSafetyVerification,
  type PeerKeyTrustStatus,
  type PeerSafetyVerificationRecord,
} from '../lib/security/safetyVerification';
import { isBetaFeatureEnabled } from '../lib/constants/appVersion';
import {
  clearPushRoomCryptoKeys,
  savePushRoomCryptoKeysBatch,
} from '../lib/security/pushDecryptKeyring';
import { scheduleIdleTask } from '../lib/network/speedGate';

const PUSH_KEYS_POPULATED_KEY = 'wase_push_keys_populated_v1';
const yieldToMain = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export interface UseE2eeSyncParams {
  isDbReady: boolean;
  bootTier2Ready: boolean;
  loginUser: any;
  currentUser: any;
  hasActiveFirebaseOwnership: boolean;
  room: string;
  dbUsers: Record<string, any>;
  dbUsersRef: React.MutableRefObject<any>;
  allMessages: any[];
  resolveDmPeerId: (roomId?: string, myId?: string, participants?: string[]) => string;
  showToast: (msg: string) => void;
  myE2eeKeyPair: StoredE2eeKeyPair | null;
  setMyE2eeKeyPair: React.Dispatch<React.SetStateAction<StoredE2eeKeyPair | null>>;
  myE2eeKeyPairHistoryRef: React.MutableRefObject<StoredE2eeKeyPair[]>;
  e2eeKeyHistoryVersion: number;
  setE2eeKeyHistoryVersion: React.Dispatch<React.SetStateAction<number>>;
  privateRoomE2eeKeys: Record<string, string>;
  setPrivateRoomE2eeKeys: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  decryptedMessages: Record<string, { t?: string; img?: string; failed?: boolean; legacyWeak?: boolean; cipherSig?: string }>;
  setDecryptedMessages: React.Dispatch<
    React.SetStateAction<Record<string, { t?: string; img?: string; failed?: boolean; legacyWeak?: boolean; cipherSig?: string }>>
  >;
  decryptedMessagesRef: React.MutableRefObject<
    Record<string, { t?: string; img?: string; failed?: boolean; legacyWeak?: boolean; cipherSig?: string }>
  >;
  e2eeCloudVault: E2eeKeyVaultRecord | null;
  setE2eeCloudVault: React.Dispatch<React.SetStateAction<E2eeKeyVaultRecord | null>>;
  e2eeCloudVaultChecked: boolean;
  setE2eeCloudVaultChecked: React.Dispatch<React.SetStateAction<boolean>>;
  e2eeAutoSyncStatus:
    | 'idle'
    | 'local_only'
    | 'syncing'
    | 'zero_knowledge_synced'
    | 'needs_passphrase'
    | 'legacy_auto_detected'
    | 'rules_pending';
  setE2eeAutoSyncStatus: React.Dispatch<
    React.SetStateAction<
      'idle' | 'local_only' | 'syncing' | 'zero_knowledge_synced' | 'needs_passphrase' | 'legacy_auto_detected' | 'rules_pending'
    >
  >;
  e2eePubSyncedRef: React.MutableRefObject<string>;
}

export function useE2eeSync({
  isDbReady,
  bootTier2Ready,
  loginUser,
  currentUser,
  hasActiveFirebaseOwnership,
  room,
  dbUsers,
  dbUsersRef,
  allMessages,
  resolveDmPeerId,
  showToast,
  myE2eeKeyPair,
  setMyE2eeKeyPair,
  myE2eeKeyPairHistoryRef,
  e2eeKeyHistoryVersion,
  setE2eeKeyHistoryVersion,
  privateRoomE2eeKeys,
  setPrivateRoomE2eeKeys,
  decryptedMessages,
  setDecryptedMessages,
  decryptedMessagesRef,
  e2eeCloudVault,
  setE2eeCloudVault,
  e2eeCloudVaultChecked,
  setE2eeCloudVaultChecked,
  e2eeAutoSyncStatus,
  setE2eeAutoSyncStatus,
  e2eePubSyncedRef,
}: UseE2eeSyncParams) {
  const [currentRoomSafetyNumber, setCurrentRoomSafetyNumber] = useState<string>('');
  const [safetyVerifyVersion, setSafetyVerifyVersion] = useState(0);
  const [e2eeBackupImportInput, setE2eeBackupImportInput] = useState<string>('');
  const [e2eeVaultPassphrase, setE2eeVaultPassphrase] = useState<string>('');
  const [showE2eeVaultPass, setShowE2eeVaultPass] = useState<boolean>(false);
  const [e2eeVaultBusy, setE2eeVaultBusy] = useState<boolean>(false);
  const [isMandatoryE2eeModalOpen, setIsMandatoryE2eeModalOpen] = useState<boolean>(false);

  const e2eeAutoSyncedUserRef = useRef<string>('');
  const recordedPeerPubsRef = useRef<Map<string, string>>(new Map());
  const lastPushKeyringSigRef = useRef<string>('');

  useEffect(() => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !hasActiveFirebaseOwnership || !myE2eeKeyPair?.pubB64) {
      if (!loginUser?.id) {
        setE2eeCloudVault(null);
        setE2eeCloudVaultChecked(false);
        setE2eeAutoSyncStatus('idle');
        e2eeAutoSyncedUserRef.current = '';
      }
      return;
    }
    const syncKey = `${loginUser.id}:${currentUser.uid}:${myE2eeKeyPair.pubB64}`;
    if (e2eeAutoSyncedUserRef.current === syncKey) return;

    let cancelled = false;
    setE2eeAutoSyncStatus('syncing');

    const runVaultCheck = async (attempt = 0) => {
      try {
        const vaultRef = getDocRef('e2ee_key_vaults', loginUser.id);
        let snap: any = await fb.getDocFromServer(vaultRef).catch(() => null);
        if (!snap) {
          snap = await fb.getDoc(vaultRef);
        }
        if (cancelled) return;

        if (snap && snap.exists && snap.exists()) {
          const vaultData = snap.data() as E2eeKeyVaultRecord;
          if (vaultData && vaultData.ciphertextB64) {
            setE2eeCloudVault(vaultData);
            const vaultSig = `${vaultData.updatedAt || 0}:${vaultData.pubB64 || ''}:${String(vaultData.ciphertextB64).slice(0, 12)}`;
            const legacyCacheKey = `wase_vault_legacy_chk_${loginUser.id}`;
            const cachedCheck = safeStorage.getItem(legacyCacheKey);

            if (cachedCheck === vaultSig && vaultData.pubB64 === myE2eeKeyPair.pubB64) {
              setE2eeAutoSyncStatus('zero_knowledge_synced');
              e2eeAutoSyncedUserRef.current = syncKey;
              if (!cancelled) setE2eeCloudVaultChecked(true);
              return;
            }

            const legacyPass = await deriveLegacyAutoVaultPassphrase(loginUser.id);
            const legacyDec = await decryptKeyVaultFromCloud({
              userId: loginUser.id,
              vault: vaultData,
              passphrase: legacyPass,
            });
            if (cancelled) return;

            if (legacyDec.ok && legacyDec.keyPair) {
              myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
              setE2eeKeyHistoryVersion((v) => v + 1);
              if (vaultData.pubB64 && vaultData.pubB64 !== myE2eeKeyPair.pubB64) {
                clearE2eeRuntimeCaches();
                setMyE2eeKeyPair(legacyDec.keyPair);
                if (legacyDec.roomKeys) setPrivateRoomE2eeKeys(legacyDec.roomKeys);
                setDecryptedMessages({});
                e2eePubSyncedRef.current = '';
              } else if (legacyDec.roomKeys) {
                clearE2eeRuntimeCaches();
                setPrivateRoomE2eeKeys(legacyDec.roomKeys);
              }
              setE2eeAutoSyncStatus('legacy_auto_detected');
              e2eeAutoSyncedUserRef.current = `${loginUser.id}:${currentUser.uid}:${legacyDec.keyPair.pubB64}`;
            } else {
              try {
                safeStorage.setItem(legacyCacheKey, vaultSig);
              } catch {}
              if (vaultData.pubB64 && vaultData.pubB64 === myE2eeKeyPair.pubB64) {
                setE2eeAutoSyncStatus('zero_knowledge_synced');
              } else {
                setE2eeAutoSyncStatus('needs_passphrase');
              }
              e2eeAutoSyncedUserRef.current = syncKey;
            }
            if (!cancelled) setE2eeCloudVaultChecked(true);
            return;
          }
        }

        setE2eeCloudVault(null);
        if (!cancelled) {
          setE2eeAutoSyncStatus('local_only');
          setE2eeCloudVaultChecked(true);
          e2eeAutoSyncedUserRef.current = syncKey;
        }
      } catch (err: any) {
        if (cancelled) return;
        const msg = String(err?.code || err?.message || '');
        const isPerm = msg.includes('permission');
        if (!isPerm && attempt < 1) {
          setTimeout(() => {
            if (!cancelled) void runVaultCheck(attempt + 1);
          }, 900);
          return;
        }
        setE2eeAutoSyncStatus(isPerm ? 'rules_pending' : 'local_only');
        setE2eeCloudVaultChecked(true);
        if (!isPerm) e2eeAutoSyncedUserRef.current = syncKey;
      }
    };

    const delayTimer = setTimeout(() => {
      if (!cancelled) void runVaultCheck(0);
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(delayTimer);
    };
  }, [isDbReady, loginUser?.id, currentUser?.uid, hasActiveFirebaseOwnership, myE2eeKeyPair?.pubB64]);

  useEffect(() => {
    if (isDbReady && loginUser?.id && e2eeCloudVaultChecked && e2eeAutoSyncStatus === 'local_only') {
      const seen = safeStorage.getItem('wase_mandatory_e2ee_seen_' + loginUser.id);
      if (!seen) {
        setIsMandatoryE2eeModalOpen(true);
      }
    }
  }, [isDbReady, loginUser?.id, e2eeCloudVaultChecked, e2eeAutoSyncStatus]);

  const localHistoryPubSig = myE2eeKeyPairHistoryRef.current
    .filter((h) => h && !h.ephemeral && h.pubB64)
    .map((h) => h.pubB64)
    .join(',');
  const remoteUserPubSig = extractUserE2eePubKeyList(dbUsers?.[loginUser?.id]).join(',');

  useEffect(() => {
    if (!isDbReady || !loginUser?.id || !hasActiveFirebaseOwnership || !myE2eeKeyPair?.pubB64) return;
    if (!e2eeCloudVaultChecked) return;
    if (myE2eeKeyPair.ephemeral || myE2eeKeyPair.vaultUnsealFailed) return;
    if (['syncing', 'idle', 'rules_pending', 'needs_passphrase'].includes(e2eeAutoSyncStatus)) return;
    if (e2eeCloudVault && e2eeCloudVault.pubB64 && e2eeCloudVault.pubB64 !== myE2eeKeyPair.pubB64) {
      return;
    }
    const remoteUser = dbUsersRef.current?.[loginUser.id];
    const existingRemotePub = extractUserE2eePubKey(remoteUser);
    const remoteHistory = extractUserE2eePubKeyList(remoteUser);
    const localHistPubs = myE2eeKeyPairHistoryRef.current
      .filter((h) => h && !h.ephemeral && h.pubB64)
      .map((h) => h.pubB64);
    const needsSync =
      existingRemotePub !== myE2eeKeyPair.pubB64 ||
      !remoteHistory.includes(myE2eeKeyPair.pubB64) ||
      localHistPubs.some((p) => !remoteHistory.includes(p));

    const syncToken = `${loginUser.id}:${myE2eeKeyPair.pubB64}:${existingRemotePub}:${remoteHistory.join(',')}:${localHistPubs.join(',')}`;
    if (!needsSync) {
      e2eePubSyncedRef.current = syncToken;
      return;
    }
    if (e2eePubSyncedRef.current === syncToken) return;
    e2eePubSyncedRef.current = syncToken;

    let cancelled = false;
    (async () => {
      try {
        const userDocRef = getDocRef('users', loginUser.id);
        const serverSnap: any = await fb.getDocFromServer(userDocRef).catch(() => null);
        if (cancelled) return;
        const freshRemoteData =
          serverSnap && serverSnap.exists?.() ? serverSnap.data() : dbUsersRef.current?.[loginUser.id];
        const mergedPubHistory = Array.from(
          new Set([myE2eeKeyPair.pubB64, ...localHistPubs, ...extractUserE2eePubKeyList(freshRemoteData)])
        ).slice(0, 8);
        await fb.upd(userDocRef, {
          e2eePubKey: myE2eeKeyPair.pubB64,
          e2eePubHistory: mergedPubHistory,
          e2eeUpdatedAt: Date.now(),
        });
      } catch (err: any) {
        console.warn('E2EE public key sync warning:', err);
        e2eePubSyncedRef.current = '';
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isDbReady,
    loginUser?.id,
    hasActiveFirebaseOwnership,
    myE2eeKeyPair?.pubB64,
    myE2eeKeyPair?.ephemeral,
    myE2eeKeyPair?.vaultUnsealFailed,
    e2eeKeyHistoryVersion,
    e2eeCloudVaultChecked,
    e2eeCloudVault?.pubB64,
    e2eeAutoSyncStatus,
    remoteUserPubSig,
    localHistoryPubSig,
  ]);

  const currentRoomE2eeState = useMemo(() => {
    if (!loginUser?.id || !isE2eeSupported()) {
      return {
        supported: false,
        eligible: false,
        active: false,
        mode: 'none' as 'none' | 'dm' | 'private',
        peerId: '',
        peerPubKey: '',
        statusText: '',
      };
    }
    if (room.startsWith('dm_')) {
      const peerId = resolveDmPeerId(room, loginUser.id);
      const peerPubKey = peerId ? extractUserE2eePubKey(dbUsers?.[peerId]) : '';
      const needsRestore = e2eeAutoSyncStatus === 'needs_passphrase';
      const active = Boolean(myE2eeKeyPair?.pubB64 && peerPubKey && !needsRestore);
      return {
        supported: true,
        eligible: true,
        active,
        mode: 'dm' as const,
        peerId,
        peerPubKey,
        statusText: needsRestore
          ? '別端末でバックアップしたE2EE秘密鍵が未復元です。「鍵を復元」からパスフレーズを入力すると過去のDMを復号でき、安全な暗号化通信が再開されます。'
          : active
          ? 'ECDH P-256 + AES-256-GCM でゼロ知識暗号化中。秘密鍵は端末内のみにあり、ソースコードやサーバーからは一切解読できません。'
          : '相手がオンラインになると公開鍵が自動交換され、ゼロ知識E2EE（ECDH + AES-256-GCM）が開始されます。（待機中の送信はサーバー保存のみ）',
      };
    }
    if (room.startsWith('pri_') && room !== 'private_rooms') {
      const hasCustomKey = Boolean(privateRoomE2eeKeys[room]?.trim());
      return {
        supported: true,
        eligible: true,
        active: hasCustomKey,
        mode: 'private' as const,
        peerId: '',
        peerPubKey: '',
        statusText: hasCustomKey
          ? 'このプライベートルームは独自の合言葉鍵（PBKDF2 + AES-256-GCM）でゼロ知識暗号化されています。サーバーやソースコードからは一切解読できません。'
          : 'ルーム暗号化鍵（合言葉）が未設定です。共有の合言葉を設定するとゼロ知識E2EE（AES-256-GCM）が有効になります。',
      };
    }
    return {
      supported: true,
      eligible: false,
      active: false,
      mode: 'none' as const,
      peerId: '',
      peerPubKey: '',
      statusText: '公開ルーム・スレッドは誰でも閲覧できる公開スペースのため、E2EE対象外です（通信とDB難読化で保護されています）。',
    };
  }, [room, loginUser?.id, dbUsers, myE2eeKeyPair?.pubB64, privateRoomE2eeKeys, e2eeAutoSyncStatus]);

  useEffect(() => {
    let cancelled = false;
    if (
      currentRoomE2eeState.mode === 'dm' &&
      currentRoomE2eeState.active &&
      myE2eeKeyPair?.pubB64 &&
      currentRoomE2eeState.peerPubKey
    ) {
      computeSafetyFingerprint(myE2eeKeyPair.pubB64, currentRoomE2eeState.peerPubKey, room).then((fp) => {
        if (!cancelled) setCurrentRoomSafetyNumber(fp);
      });
    } else {
      setCurrentRoomSafetyNumber('');
    }
    return () => {
      cancelled = true;
    };
  }, [room, currentRoomE2eeState.mode, currentRoomE2eeState.active, myE2eeKeyPair?.pubB64, currentRoomE2eeState.peerPubKey]);

  const safetyQrBetaEnabled = isBetaFeatureEnabled('safety_qr_verify');
  const currentPeerTrust = useMemo<{
    status: PeerKeyTrustStatus;
    keyChangedFromVerified: boolean;
    keyChangedFromObserved: boolean;
    verification: PeerSafetyVerificationRecord | null;
  }>(() => {
    if (
      !safetyQrBetaEnabled ||
      !loginUser?.id ||
      currentRoomE2eeState.mode !== 'dm' ||
      !currentRoomE2eeState.peerId ||
      !currentRoomE2eeState.peerPubKey
    ) {
      return {
        status: 'none',
        keyChangedFromVerified: false,
        keyChangedFromObserved: false,
        verification: null,
      };
    }
    const verification = loadPeerSafetyVerification(loginUser.id, currentRoomE2eeState.peerId);
    const observed = loadPeerObservedPubKeys(loginUser.id, currentRoomE2eeState.peerId);
    const evaluated = evaluatePeerKeyTrust({
      currentPeerPubKey: currentRoomE2eeState.peerPubKey,
      observedPubKeys: observed,
      verification,
    });
    return { ...evaluated, verification };
  }, [
    safetyQrBetaEnabled,
    loginUser?.id,
    currentRoomE2eeState.mode,
    currentRoomE2eeState.peerId,
    currentRoomE2eeState.peerPubKey,
    safetyVerifyVersion,
  ]);

  const markPeerSafetyVerified = () => {
    if (
      !loginUser?.id ||
      currentRoomE2eeState.mode !== 'dm' ||
      !currentRoomE2eeState.peerId ||
      !currentRoomE2eeState.peerPubKey ||
      !currentRoomSafetyNumber
    ) {
      return;
    }
    savePeerSafetyVerification(loginUser.id, {
      peerId: currentRoomE2eeState.peerId,
      roomId: room,
      peerPubKey: currentRoomE2eeState.peerPubKey,
      safetyNumber: currentRoomSafetyNumber,
      verifiedAt: Date.now(),
    });
    setSafetyVerifyVersion((v) => v + 1);
    showToast('安全番号を検証済みとして記録しました');
  };

  const clearPeerSafetyVerified = () => {
    if (!loginUser?.id || !currentRoomE2eeState.peerId) return;
    clearPeerSafetyVerification(loginUser.id, currentRoomE2eeState.peerId);
    setSafetyVerifyVersion((v) => v + 1);
    showToast('安全番号の検証済み状態を解除しました');
  };

  const getAllPeerPubKeys = (peerId: string): string[] => {
    if (!peerId || !loginUser?.id) return [];
    const fromDb = extractUserE2eePubKeyList(dbUsers?.[peerId]);
    const fromObs = loadPeerObservedPubKeys(loginUser.id, peerId);
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const k of [...fromDb, ...fromObs]) {
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(k);
      }
    }
    return merged.slice(0, 8);
  };

  useEffect(() => {
    if (!loginUser?.id || !dbUsers) {
      recordedPeerPubsRef.current.clear();
      return;
    }
    const peerIds = new Set<string>();
    if (room.startsWith('dm_')) {
      const p = resolveDmPeerId(room, loginUser.id);
      if (p) peerIds.add(p);
    }
    allMessages.forEach((m) => {
      if (typeof m?.roomId === 'string' && m.roomId.startsWith('dm_')) {
        const p = resolveDmPeerId(m.roomId, loginUser.id, m.participants);
        if (p) peerIds.add(p);
      }
    });
    peerIds.forEach((pid) => {
      const pubs = extractUserE2eePubKeyList(dbUsers[pid]);
      if (pubs.length === 0) return;
      const cacheKey = `${loginUser.id}:${pid}`;
      const pubSig = pubs.join(',');
      if (recordedPeerPubsRef.current.get(cacheKey) === pubSig) return;
      recordedPeerPubsRef.current.set(cacheKey, pubSig);
      recordPeerObservedPubKey(loginUser.id, pid, pubs);
    });
  }, [loginUser?.id, dbUsers, room, allMessages]);

  const dmPeerKeysSignature = useMemo(() => {
    if (!loginUser?.id) return '';
    const peerIds = new Set<string>();
    if (room.startsWith('dm_')) {
      const p = resolveDmPeerId(room, loginUser.id);
      if (p) peerIds.add(p);
    }
    allMessages.forEach((m) => {
      if (typeof m?.roomId === 'string' && m.roomId.startsWith('dm_')) {
        const p = resolveDmPeerId(m.roomId, loginUser.id, m.participants);
        if (p) peerIds.add(p);
      }
    });
    return Array.from(peerIds)
      .sort()
      .map((pid) => `${pid}:${getAllPeerPubKeys(pid).join(',')}`)
      .join('|');
  }, [loginUser?.id, room, allMessages, dbUsers]);

  const deriveAesKeyForRoom = async (targetRoomId: string, participants?: string[]): Promise<CryptoKey | null> => {
    if (!loginUser?.id || !isE2eeSupported() || !targetRoomId) return null;
    if (targetRoomId.startsWith('dm_')) {
      if (
        e2eeAutoSyncStatus === 'needs_passphrase' ||
        myE2eeKeyPair?.ephemeral ||
        (e2eeCloudVault?.pubB64 && myE2eeKeyPair?.pubB64 && e2eeCloudVault.pubB64 !== myE2eeKeyPair.pubB64)
      ) {
        return null;
      }
      if (myE2eeKeyPair) {
        const peerId = resolveDmPeerId(targetRoomId, loginUser.id, participants);
        const peerPubKey = peerId ? extractUserE2eePubKey(dbUsers?.[peerId]) : '';
        if (peerPubKey) {
          return deriveDmAesKey(myE2eeKeyPair, peerPubKey, targetRoomId);
        }
      }
      return null;
    }
    if (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms') {
      const secret = privateRoomE2eeKeys[targetRoomId]?.trim();
      if (secret) {
        return derivePrivateRoomAesKey(targetRoomId, secret);
      }
      return null;
    }
    return deriveSharedScopeAesKey(`room:${targetRoomId}`);
  };

  const deriveLegacyFallbackKeyForRoom = async (targetRoomId: string): Promise<CryptoKey | null> => {
    if (!isE2eeSupported() || !targetRoomId) return null;
    if (targetRoomId.startsWith('dm_')) {
      return deriveSharedScopeAesKey(`dm_fallback:${targetRoomId}`);
    }
    if (targetRoomId.startsWith('pri_') && targetRoomId !== 'private_rooms') {
      return deriveSharedScopeAesKey(`pri:${targetRoomId}`);
    }
    return null;
  };

  const getCandidateDmAesKeys = async (targetRoomId: string, participants?: string[]): Promise<CryptoKey[]> => {
    if (!loginUser?.id || !isE2eeSupported() || !targetRoomId.startsWith('dm_')) return [];
    const peerId = resolveDmPeerId(targetRoomId, loginUser.id, participants);
    const peerPubKeys = peerId ? getAllPeerPubKeys(peerId) : [];
    if (peerPubKeys.length === 0) return [];
    const candidatePairs: StoredE2eeKeyPair[] = [];
    const seenPubs = new Set<string>();
    const addPair = (kp?: StoredE2eeKeyPair | null) => {
      if (kp?.pubB64 && kp?.privJwk && !seenPubs.has(kp.pubB64)) {
        seenPubs.add(kp.pubB64);
        candidatePairs.push(kp);
      }
    };
    addPair(myE2eeKeyPair);
    myE2eeKeyPairHistoryRef.current.forEach(addPair);
    const keys: CryptoKey[] = [];
    for (const kp of candidatePairs) {
      for (const peerPub of peerPubKeys) {
        const derived = await deriveDmAesKey(kp, peerPub, targetRoomId);
        if (derived) keys.push(derived);
      }
    }
    return keys;
  };

  const decryptRoomTextWithCompat = async (
    targetRoomId: string,
    cipherText: string,
    participants?: string[]
  ): Promise<{ text: string | null; legacyWeak: boolean }> => {
    if (!isE2eeText(cipherText)) return { text: cipherText, legacyWeak: false };
    if (targetRoomId.startsWith('dm_')) {
      const candidateKeys = await getCandidateDmAesKeys(targetRoomId, participants);
      for (const k of candidateKeys) {
        const dec = await decryptE2eeText(k, cipherText, targetRoomId);
        if (dec !== null) return { text: dec, legacyWeak: false };
      }
    } else {
      const primaryKey = await deriveAesKeyForRoom(targetRoomId, participants);
      if (primaryKey) {
        const dec = await decryptE2eeText(primaryKey, cipherText, targetRoomId);
        if (dec !== null) return { text: dec, legacyWeak: false };
      }
    }
    const legacyKey = await deriveLegacyFallbackKeyForRoom(targetRoomId);
    if (legacyKey) {
      const decLegacy = await decryptE2eeText(legacyKey, cipherText, targetRoomId);
      if (decLegacy !== null) return { text: decLegacy, legacyWeak: true };
    }
    return { text: null, legacyWeak: false };
  };

  const decryptRoomImageWithCompat = async (
    targetRoomId: string,
    cipherImg: string,
    participants?: string[]
  ): Promise<{ img: string | null; legacyWeak: boolean }> => {
    if (!isE2eeImage(cipherImg)) return { img: cipherImg, legacyWeak: false };
    if (targetRoomId.startsWith('dm_')) {
      const candidateKeys = await getCandidateDmAesKeys(targetRoomId, participants);
      for (const k of candidateKeys) {
        const dec = await decryptE2eeImage(k, cipherImg, targetRoomId);
        if (dec !== null) return { img: dec, legacyWeak: false };
      }
    } else {
      const primaryKey = await deriveAesKeyForRoom(targetRoomId, participants);
      if (primaryKey) {
        const dec = await decryptE2eeImage(primaryKey, cipherImg, targetRoomId);
        if (dec !== null) return { img: dec, legacyWeak: false };
      }
    }
    const legacyKey = await deriveLegacyFallbackKeyForRoom(targetRoomId);
    if (legacyKey) {
      const decLegacy = await decryptE2eeImage(legacyKey, cipherImg, targetRoomId);
      if (decLegacy !== null) return { img: decLegacy, legacyWeak: true };
    }
    return { img: null, legacyWeak: false };
  };

  const e2eePushDecryptBetaEnabled = isBetaFeatureEnabled('e2ee_push_decrypt');

  const pushKeyringSyncPlan = useMemo(() => {
    if (!e2eePushDecryptBetaEnabled || !loginUser?.id || !bootTier2Ready) {
      return null;
    }
    const priEntries = Object.entries(privateRoomE2eeKeys || {})
      .filter(([rid, secret]) => rid.startsWith('pri_') && rid !== 'private_rooms' && typeof secret === 'string' && secret.trim())
      .sort(([a], [b]) => a.localeCompare(b));

    const canSyncDm =
      e2eeAutoSyncStatus !== 'needs_passphrase' &&
      !myE2eeKeyPair?.ephemeral &&
      Boolean(myE2eeKeyPair?.privJwk);

    const dmPeers: Array<{ peerId: string; dmRoomId: string; participants?: string[] }> = [];
    if (canSyncDm) {
      const seenPeers = new Set<string>();
      const dmRoomMap = new Map<string, string[] | undefined>();
      for (const m of allMessages || []) {
        if (!m?.roomId || typeof m.roomId !== 'string' || !m.roomId.startsWith('dm_')) continue;
        const peer = resolveDmPeerId(m.roomId, loginUser.id, m.participants);
        if (peer && peer !== loginUser.id) {
          if (!seenPeers.has(peer)) {
            seenPeers.add(peer);
            dmRoomMap.set(peer, Array.isArray(m.participants) ? m.participants : undefined);
          }
        }
      }
      for (const uid of Object.keys(dbUsers || {})) {
        if (seenPeers.size >= 40) break;
        if (!uid || uid === loginUser.id || seenPeers.has(uid)) continue;
        if (extractUserE2eePubKey(dbUsers[uid])) {
          seenPeers.add(uid);
        }
      }
      Array.from(seenPeers)
        .sort()
        .slice(0, 40)
        .forEach((peerId) => {
          const dmRoomId = `dm_${[loginUser.id, peerId].sort().join('_')}`;
          dmPeers.push({ peerId, dmRoomId, participants: dmRoomMap.get(peerId) });
        });
    }

    const priSig = priEntries.map(([rid, sec]) => `${rid}:${sec.length}`).join(',');
    const dmSig = dmPeers.map((d) => `${d.peerId}:${extractUserE2eePubKeyList(dbUsers?.[d.peerId]).join(',')}`).join('|');
    const sig = `${loginUser.id}|${myE2eeKeyPair?.pubB64 || ''}|${e2eeKeyHistoryVersion}|${e2eeAutoSyncStatus}|${priSig}|${dmSig}`;

    return { priEntries, canSyncDm, dmPeers, sig };
  }, [
    e2eePushDecryptBetaEnabled,
    bootTier2Ready,
    loginUser?.id,
    privateRoomE2eeKeys,
    e2eeAutoSyncStatus,
    myE2eeKeyPair?.ephemeral,
    myE2eeKeyPair?.pubB64,
    myE2eeKeyPair?.privJwk,
    e2eeKeyHistoryVersion,
    allMessages,
    dbUsers,
  ]);

  useEffect(() => {
    if (!isE2eeSupported()) return;
    if (!loginUser?.id || !e2eePushDecryptBetaEnabled) {
      lastPushKeyringSigRef.current = '';
      let alreadyCleared = false;
      try {
        alreadyCleared = safeStorage.getItem(PUSH_KEYS_POPULATED_KEY) === '0';
      } catch {}
      if (!alreadyCleared) {
        void clearPushRoomCryptoKeys().then((ok) => {
          if (ok) {
            try {
              safeStorage.setItem(PUSH_KEYS_POPULATED_KEY, '0');
            } catch {}
          }
        });
      }
      return;
    }
    if (!pushKeyringSyncPlan) return;
    if (lastPushKeyringSigRef.current === pushKeyringSyncPlan.sig) return;

    let cancelled = false;
    let cancelIdle: (() => void) | null = null;
    const timer = setTimeout(() => {
      cancelIdle = scheduleIdleTask(() => {
        if (cancelled) return;
        void (async () => {
          const batchEntries: Array<{ roomId: string; keys: CryptoKey[] }> = [];
          for (const [rid, secret] of pushKeyringSyncPlan.priEntries) {
            if (cancelled) return;
            const key = await derivePrivateRoomAesKey(rid, secret);
            if (key) {
              batchEntries.push({ roomId: rid, keys: [key] });
            }
            await yieldToMain();
          }

          if (pushKeyringSyncPlan.canSyncDm) {
            let processed = 0;
            for (const target of pushKeyringSyncPlan.dmPeers) {
              if (cancelled) return;
              const candidateKeys = await getCandidateDmAesKeys(target.dmRoomId, target.participants);
              if (candidateKeys.length > 0) {
                batchEntries.push({ roomId: target.dmRoomId, keys: candidateKeys });
              }
              processed++;
              if (processed % 3 === 0) {
                await yieldToMain();
              }
            }
          }

          if (cancelled) return;
          if (batchEntries.length > 0) {
            const savedCount = await savePushRoomCryptoKeysBatch(batchEntries);
            if (savedCount > 0) {
              try {
                safeStorage.setItem(PUSH_KEYS_POPULATED_KEY, '1');
              } catch {}
            }
          }
          lastPushKeyringSigRef.current = pushKeyringSyncPlan.sig;
        })();
      }, 2500);
    }, 1800);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (cancelIdle) cancelIdle();
    };
  }, [loginUser?.id, e2eePushDecryptBetaEnabled, pushKeyringSyncPlan]);

  useEffect(() => {
    if (!loginUser?.id || !isE2eeSupported()) return;
    const baseTargets = allMessages.filter((m) => m && m.id && (isE2eeText(m.t) || isE2eeImage(m.img)));
    if (baseTargets.length === 0) return;

    const prioritizedTargets = !bootTier2Ready
      ? baseTargets.filter((m) => m.roomId === room)
      : [...baseTargets].sort((a, b) => {
          const aCur = a.roomId === room ? 0 : 1;
          const bCur = b.roomId === room ? 0 : 1;
          return aCur - bCur;
        });
    if (prioritizedTargets.length === 0) return;

    const isDmVaultSettled =
      e2eeCloudVaultChecked &&
      !myE2eeKeyPair?.ephemeral &&
      !myE2eeKeyPair?.vaultUnsealFailed &&
      e2eeAutoSyncStatus !== 'syncing' &&
      e2eeAutoSyncStatus !== 'idle' &&
      e2eeAutoSyncStatus !== 'rules_pending' &&
      e2eeAutoSyncStatus !== 'needs_passphrase';

    const peerPubsCache = new Map<string, string[]>();
    const getCachedPeerPubKeys = (peerId: string): string[] => {
      if (!peerId) return [];
      const cached = peerPubsCache.get(peerId);
      if (cached) return cached;
      const pubs = getAllPeerPubKeys(peerId);
      peerPubsCache.set(peerId, pubs);
      return pubs;
    };

    let cancelled = false;
    (async () => {
      let pendingBatch: Record<
        string,
        { t?: string; img?: string; failed?: boolean; legacyWeak?: boolean; cipherSig?: string }
      > = {};
      let pendingCount = 0;
      let flushedCurrentRoom = false;
      let opsSinceYield = 0;

      const flushBatch = () => {
        if (pendingCount === 0) return;
        const snapshot = pendingBatch;
        pendingBatch = {};
        pendingCount = 0;
        setDecryptedMessages((prev) => ({ ...prev, ...snapshot }));
      };

      for (const m of prioritizedTargets) {
        if (cancelled) break;
        const rid = String(m.roomId || '');
        if (!flushedCurrentRoom && rid !== room && pendingCount > 0) {
          flushedCurrentRoom = true;
          flushBatch();
          await yieldToMain();
          opsSinceYield = 0;
        }

        const cipherSig = `${String(m.t || '').slice(0, 40)}:${String(m.t || '').length}:${String(m.img || '').slice(0, 32)}:${String(m.img || '').length}:${m.editedAt || 0}`;
        const existing = decryptedMessagesRef.current[m.id];
        if (existing && !existing.failed && existing.cipherSig === cipherSig) continue;

        let keysReady = true;
        if (rid.startsWith('dm_')) {
          const peerId = resolveDmPeerId(rid, loginUser.id, m.participants);
          const peerPubs = peerId ? getCachedPeerPubKeys(peerId) : [];
          keysReady = Boolean(isDmVaultSettled && myE2eeKeyPair && peerPubs.length > 0);
        } else if (rid.startsWith('pri_') && rid !== 'private_rooms') {
          keysReady = Boolean(privateRoomE2eeKeys[rid]?.trim() && e2eeAutoSyncStatus !== 'syncing');
        }

        let plainText: string | undefined = undefined;
        let plainImg: string | undefined = undefined;
        let failed = false;
        let legacyWeak = false;

        if (isE2eeText(m.t)) {
          const decRes = await decryptRoomTextWithCompat(rid, m.t, m.participants);
          if (decRes.text !== null) {
            plainText = decRes.text;
            if (decRes.legacyWeak) legacyWeak = true;
          } else if (keysReady) {
            failed = true;
          } else {
            continue;
          }
        }
        if (isE2eeImage(m.img)) {
          const decImgRes = await decryptRoomImageWithCompat(rid, m.img, m.participants);
          if (decImgRes.img !== null) {
            plainImg = decImgRes.img;
            if (decImgRes.legacyWeak) legacyWeak = true;
          } else if (keysReady) {
            failed = true;
          } else {
            continue;
          }
        }
        if (!failed || !existing?.failed) {
          pendingBatch[m.id] = { t: plainText, img: plainImg, failed, legacyWeak, cipherSig };
          pendingCount++;
          if (pendingCount >= 12) {
            flushBatch();
          }
        }
        opsSinceYield++;
        if (opsSinceYield >= 6) {
          opsSinceYield = 0;
          await yieldToMain();
        }
      }
      if (!cancelled) {
        flushBatch();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    allMessages,
    loginUser?.id,
    myE2eeKeyPair?.pubB64,
    myE2eeKeyPair?.ephemeral,
    myE2eeKeyPair?.vaultUnsealFailed,
    e2eeKeyHistoryVersion,
    privateRoomE2eeKeys,
    dmPeerKeysSignature,
    e2eeAutoSyncStatus,
    e2eeCloudVaultChecked,
    room,
    bootTier2Ready,
  ]);

  const handleSavePrivateRoomE2eeKey = (targetRoomId: string, secret: string | null) => {
    if (!loginUser?.id) return;
    const nextMap = savePrivateRoomE2eeKey(loginUser.id, targetRoomId, secret);
    clearE2eeRuntimeCaches();
    setPrivateRoomE2eeKeys(nextMap);
    setDecryptedMessages((prev) => {
      const next = { ...prev };
      allMessages.forEach((m) => {
        if (m?.roomId === targetRoomId) delete next[m.id];
      });
      return next;
    });
    if (secret && e2eeAutoSyncStatus === 'zero_knowledge_synced') {
      showToast('🔒 合言葉を設定しました（他端末へ同期するには設定の「ゼロ知識バックアップ」を更新してください）');
    } else {
      showToast(
        secret ? '🔒 プライベートルームのゼロ知識E2EEを有効にしました' : 'プライベートルームの暗号化鍵を解除しました'
      );
    }
  };

  const handleCopyE2eeText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`📋 ${label}をコピーしました`);
    } catch {
      showToast(`⚠️ コピーに失敗しました`);
    }
  };

  const handleExportE2eeBackup = async () => {
    if (!loginUser?.id) return;
    const code = exportUserE2eeBackup(loginUser.id);
    if (!code) {
      showToast('⚠️ E2EE鍵がまだ生成されていません');
      return;
    }
    await handleCopyE2eeText(code, 'E2EE鍵バックアップコード');
  };

  const handleImportE2eeBackup = async () => {
    if (!loginUser?.id || !e2eeBackupImportInput.trim()) return;
    const res = await importUserE2eeBackup(loginUser.id, e2eeBackupImportInput);
    if (!res.ok) {
      showToast(`⚠️ ${res.error || '復元に失敗しました'}`);
      return;
    }
    clearE2eeRuntimeCaches();
    const freshKp = await getOrCreateUserE2eeKeyPair(loginUser.id);
    myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
    setE2eeKeyHistoryVersion((v) => v + 1);
    setMyE2eeKeyPair(freshKp);
    setDecryptedMessages({});
    setE2eeBackupImportInput('');
    e2eePubSyncedRef.current = '';
    showToast('🔐 E2EE秘密鍵を復元しました！暗号化メッセージを再復号します');
  };

  const handleBackupKeyVaultToCloud = async () => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !myE2eeKeyPair) {
      showToast('⚠️ ログイン状態またはE2EE鍵の準備が完了していません');
      return;
    }
    if (e2eeVaultPassphrase.trim().length < 8) {
      showToast('⚠️ バックアップ用パスフレーズは8文字以上で入力してください');
      return;
    }
    setE2eeVaultBusy(true);
    try {
      const enc = await encryptKeyVaultForCloud({
        userId: loginUser.id,
        ownerUid: currentUser.uid,
        keyPair: myE2eeKeyPair,
        roomKeys: privateRoomE2eeKeys,
        keyPairHistory: myE2eeKeyPairHistoryRef.current,
        passphrase: e2eeVaultPassphrase,
      });
      if (!enc.ok || !enc.record) {
        showToast(`⚠️ ${enc.error || '秘密鍵の暗号化に失敗しました'}`);
        return;
      }
      await fb.setDoc(getDocRef('e2ee_key_vaults', loginUser.id), enc.record);
      setE2eeCloudVault(enc.record);
      setE2eeCloudVaultChecked(true);
      setE2eeAutoSyncStatus('zero_knowledge_synced');
      setIsMandatoryE2eeModalOpen(false);
      e2eePubSyncedRef.current = '';
      showToast('🔐 ゼロ知識暗号化でバックアップしました！ソースコードやサーバーからは一切解読できません');
    } catch (err: any) {
      console.warn('Cloud key vault backup error:', err);
      const isPerm = String(err?.code || err?.message || '').includes('permission');
      showToast(
        isPerm
          ? '⚠️ Firestoreルールが未反映のため保存できません（firestore.rulesのデプロイが必要です）'
          : '⚠️ クラウドバックアップの保存に失敗しました'
      );
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const handleRestoreKeyVaultFromCloud = async () => {
    if (!isDbReady || !loginUser?.id) return;
    if (!e2eeVaultPassphrase.trim()) {
      showToast('⚠️ 復元用パスフレーズを入力してください');
      return;
    }
    setE2eeVaultBusy(true);
    try {
      let vaultData = e2eeCloudVault;
      if (!vaultData) {
        const snap = await fb.getDoc(getDocRef('e2ee_key_vaults', loginUser.id));
        if (!snap?.exists?.()) {
          showToast('⚠️ クラウドにバックアップされた秘密鍵が見つかりません');
          return;
        }
        vaultData = snap.data() as E2eeKeyVaultRecord;
        setE2eeCloudVault(vaultData);
      }
      const res = await decryptKeyVaultFromCloud({
        userId: loginUser.id,
        vault: vaultData,
        passphrase: e2eeVaultPassphrase,
      });
      if (!res.ok || !res.keyPair) {
        showToast(`⚠️ ${res.error || '復号に失敗しました'}`);
        return;
      }
      clearE2eeRuntimeCaches();
      myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
      setE2eeKeyHistoryVersion((v) => v + 1);
      setMyE2eeKeyPair(res.keyPair);
      if (res.roomKeys) setPrivateRoomE2eeKeys(res.roomKeys);
      setDecryptedMessages({});
      setE2eeVaultPassphrase('');
      setE2eeAutoSyncStatus('zero_knowledge_synced');
      e2eePubSyncedRef.current = '';
      showToast('🔓 ゼロ知識バックアップから秘密鍵を復元しました！過去の暗号化データを再復号します');
    } catch (err: any) {
      console.warn('Cloud key vault restore error:', err);
      const isPerm = String(err?.code || err?.message || '').includes('permission');
      showToast(
        isPerm
          ? '⚠️ 本人限定ルールによりアクセスが拒否されました（ログイン状態を確認してください）'
          : '⚠️ クラウドからの復元に失敗しました'
      );
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const handleDeleteKeyVaultFromCloud = async () => {
    if (!isDbReady || !loginUser?.id || !e2eeCloudVault) return;
    setE2eeVaultBusy(true);
    try {
      await fb.del(getDocRef('e2ee_key_vaults', loginUser.id));
      setE2eeCloudVault(null);
      setE2eeAutoSyncStatus('local_only');
      e2eeAutoSyncedUserRef.current = '';
      showToast('🗑️ クラウド上の秘密鍵を削除しました（この端末内のみにゼロ知識保管中）');
    } catch (err: any) {
      console.warn('Cloud key vault delete error:', err);
      showToast('⚠️ クラウド上の鍵の削除に失敗しました');
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const handleCheckCloudVaultStatus = async () => {
    if (!isDbReady || !loginUser?.id || !currentUser?.uid || !myE2eeKeyPair) return;
    setE2eeVaultBusy(true);
    setE2eeAutoSyncStatus('syncing');
    try {
      const vaultRef = getDocRef('e2ee_key_vaults', loginUser.id);
      const snap: any = await fb.getDocFromServer(vaultRef).catch(() => fb.getDoc(vaultRef));
      if (snap && snap.exists && snap.exists()) {
        const vaultData = snap.data() as E2eeKeyVaultRecord;
        if (vaultData?.ciphertextB64) {
          setE2eeCloudVault(vaultData);
          const legacyPass = await deriveLegacyAutoVaultPassphrase(loginUser.id);
          const legacyDec = await decryptKeyVaultFromCloud({
            userId: loginUser.id,
            vault: vaultData,
            passphrase: legacyPass,
          });
          if (legacyDec.ok && legacyDec.keyPair) {
            clearE2eeRuntimeCaches();
            myE2eeKeyPairHistoryRef.current = await getUserE2eeKeyPairHistory(loginUser.id);
            setE2eeKeyHistoryVersion((v) => v + 1);
            if (vaultData.pubB64 !== myE2eeKeyPair.pubB64) {
              setMyE2eeKeyPair(legacyDec.keyPair);
              if (legacyDec.roomKeys) setPrivateRoomE2eeKeys(legacyDec.roomKeys);
              setDecryptedMessages({});
              e2eePubSyncedRef.current = '';
            }
            setE2eeAutoSyncStatus('legacy_auto_detected');
            showToast('⚠️ 旧自動同期鍵がクラウドに残っています。削除または独自パスフレーズで再保護してください');
            return;
          }
          if (vaultData.pubB64 === myE2eeKeyPair.pubB64) {
            setE2eeAutoSyncStatus('zero_knowledge_synced');
            showToast('🛡️ 独自パスフレーズによるゼロ知識バックアップが確認できました');
          } else {
            setE2eeAutoSyncStatus('needs_passphrase');
            showToast('🔑 別端末のゼロ知識バックアップが検出されました。下のパスフレーズ欄から復元できます');
          }
          return;
        }
      }
      setE2eeCloudVault(null);
      setE2eeAutoSyncStatus('local_only');
      showToast('🛡️ クラウド上に鍵はありません（秘密鍵はこの端末内のみに安全保管されています）');
    } catch (err: any) {
      const isPerm = String(err?.code || err?.message || '').includes('permission');
      setE2eeAutoSyncStatus(isPerm ? 'rules_pending' : 'local_only');
      showToast(isPerm ? '⚠️ Firestoreルールが未反映のため確認できません' : '⚠️ クラウド状態の再確認に失敗しました');
    } finally {
      setE2eeVaultBusy(false);
    }
  };

  const getDisplayMessageText = (m: any): string => {
    if (!m) return '';
    if (!isE2eeText(m.t)) return String(m.t || '');
    const dec = decryptedMessages[m.id];
    if (dec && typeof dec.t === 'string') return dec.t;
    const rid = String(m.roomId || '');
    if (dec?.failed) {
      return rid.startsWith('pri_')
        ? '🔒 この部屋の合言葉では復号できません（上部「鍵を復元」から合言葉を確認）'
        : '🔒 この端末の鍵では復号できません（設定または上部「鍵を復元」から復元）';
    }
    if (rid.startsWith('dm_') && e2eeAutoSyncStatus === 'needs_passphrase') {
      return '🔑 別端末の鍵を復元すると表示できます（上部「鍵を復元」）';
    }
    if (rid.startsWith('pri_') && !privateRoomE2eeKeys[rid]?.trim()) {
      return '🔒 合言葉（ルーム暗号化鍵）を設定すると表示できます';
    }
    if (rid.startsWith('dm_') || rid.startsWith('pri_')) return '🔒 鍵を待機中...';
    return '🔒 復号中...';
  };

  const getDisplayMessageImage = (m: any): string | null => {
    if (!m || !m.img) return null;
    if (!isE2eeImage(m.img)) return sanitizeImageSrc(m.img);
    const dec = decryptedMessages[m.id];
    if (dec && typeof dec.img === 'string') return sanitizeImageSrc(dec.img);
    return null;
  };

  return {
    currentRoomSafetyNumber,
    currentPeerTrust,
    markPeerSafetyVerified,
    clearPeerSafetyVerified,
    e2eeBackupImportInput,
    setE2eeBackupImportInput,
    e2eeVaultPassphrase,
    setE2eeVaultPassphrase,
    showE2eeVaultPass,
    setShowE2eeVaultPass,
    e2eeVaultBusy,
    isMandatoryE2eeModalOpen,
    setIsMandatoryE2eeModalOpen,
    currentRoomE2eeState,
    deriveAesKeyForRoom,
    decryptRoomTextWithCompat,
    handleSavePrivateRoomE2eeKey,
    handleCopyE2eeText,
    handleExportE2eeBackup,
    handleImportE2eeBackup,
    handleBackupKeyVaultToCloud,
    handleRestoreKeyVaultFromCloud,
    handleDeleteKeyVaultFromCloud,
    handleCheckCloudVaultStatus,
    getDisplayMessageText,
    getDisplayMessageImage,
  };
}
