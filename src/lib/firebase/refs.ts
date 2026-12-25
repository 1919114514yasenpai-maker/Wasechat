import { fb } from '../../firebase/firebase';
import { APP_ID } from '../constants/appDefaults';
import { extractUserE2eePubKey, extractUserE2eePubKeyList } from '../security/e2ee';

export const appId = APP_ID;

export const getColRef = (colName: string) =>
  fb.col(fb.db, 'artifacts', appId, 'public', 'data', colName);

export const getDocRef = (colName: string, docId: string) =>
  fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);

export const getUserSessionsColRef = (userId: string) =>
  fb.col(fb.db, 'artifacts', appId, 'public', 'data', 'users_private', userId, 'sessions');

export const getUserSessionDocRef = (userId: string, sessionId: string) =>
  fb.doc(fb.db, 'artifacts', appId, 'public', 'data', 'users_private', userId, 'sessions', sessionId);

export function sanitizePublicUserRecord(u: any) {
  if (!u || typeof u !== 'object') return u;
  const pubKey = extractUserE2eePubKey(u);
  const pubHistory = extractUserE2eePubKeyList(u);
  const copy = { ...u };
  delete copy.pass;
  delete copy.secretQuestion;
  delete copy.secretAnswer;
  delete copy.masterKey;
  delete copy.email;
  delete copy.pushSubscription;
  delete copy.passkeys;
  delete copy.lastReadTimes;
  delete copy.mutedRooms;
  delete copy.blockedUsers;
  if (pubKey) copy.e2eePubKey = pubKey;
  if (pubHistory.length > 0) copy.e2eePubHistory = pubHistory;
  return copy;
}

export function stripSensitiveUserFields(u: any) {
  if (!u || typeof u !== 'object') return u;
  const copy = { ...u };
  delete copy.pass;
  delete copy.secretQuestion;
  delete copy.secretAnswer;
  delete copy.masterKey;
  return copy;
}
