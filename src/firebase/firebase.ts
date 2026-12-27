import { initializeApp } from "firebase/app";
import { 
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  browserPopupRedirectResolver,
  signInAnonymously, 
  onAuthStateChanged, 
  GoogleAuthProvider, 
  EmailAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signInWithCustomToken,
  signOut, 
  sendPasswordResetEmail,
  sendEmailVerification,
  linkWithPopup,
  linkWithCredential
} from "firebase/auth";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken, type AppCheck } from "firebase/app-check";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, disableNetwork, terminate, collection, doc, setDoc, addDoc, getDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, limit, limitToLast, documentId, getDocFromServer, increment, where, getDocs, deleteField, arrayUnion, runTransaction, serverTimestamp, writeBatch } from "firebase/firestore";
import { getDatabase, ref as rtdbRef, set as rtdbSet, update as rtdbUpdate, get as rtdbGet, remove as rtdbRemove, onValue as rtdbOnValue, onChildAdded as rtdbOnChildAdded, onDisconnect as rtdbOnDisconnect, type Database } from "firebase/database";

declare const __FIREBASE_APPLET_CONFIG__: Record<string, string> | undefined;

const appletConfig: Record<string, string> =
  typeof __FIREBASE_APPLET_CONFIG__ !== "undefined" && __FIREBASE_APPLET_CONFIG__
    ? __FIREBASE_APPLET_CONFIG__
    : {};

const env = (typeof import.meta !== "undefined" ? (import.meta as any).env : undefined) || {};

const isWasechatFirebaseHost =
  typeof window !== "undefined" &&
  /^(wasechat-c6d1f\.web\.app|wasechat-c6d1f\.firebaseapp\.com|wasechat\.abrdns\.com)$/i.test(window.location.hostname);

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || appletConfig.apiKey || "AIzaSyCK8yqjpDPz1J-yRusOWTNOy9Ve9NFj8uI",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || appletConfig.authDomain || "wasechat-c6d1f.firebaseapp.com",
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || "https://wasechat-c6d1f-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: env.VITE_FIREBASE_PROJECT_ID || appletConfig.projectId || "wasechat-c6d1f",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || appletConfig.storageBucket || "wasechat-c6d1f.firebasestorage.app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || appletConfig.messagingSenderId || "492649860873",
  appId: env.VITE_FIREBASE_APP_ID || appletConfig.appId || "1:492649860873:web:9ff9ff0b50d6f5365e8dd8",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || appletConfig.measurementId || "G-DFN78CVS74",
};

const rawDbId = env.VITE_FIREBASE_DATABASE_ID || appletConfig.firestoreDatabaseId;
const targetDatabaseId = !rawDbId || rawDbId === "default" || rawDbId === "(default)" ? "(default)" : rawDbId;

export const app = initializeApp(firebaseConfig);

const APP_CHECK_SITE_KEY =
  env.VITE_FIREBASE_APP_CHECK_SITE_KEY ||
  appletConfig.recaptchaSiteKey ||
  (isWasechatFirebaseHost ? "6LekozQuAAAAAOz7z7fPltG3gqu_alxURko_-E1d" : "");

export const appCheck: AppCheck | null = (() => {
  if (typeof window === "undefined" || !APP_CHECK_SITE_KEY) return null;
  try {
    if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_APP_CHECK_DEBUG === "true") {
      (window as any).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    return initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn("Firebase App Check initialization skipped:", err);
    return null;
  }
})();

export async function getAppCheckToken(): Promise<string> {
  if (!appCheck) return "";
  try {
    const res = await Promise.race([
      getToken(appCheck, false),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    return res?.token || "";
  } catch {
    return "";
  }
}

export const auth = (() => {
  if (typeof window === "undefined") {
    return getAuth(app);
  }
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
})();

export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      },
      targetDatabaseId
    );
  } catch {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      targetDatabaseId
    );
  }
})();

let firestoreTerminationPromise: Promise<void> | null = null;

export async function prepareFirestoreForNavigation(timeoutMs = 350): Promise<void> {
  if (firestoreTerminationPromise) {
    return firestoreTerminationPromise;
  }
  firestoreTerminationPromise = (async () => {
    try {
      await Promise.race([
        (async () => {
          try {
            await disableNetwork(db);
          } catch {}
          try {
            await terminate(db);
          } catch {}
        })(),
        new Promise<void>((resolve) => setTimeout(resolve, Math.max(50, timeoutMs))),
      ]);
    } catch {}
  })();
  return firestoreTerminationPromise;
}

