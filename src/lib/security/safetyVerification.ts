import { safeStorage } from '../storage/storage';

export const SAFETY_VERIFICATION_PREFIX = 'wase_e2ee_verified_v1_';
export const SAFETY_QR_SCHEME = 'wasechat-safety:v1';

export interface PeerSafetyVerificationRecord {
  peerId: string;
  roomId: string;
  peerPubKey: string;
  safetyNumber: string;
  verifiedAt: number;
}

export interface SafetyQrPayload {
  roomId: string;
  safetyNumber: string;
}

export function buildSafetyQrPayload(roomId: string, safetyNumber: string): string {
  const cleanRoom = String(roomId || '').trim();
  const digits = normalizeSafetyDigits(safetyNumber);
  if (!cleanRoom || digits.length !== 12) return '';
  return `${SAFETY_QR_SCHEME}|${cleanRoom}|${digits}`;
}

export function normalizeSafetyDigits(value: string): string {
  return String(value || '').replace(/\D+/g, '').slice(0, 12);
}

export function parseSafetyQrPayload(raw: string): SafetyQrPayload | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed.startsWith(`${SAFETY_QR_SCHEME}|`)) return null;
  const parts = trimmed.split('|');
  if (parts.length !== 3) return null;
  const roomId = parts[1].trim();
  const digits = normalizeSafetyDigits(parts[2]);
  if (!roomId || !roomId.startsWith('dm_') || digits.length !== 12) return null;
  return {
    roomId,
    safetyNumber: `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)}`,
  };
}

export function verifySafetyQrMatch(
  scannedRaw: string,
  expectedRoomId: string,
  expectedSafetyNumber: string
): { ok: boolean; reason: 'match' | 'invalid' | 'room_mismatch' | 'number_mismatch'; scannedNumber?: string } {
  const parsed = parseSafetyQrPayload(scannedRaw);
  if (!parsed) return { ok: false, reason: 'invalid' };
  if (parsed.roomId !== String(expectedRoomId || '').trim()) {
    return { ok: false, reason: 'room_mismatch', scannedNumber: parsed.safetyNumber };
  }
  const expectedDigits = normalizeSafetyDigits(expectedSafetyNumber);
  const scannedDigits = normalizeSafetyDigits(parsed.safetyNumber);
  if (!expectedDigits || expectedDigits.length !== 12 || scannedDigits !== expectedDigits) {
    return { ok: false, reason: 'number_mismatch', scannedNumber: parsed.safetyNumber };
  }
  return { ok: true, reason: 'match', scannedNumber: parsed.safetyNumber };
}

function verificationStorageKey(myUserId: string, peerId: string): string {
  return `${SAFETY_VERIFICATION_PREFIX}${myUserId}:${peerId}`;
}

export function loadPeerSafetyVerification(
  myUserId: string,
  peerId: string
): PeerSafetyVerificationRecord | null {
  if (!myUserId || !peerId) return null;
  try {
    const raw = safeStorage.getItem(verificationStorageKey(myUserId, peerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (
      typeof parsed.peerPubKey !== 'string' ||
      typeof parsed.safetyNumber !== 'string' ||
      typeof parsed.verifiedAt !== 'number'
    ) {
      return null;
    }
    return {
      peerId: String(parsed.peerId || peerId),
      roomId: String(parsed.roomId || ''),
      peerPubKey: parsed.peerPubKey,
      safetyNumber: parsed.safetyNumber,
      verifiedAt: parsed.verifiedAt,
    };
  } catch {
    return null;
  }
}

export function savePeerSafetyVerification(
  myUserId: string,
  record: PeerSafetyVerificationRecord
): void {
  if (!myUserId || !record.peerId || !record.peerPubKey || !record.safetyNumber) return;
  try {
    safeStorage.setItem(verificationStorageKey(myUserId, record.peerId), JSON.stringify(record));
  } catch {}
}

export function clearPeerSafetyVerification(myUserId: string, peerId: string): void {
  if (!myUserId || !peerId) return;
  try {
    safeStorage.removeItem(verificationStorageKey(myUserId, peerId));
  } catch {}
}

export type PeerKeyTrustStatus = 'none' | 'verified' | 'key_changed' | 'unverified';

export function evaluatePeerKeyTrust(params: {
  currentPeerPubKey: string;
  observedPubKeys: string[];
  verification: PeerSafetyVerificationRecord | null;
}): {
  status: PeerKeyTrustStatus;
  keyChangedFromVerified: boolean;
  keyChangedFromObserved: boolean;
} {
  const current = String(params.currentPeerPubKey || '').trim();
  if (!current) {
    return { status: 'none', keyChangedFromVerified: false, keyChangedFromObserved: false };
  }
  const verified = params.verification;
  if (verified && verified.peerPubKey === current) {
    return { status: 'verified', keyChangedFromVerified: false, keyChangedFromObserved: false };
  }
  if (verified && verified.peerPubKey !== current) {
    return { status: 'key_changed', keyChangedFromVerified: true, keyChangedFromObserved: false };
  }
  const observed = Array.isArray(params.observedPubKeys) ? params.observedPubKeys.filter(Boolean) : [];
  if (observed.length > 0 && observed[0] !== current) {
    return { status: 'key_changed', keyChangedFromVerified: false, keyChangedFromObserved: true };
  }
  if (observed.length > 1 && observed.includes(current)) {
    const previousLatest = observed.find((k) => k !== current);
    if (previousLatest) {
      return { status: 'key_changed', keyChangedFromVerified: false, keyChangedFromObserved: true };
    }
  }
  return { status: 'unverified', keyChangedFromVerified: false, keyChangedFromObserved: false };
}