export const rtdb: Database | null = (() => {
  try {
    return getDatabase(app, firebaseConfig.databaseURL);
  } catch (err) {
    console.warn("Firebase Realtime Database initialization skipped:", err);
    return null;
  }
})();

export const rtdbOps = {
  ref: (path: string) => {
    if (!rtdb) throw new Error("Realtime Database is not initialized");
    return rtdbRef(rtdb, path);
  },
  set: async (path: string, data: any) => {
    if (!rtdb) throw new Error("Realtime Database is not initialized");
    return await rtdbSet(rtdbRef(rtdb, path), data);
  },
  update: async (path: string, data: Record<string, any>) => {
    if (!rtdb) throw new Error("Realtime Database is not initialized");
    return await rtdbUpdate(rtdbRef(rtdb, path), data);
  },
  get: async (path: string) => {
    if (!rtdb) throw new Error("Realtime Database is not initialized");
    return await rtdbGet(rtdbRef(rtdb, path));
  },
  remove: async (path: string) => {
    if (!rtdb) return;
    return await rtdbRemove(rtdbRef(rtdb, path));
  },
  onValue: (
    path: string,
    onNext: (snap: any) => void,
    onError?: (err: any) => void
  ) => {
    if (!rtdb) return () => {};
    return rtdbOnValue(rtdbRef(rtdb, path), onNext, onError);
  },
  onChildAdded: (
    path: string,
    onNext: (snap: any) => void,
    onError?: (err: any) => void
  ) => {
    if (!rtdb) return () => {};
    return rtdbOnChildAdded(rtdbRef(rtdb, path), onNext, onError);
  },
  onDisconnectRemove: async (path: string) => {
    if (!rtdb) return;
    try {
      await rtdbOnDisconnect(rtdbRef(rtdb, path)).remove();
    } catch {}
  },
  cancelOnDisconnect: async (path: string) => {
    if (!rtdb) return;
    try {
      await rtdbOnDisconnect(rtdbRef(rtdb, path)).cancel();
    } catch {}
  },
};

export async function testConnection(): Promise<{ ok: boolean; latencyMs: number | null; offline?: boolean }> {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return { ok: true, latencyMs: Math.max(1, Math.round(ended - started)) };
  } catch (error) {
    const errCode = typeof error === 'object' && error !== null && 'code' in error ? String((error as any).code) : '';
    const errMsg = error instanceof Error ? error.message : String(error);
    const isOffline = errMsg.includes('the client is offline') || errCode === 'unavailable';
    if (!isOffline && errCode === 'permission-denied') {
      const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return { ok: true, latencyMs: Math.max(1, Math.round(ended - started)) };
    }
    if (isOffline) {
      console.warn("Firestore client is currently operating in offline-cached mode.");
    }
    return { ok: false, latencyMs: null, offline: isOffline };
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): Error {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.warn('Firestore Warning/Info: ', JSON.stringify(errInfo));
  return new Error(JSON.stringify(errInfo));
}

export const fb = {
  auth,
  db,
  col: collection,
  doc,
  setDoc: async (docRef: any, data: any, options?: any) => {
    try {
      if (options) return await setDoc(docRef, data, options);
      return await setDoc(docRef, data);
    } catch (error) {
      throw handleFirestoreError(error, OperationType.WRITE, docRef.path);
    }
  },
  addDoc: async (colRef: any, data: any) => {
    try {
      return await addDoc(colRef, data);
    } catch (error) {
      throw handleFirestoreError(error, OperationType.CREATE, colRef.path);
    }
  },
  getDoc: async (docRef: any): Promise<any> => {
    try {
      return (await getDoc(docRef)) as any;
    } catch (error) {
      throw handleFirestoreError(error, OperationType.GET, docRef.path);
    }
  },
  getDocFromServer: async (docRef: any): Promise<any> => {
    try {
      return (await getDocFromServer(docRef)) as any;
    } catch (error) {
      throw handleFirestoreError(error, OperationType.GET, docRef.path);
    }
  },
  upd: async (docRef: any, data: any): Promise<any> => {
    try {
      return (await updateDoc(docRef, data)) as any;
    } catch (error) {
      throw handleFirestoreError(error, OperationType.UPDATE, docRef.path);
    }
  },
  del: async (docRef: any): Promise<any> => {
    try {
      return (await deleteDoc(docRef)) as any;
    } catch (error) {
      throw handleFirestoreError(error, OperationType.DELETE, docRef.path);
    }
  },
  onSnap: (ref: any, ...args: any[]) => {
    const onNext = args[0];
    const onError = args[1];
    return onSnapshot(
      ref, 
      onNext, 
      (error) => {
        const formattedErr = handleFirestoreError(error, OperationType.GET, ref.path || 'query');
        if (onError) {
          try {
            onError(formattedErr);
          } catch (e) {
            console.warn("Error inside custom onSnap onError handler:", e);
          }
        }
      }
    );
  },
  signAnon: signInAnonymously,
  onAuth: onAuthStateChanged,
  googleProvider: new GoogleAuthProvider(),
  signInGoogle: async () => {
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      return await signInWithPopup(auth, provider);
    } catch (err: any) {
      console.warn("Google sign-in attempt warning:", err);
      if (err.code === 'auth/popup-blocked' || err.message?.includes('popup') || err.message?.includes('_open') || err.message?.includes('_assert')) {
        const blockedErr = new Error("ブラウザのポップアップがブロックされました。ブラウザの設定でポップアップを許可するか、メールアドレス認証をご利用ください。");
        (blockedErr as any).code = 'auth/popup-blocked';
        throw blockedErr;
      }
      if (err.code === 'auth/popup-closed-by-user') {
        const closedErr = new Error("ログイン画面が閉じられました。");
        (closedErr as any).code = 'auth/popup-closed-by-user';
        throw closedErr;
      }
      throw err;
    }
  },
  signInGoogleRedirect: async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return await signInWithRedirect(auth, provider);
  },
  getGoogleRedirectResult: async () => {
    try {
      return await getRedirectResult(auth);
    } catch (err) {
      console.warn('Google redirect result warning:', err);
      return null;
    }
  },
  linkGoogle: async (user: any) => {
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      return await linkWithPopup(user, provider);
    } catch (err: any) {
      console.warn("Google link attempt warning:", err);
      if (err.code === 'auth/popup-blocked' || err.message?.includes('popup') || err.message?.includes('_open') || err.message?.includes('_assert')) {
        const blockedErr = new Error("ブラウザのポップアップがブロックされました。ブラウザの設定でポップアップを許可するか、メールアドレス連携をご利用ください。");
        (blockedErr as any).code = 'auth/popup-blocked';
        throw blockedErr;
      }
      if (err.code === 'auth/popup-closed-by-user') {
        const closedErr = new Error("連携画面が閉じられました。");
        (closedErr as any).code = 'auth/popup-closed-by-user';
        throw closedErr;
      }
      throw err;
    }
  },
  signInEmail: (email: string, pass: string) => signInWithEmailAndPassword(auth, email, pass),
  signUpEmail: (email: string, pass: string) => createUserWithEmailAndPassword(auth, email, pass),
  signInCustomToken: (token: string) => signInWithCustomToken(auth, token),
  linkEmail: (user: any, email: string, pass: string) => linkWithCredential(user, EmailAuthProvider.credential(email, pass)),
  sendVerifyEmail: (user: any) => sendEmailVerification(user),
  signOutUser: () => signOut(auth),
  resetEmailPass: (email: string) => sendPasswordResetEmail(auth, email),
  query,
  orderBy,
  limit,
  limitToLast,
  documentId,
  increment,
  where,
  getDocs: async (q: any): Promise<any> => {
    try {
      return (await getDocs(q)) as any;
    } catch (error) {
      throw handleFirestoreError(error, OperationType.LIST, q.path || 'query');
    }
  },
  runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
    try {
      return await runTransaction(db, fn);
    } catch (error) {
      throw handleFirestoreError(error, OperationType.WRITE, 'transaction');
    }
  },
  arrayUnion,
  delField: deleteField,
  serverTimestamp,
  writeBatch: () => writeBatch(db),
  handleError: handleFirestoreError,
  Op: OperationType
};
