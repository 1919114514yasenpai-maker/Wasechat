import { fb } from '../firebase/firebase';
import { getColRef, getDocRef, stripSensitiveUserFields } from '../lib/firebase/refs';
import { ADMIN_USERS } from '../lib/constants/appDefaults';
import { safeStorage } from '../lib/storage/storage';
import { safeCookie } from '../lib/storage/cookie';
import { checkPassword } from '../lib/security/passwordHash';
import { sealLocalJson } from '../lib/security/quantumCrypto';
import {
  registerPasskey,
  authenticatePasskey,
  getLocalPasskeys,
  saveLocalPasskey,
  removeLocalPasskey,
  type PasskeyInfo,
  type PasskeyAttachmentMode,
} from '../lib/security/passkey';

export interface UseAuthHandlersParams {
  loginUser: any;
  setLoginUser: React.Dispatch<React.SetStateAction<any>>;
  setCurrentUser: React.Dispatch<React.SetStateAction<any>>;
  dbUsers: Record<string, any>;
  setDbUsers: React.Dispatch<React.SetStateAction<any>>;
  banList: any[];
  setPinnedTweetId: React.Dispatch<React.SetStateAction<any>>;
  setUiError: React.Dispatch<React.SetStateAction<string>>;
  setIsPending: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (msg: string) => void;

  emailInput: string;
  emailPassInput: string;
  isEmailRegister: boolean;
  pendingAuthUser: any;
  setPendingAuthUser: React.Dispatch<React.SetStateAction<any>>;
  setTransferMode: React.Dispatch<React.SetStateAction<'link' | 'create'>>;
  setIsLinkModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  transferIdInput: string;
  setTransferIdInput: React.Dispatch<React.SetStateAction<string>>;
  transferPassInput: string;
  setTransferPassInput: React.Dispatch<React.SetStateAction<string>>;
  newWaseIdInput: string;
  setNewWaseIdInput: React.Dispatch<React.SetStateAction<string>>;

  passkeyAttachmentMode: PasskeyAttachmentMode;
  setSavedPasskeys: React.Dispatch<React.SetStateAction<PasskeyInfo[]>>;

  settingsEmailInput: string;
  setSettingsEmailInput: React.Dispatch<React.SetStateAction<string>>;
  setSettingsEmailPassInput: React.Dispatch<React.SetStateAction<string>>;
  setSettingsLinkError: React.Dispatch<React.SetStateAction<string>>;
  setSettingsLinkSuccess: React.Dispatch<React.SetStateAction<string>>;
  setIsEnforcedLegacyLinkModalOpen: React.Dispatch<React.SetStateAction<boolean>>;

  // Logout cleanup callbacks
  setBookmarks: React.Dispatch<React.SetStateAction<any[]>>;
  setBookmarkLists: React.Dispatch<React.SetStateAction<any[]>>;
  setBookmarkPickerTarget: React.Dispatch<React.SetStateAction<any>>;
  setIsRoomBookmarksOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setRecentSavedBookmark: React.Dispatch<React.SetStateAction<any>>;
  setInboxNotifications: React.Dispatch<React.SetStateAction<any[]>>;
  setFocusedTweetId: React.Dispatch<React.SetStateAction<string | null>>;
  setMentionContext: React.Dispatch<React.SetStateAction<any>>;
  prevInboxIdsRef: React.MutableRefObject<Set<string> | null>;
}

export function useAuthHandlers(p: UseAuthHandlersParams) {
  const checkBanStatus = async (userId: string) => {
    if (!userId || ADMIN_USERS.includes(userId)) return false;
    if (p.banList.includes(userId)) return true;
    try {
      const doc = await fb.getDoc(getDocRef('bans', userId));
      return Boolean(doc && doc.exists() && doc.data()?.banned === true);
    } catch {
      return false;
    }
  };

  const handleGoogleSignIn = async () => {
    p.setUiError('');
    p.setIsPending(true);
    try {
      const cred = await fb.signInGoogle();
      const user = cred.user;
      p.setCurrentUser(user);

      let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
      if (!querySnap || querySnap.empty) {
        try {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        } catch {}
      }
      let matchedDoc: any = querySnap && !querySnap.empty ? querySnap.docs[0] : null;
      if (!matchedDoc) {
        const localId = safeStorage.getItem('wase_linked_account_' + user.uid);
        if (localId) {
          const d = await fb.getDoc(getDocRef('users', localId)).catch(() => null);
          if (d && d.exists()) matchedDoc = d;
        }
      }

      if (matchedDoc) {
        const foundUser = stripSensitiveUserFields({ id: matchedDoc.id, ...matchedDoc.data() });
        const isBanned = ADMIN_USERS.includes(foundUser.id)
          ? false
          : await checkBanStatus(foundUser.id).catch(() => false);
        if (isBanned) {
          p.setUiError('このアカウントは制限されています。');
          p.setIsPending(false);
          return;
        }
        p.setLoginUser(foundUser);
        if (foundUser.pinnedTweet) p.setPinnedTweetId(foundUser.pinnedTweet);
        p.showToast(`Googleアカウントでログインしました (@${foundUser.id})`);
      } else {
        p.setPendingAuthUser(user);
        p.setTransferMode('link');
        p.setIsLinkModalOpen(true);
      }
    } catch (err: any) {
      console.warn('Google sign in warning:', err);
      const msg = err.message || String(err);
      if (
        err.code === 'auth/popup-blocked' ||
        msg.includes('popup') ||
        msg.includes('ブロック') ||
        msg.includes('_open') ||
        msg.includes('_assert')
      ) {
        p.setUiError(
          'ブラウザのポップアップがブロックされました。ポップアップを許可するか、隣の「メールアドレス認証」タブをご利用ください。'
        );
      } else if (err.code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        p.setUiError(
          'このURLドメインではGoogleポップアップ認証が許可されていません。Firebase Consoleの「Authentication > 設定 > 承認済みドメイン」に追加するか、メールアドレスでログインしてください。'
        );
      } else if (err.code === 'auth/popup-closed-by-user' || msg.includes('closed-by-user')) {
        p.setUiError('ログインがキャンセルされました。');
      } else {
        p.setUiError('Googleログインエラー: ' + msg);
      }
    } finally {
      p.setIsPending(false);
    }
  };

  const handleEmailAuthSubmit = async () => {
    p.setUiError('');
    if (!p.emailInput.trim() || !p.emailPassInput.trim()) {
      p.setUiError('メールアドレスとパスワードを入力してください。');
      return;
    }
    p.setIsPending(true);
    try {
      let cred;
      if (p.isEmailRegister) {
        if (p.emailPassInput.length < 6) {
          p.setUiError('パスワードは6文字以上で設定してください。');
          p.setIsPending(false);
          return;
        }
        cred = await fb.signUpEmail(p.emailInput.trim(), p.emailPassInput.trim());
        if (cred?.user && !cred.user.emailVerified) {
          fb.sendVerifyEmail(cred.user).catch(() => {});
        }
      } else {
        cred = await fb.signInEmail(p.emailInput.trim(), p.emailPassInput.trim());
      }
      const user = cred.user;
      p.setCurrentUser(user);

      let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
      if (!querySnap || querySnap.empty) {
        try {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        } catch {}
      }
      let matchedDoc: any = querySnap && !querySnap.empty ? querySnap.docs[0] : null;
      if (!matchedDoc) {
        const localId = safeStorage.getItem('wase_linked_account_' + user.uid);
        if (localId) {
          const d = await fb.getDoc(getDocRef('users', localId)).catch(() => null);
          if (d && d.exists()) matchedDoc = d;
        }
      }

      if (matchedDoc) {
        const foundUser = stripSensitiveUserFields({ id: matchedDoc.id, ...matchedDoc.data() });
        const isBanned = ADMIN_USERS.includes(foundUser.id)
          ? false
          : await checkBanStatus(foundUser.id).catch(() => false);
        if (isBanned) {
          p.setUiError('このアカウントは制限されています。');
          p.setIsPending(false);
          return;
        }
        p.setLoginUser(foundUser);
        if (foundUser.pinnedTweet) p.setPinnedTweetId(foundUser.pinnedTweet);
        p.showToast(`メールアドレスでログインしました (@${foundUser.id})`);
      } else {
        p.setPendingAuthUser(user);
        p.setTransferMode('link');
        p.setIsLinkModalOpen(true);
      }
    } catch (err: any) {
      console.error('Email auth error:', err);
      let msg = err.message || 'エラーが発生しました';
      if (err.code === 'auth/invalid-email') msg = 'メールアドレスの形式が正しくありません。';
      if (
        err.code === 'auth/user-not-found' ||
        err.code === 'auth/wrong-password' ||
        err.code === 'auth/invalid-credential'
      )
        msg = 'メールアドレスまたはパスワードが正しくありません。';
      if (err.code === 'auth/email-already-in-use')
        msg = 'このメールアドレスは既に登録されています。ログインをお試しください。';
      p.setUiError(msg);
    } finally {
      p.setIsPending(false);
    }
  };

  const handleRegisterPasskey = async () => {
    if (!p.loginUser) return p.showToast('ログインしてください');
    p.setIsPending(true);
    p.setUiError('');
    try {
      const modeLabel =
        p.passkeyAttachmentMode === 'cross-platform'
          ? `${p.loginUser.id}のスマホ/外部キー`
          : p.passkeyAttachmentMode === 'platform'
          ? `${p.loginUser.id}の端末パスキー`
          : `${p.loginUser.id}のパスキー`;
      const passkey = await registerPasskey(p.loginUser.id, p.loginUser.id, modeLabel, {
        attachment: p.passkeyAttachmentMode,
      });
      const firestorePasskeyEntry = {
        id: passkey.id,
        createdAt: passkey.createdAt,
        label: passkey.label,
        publicKey: passkey.publicKey || '',
        algorithm: passkey.algorithm ?? -7,
        pqPublicKey: passkey.pqPublicKey || '',
        pqAlgorithm: passkey.pqAlgorithm || 'ML-DSA-65',
        issuer: passkey.issuer || 'Cloudflare WebAuthn + ML-DSA-65',
      };
      let firestoreSynced = false;
      try {
        const uRef = getDocRef('users', p.loginUser.id);
        await fb.upd(uRef, {
          passkeys: fb.arrayUnion(firestorePasskeyEntry),
        });
        firestoreSynced = true;
        p.setDbUsers((prev: any) => {
          const cur = prev?.[p.loginUser.id];
          if (!cur) return prev;
          const prevList = Array.isArray(cur.passkeys) ? cur.passkeys : [];
          const nextList = [...prevList.filter((x: any) => x.id !== passkey.id), firestorePasskeyEntry];
          return { ...prev, [p.loginUser.id]: { ...cur, passkeys: nextList } };
        });
      } catch (e: any) {
        console.warn('Could not save passkey to firestore:', e);
        p.showToast(
          '⚠️ 端末には作成しましたがサーバー同期に失敗しました。「設定」からGoogle/メール連携後に再登録してください。'
        );
      }
      p.setSavedPasskeys(getLocalPasskeys());
      if (firestoreSynced) {
        p.showToast(`パスキーを発行・登録しました (${passkey.issuer || 'FIDO2 + ML-DSA-65'}) 🎉`);
      }
    } catch (err: any) {
      console.warn('Passkey registration error:', err);
      p.showToast('パスキー登録エラー: ' + (err.message || String(err)));
    } finally {
      p.setIsPending(false);
    }
  };

  const handleDeletePasskey = async (credentialId: string) => {
    if (!p.loginUser) return;
    if (!confirm('このパスキーを端末から削除しますか？')) return;
    removeLocalPasskey(credentialId);
    p.setSavedPasskeys(getLocalPasskeys());
    try {
      const uRef = getDocRef('users', p.loginUser.id);
      const snap = await fb.getDoc(uRef);
      if (snap.exists()) {
        const uData: any = snap.data();
        const updated = (uData.passkeys || []).filter((x: any) => x.id !== credentialId);
        await fb.upd(uRef, { passkeys: updated });
      }
    } catch {}
    p.showToast('パスキーを削除しました');
  };

  const handlePasskeyLogin = async (specificAllowIds?: string[] | boolean) => {
    p.setIsPending(true);
    p.setUiError('');
    try {
      const localKeys = getLocalPasskeys();
      const allowIds = Array.isArray(specificAllowIds) && specificAllowIds.length > 0 ? specificAllowIds : undefined;
      let resolvedUserDocFromLookup: any = null;

      const res = await authenticatePasskey(allowIds, async (credentialId, decodedUserHandle) => {
        const findInList = (users: any[]) => {
          for (const u of users) {
            const found = u?.passkeys?.find((x: any) => x && x.id === credentialId);
            if (found && found.publicKey) {
              resolvedUserDocFromLookup = u;
              return {
                userId: u.id,
                publicKey: found.publicKey,
                algorithm: found.algorithm,
                pqPublicKey: found.pqPublicKey,
              };
            }
          }
          return undefined;
        };

        const fromMem = findInList(Object.values(p.dbUsers || {}) as any[]);
        if (fromMem) return fromMem;

        try {
          if (!fb.auth.currentUser) {
            await fb.signAnon(fb.auth).catch(() => null);
          }
          if (decodedUserHandle) {
            const directSnap = await fb.getDoc(getDocRef('users', decodedUserHandle)).catch(() => null);
            if (directSnap?.exists?.()) {
              const docObj = { id: directSnap.id, ...directSnap.data() };
              const matched = findInList([docObj]);
              if (matched) return matched;
            }
          }
          const allSnap = await fb.getDocs(getColRef('users')).catch(() => null);
          if (allSnap && !allSnap.empty) {
            const liveList: any[] = [];
            allSnap.forEach((d: any) => liveList.push({ id: d.id, ...d.data() }));
            const matched = findInList(liveList);
            if (matched) return matched;
          }
        } catch (lookupErr) {
          console.warn('Passkey live Firestore lookup fallback failed:', lookupErr);
        }
        return undefined;
      });

      if (!res.signatureVerified) {
        throw new Error('パスキーの署名検証が完了しませんでした。');
      }

      let targetUserId = res.userId;
      if (!targetUserId) {
        try {
          const allUsers = Object.values(p.dbUsers) as any[];
          const matched = allUsers.find((u) => u.passkeys && u.passkeys.some((x: any) => x.id === res.credentialId));
          if (matched) targetUserId = matched.id;
        } catch {}
      }
      if (!targetUserId) {
        const exactLocal = localKeys.find((k) => k.id === res.credentialId);
        if (exactLocal?.userId) targetUserId = exactLocal.userId;
      }
      if (!targetUserId) {
        throw new Error('パスキーに紐づくユーザーが見つかりませんでした。別の方法でログインしてください。');
      }

      const isBanned = ADMIN_USERS.includes(targetUserId)
        ? false
        : await checkBanStatus(targetUserId).catch(() => false);
      if (isBanned) {
        throw new Error('このアカウントは現在利用制限されています。');
      }

      let userDoc: any = null;
      try {
        const snap = await fb.getDoc(getDocRef('users', targetUserId));
        if (snap.exists()) userDoc = { id: snap.id, ...snap.data() };
      } catch {}

      if (!userDoc && resolvedUserDocFromLookup?.id === targetUserId) {
        userDoc = resolvedUserDocFromLookup;
      }
      if (!userDoc && p.dbUsers[targetUserId]) {
        userDoc = p.dbUsers[targetUserId];
      }
      if (!userDoc) {
        throw new Error('アカウントデータを取得できませんでした。ネットワーク接続をご確認のうえ再試行してください。');
      }

      const matchedServerPasskey = Array.isArray(userDoc.passkeys)
        ? userDoc.passkeys.find((x: any) => x && x.id === res.credentialId)
        : null;
      if (matchedServerPasskey && !localKeys.some((k) => k.id === res.credentialId)) {
        saveLocalPasskey({
          id: res.credentialId,
          userId: targetUserId,
          userName: targetUserId,
          publicKey: matchedServerPasskey.publicKey,
          algorithm: matchedServerPasskey.algorithm ?? -7,
          pqPublicKey: matchedServerPasskey.pqPublicKey,
          pqAlgorithm: matchedServerPasskey.pqAlgorithm,
          issuer: matchedServerPasskey.issuer,
          createdAt: matchedServerPasskey.createdAt || Date.now(),
          label: matchedServerPasskey.label || '同期済みパスキー',
        });
        p.setSavedPasskeys(getLocalPasskeys());
      }

      const clean = stripSensitiveUserFields(userDoc);
      let currentFbUid = fb.auth.currentUser?.uid || '';
      let customTokenSignedIn = false;
      if (res.firebaseCustomToken) {
        try {
          const customCred = await fb.signInCustomToken(res.firebaseCustomToken);
          if (customCred?.user) {
            p.setCurrentUser(customCred.user);
            currentFbUid = customCred.user.uid;
            customTokenSignedIn = true;
          }
        } catch (ctErr) {
          console.warn('Firebase Custom Token sign-in warning:', ctErr);
        }
      }

      const knownUids = Array.from(
        new Set([...(clean.authUid ? [clean.authUid] : []), ...(Array.isArray(clean.authUids) ? clean.authUids : [])].filter(Boolean))
      );
      const hasMatchingFirebaseUid = Boolean(currentFbUid && knownUids.includes(currentFbUid));

      p.setLoginUser(clean);
      const sealed = sealLocalJson(clean);
      safeStorage.setItem('wase_login_user', sealed);
      safeCookie.setItem('wase_login_user', sealed);
      if (!hasMatchingFirebaseUid && fb.auth.currentUser?.isAnonymous) {
        p.showToast(
          `パスキーでログインしました (@${clean.id})。着せ替え申請や投稿を行う場合は「設定」からメール/Googleで一度認証連携してください。`
        );
      } else {
        p.showToast(
          res.pqVerified
            ? `耐量子ハイブリッドパスキー(FIDO2 + ML-DSA-65${customTokenSignedIn ? ' + Firebase認証' : ''})でログインしました！ (@${clean.id}) 🛡️`
            : `パスキー(FIDO2検証${customTokenSignedIn ? ' + Firebase認証' : ''})でログインしました！ (@${clean.id}) ✨`
        );
      }
    } catch (err: any) {
      console.warn('Passkey login error:', err);
      const msg = err.message || String(err);
      if (msg.includes('キャンセル') || msg.includes('cancel') || msg.includes('AbortError')) {
        p.setUiError('パスキー認証がキャンセルされました。');
      } else {
        p.setUiError('パスキー認証エラー: ' + msg);
      }
    } finally {
      p.setIsPending(false);
    }
  };

  const handleConfirmLinkAccount = async () => {
    if (!p.pendingAuthUser) return;
    p.setUiError('');
    const targetId = p.transferIdInput.trim();
    const inputPass = p.transferPassInput.trim();
    if (!targetId || !inputPass) {
      p.setUiError('引き継ぎたいIDと以前のパスワードを入力してください。');
      return;
    }
    p.setIsPending(true);
    try {
      const userDocRef = getDocRef('users', targetId);
      const snap = await fb.getDoc(userDocRef);
      if (!snap.exists()) {
        p.setUiError('指定されたWasechat IDが見つかりません。');
        p.setIsPending(false);
        return;
      }
      const ud: any = { id: snap.id, ...snap.data() };
      let storedPass = ud.pass;
      const secretSnap = await fb.getDoc(getDocRef('users_secrets', targetId)).catch(() => null);
      if (secretSnap && secretSnap.exists()) {
        storedPass = secretSnap.data().pass;
      }
      if (!storedPass) {
        p.setUiError(
          'セキュリティ強化によりクライアントからの旧パスワード引き継ぎは停止されました。登録済みメールアドレスでの認証、または管理者によるアカウント紐付けをご利用ください。'
        );
        p.setIsPending(false);
        return;
      }
      if (!checkPassword(inputPass, storedPass)) {
        p.setUiError('パスワードが一致しません。大文字・小文字や全角・半角をご確認ください。');
        p.setIsPending(false);
        return;
      }

      const currentUids = ud.authUids || (ud.authUid ? [ud.authUid] : []);
      const newUids = currentUids.includes(p.pendingAuthUser.uid)
        ? currentUids
        : [...currentUids, p.pendingAuthUser.uid];

      const updatePayload: any = {
        authUid: p.pendingAuthUser.uid,
        authUids: newUids,
        email: p.pendingAuthUser.email || '',
        authProvider: p.pendingAuthUser.providerData?.[0]?.providerId === 'google.com' ? 'google' : 'password',
        isMigrated: true,
        disabledLegacyLogin: true,
      };

      await fb.upd(userDocRef, updatePayload);
      const linkedUser = stripSensitiveUserFields({ ...ud, ...updatePayload });
      p.setLoginUser(linkedUser);
      p.setIsLinkModalOpen(false);
      p.setPendingAuthUser(null);
      p.setTransferIdInput('');
      p.setTransferPassInput('');
      p.showToast(`アカウントの引き継ぎが完了しました！ (@${targetId})`);
    } catch (err: any) {
      console.error('Link account error:', err);
      const msg = String(err?.message || err || '');
      if (msg.includes('permission') || msg.includes('Missing or insufficient permissions')) {
        p.setUiError(
          'セキュリティ強化により、本人確認済みメール以外のアカウント引き継ぎはブロックされました。登録済みメールでの認証または管理者サポートをご利用ください。'
        );
      } else {
        p.setUiError('引き継ぎエラー: ' + msg);
      }
    } finally {
      p.setIsPending(false);
    }
  };

  const handleConfirmCreateNewWaseId = async () => {
    if (!p.pendingAuthUser) return;
    p.setUiError('');
    const newId = p.newWaseIdInput.trim();
    if (!newId) {
      p.setUiError('Wasechat IDを入力してください。');
      return;
    }
    if (!/^[a-zA-Z0-9_\-]+$/.test(newId)) {
      p.setUiError('IDは半角英数字、アンダースコア、ハイフンのみ使用可能です。');
      return;
    }
    p.setIsPending(true);
    try {
      const userDocRef = getDocRef('users', newId);
      const snap = await fb.getDoc(userDocRef);
      if (snap.exists()) {
        p.setUiError('このIDは既に使用されています。別のIDをお試しください。');
        p.setIsPending(false);
        return;
      }

      const newUser: any = {
        id: newId,
        name: newId,
        coins: 50,
        unlockedStickers: { basic_emoji: true },
        unlockedThemes: {},
        time: Date.now(),
        statusMsg: 'よろしくお願いします！',
        authUid: p.pendingAuthUser.uid,
        authUids: [p.pendingAuthUser.uid],
        email: p.pendingAuthUser.email || '',
        authProvider: p.pendingAuthUser.providerData?.[0]?.providerId === 'google.com' ? 'google' : 'password',
      };

      await fb.setDoc(userDocRef, newUser);
      p.setLoginUser(newUser);
      p.setIsLinkModalOpen(false);
      p.setPendingAuthUser(null);
      p.setNewWaseIdInput('');
      p.showToast(`アカウントを作成しました！ようこそ @${newId} さん！🎉`);
    } catch (err: any) {
      console.error('Create new user error:', err);
      p.setUiError('アカウント作成エラー: ' + (err.message || String(err)));
    } finally {
      p.setIsPending(false);
    }
  };

  const handleLinkCurrentAccountWithGoogle = async () => {
    if (!p.loginUser) return;
    p.setUiError('');
    p.setSettingsLinkError('');
    p.setSettingsLinkSuccess('');
    p.setIsPending(true);
    try {
      let user: any;
      const currentAuthUser = fb.auth.currentUser;
      const hasGoogleProvider = Boolean(currentAuthUser?.providerData?.some((pr: any) => pr.providerId === 'google.com'));

      if (currentAuthUser && !hasGoogleProvider) {
        try {
          const linkCred = await fb.linkGoogle(currentAuthUser);
          user = linkCred.user;
        } catch (linkErr: any) {
          if (
            linkErr.code === 'auth/credential-already-in-use' ||
            linkErr.code === 'auth/email-already-in-use' ||
            linkErr.code === 'auth/requires-recent-login' ||
            linkErr.message?.includes('already-in-use')
          ) {
            const cred = await fb.signInGoogle();
            user = cred.user;
          } else {
            throw linkErr;
          }
        }
      } else {
        const cred = await fb.signInGoogle();
        user = cred.user;
      }

      p.setCurrentUser(user);

      try {
        let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
        if (!querySnap || querySnap.empty) {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        }
        if (querySnap && !querySnap.empty && querySnap.docs[0].id !== p.loginUser.id) {
          const conflictMsg =
            'このGoogleアカウントは既に別のアカウント (@' + querySnap.docs[0].id + ') に連携されています。';
          p.setSettingsLinkError(conflictMsg);
          p.setUiError(conflictMsg);
          p.showToast(conflictMsg);
          p.setIsPending(false);
          return;
        }
      } catch (checkErr) {
        console.warn('User query check warning:', checkErr);
      }

      let freshUserDoc: any = null;
      try {
        const currentUserSnap = await fb.getDoc(getDocRef('users', p.loginUser.id));
        if (currentUserSnap.exists()) {
          freshUserDoc = { id: currentUserSnap.id, ...currentUserSnap.data() };
        }
      } catch {}

      const existingKnownUids = Array.from(
        new Set(
          [
            ...(freshUserDoc?.authUid ? [freshUserDoc.authUid] : []),
            ...(Array.isArray(freshUserDoc?.authUids) ? freshUserDoc.authUids : []),
            ...(p.loginUser.authUid ? [p.loginUser.authUid] : []),
            ...(Array.isArray(p.loginUser.authUids) ? p.loginUser.authUids : []),
          ].filter(Boolean)
        )
      );

      if (freshUserDoc && existingKnownUids.includes(user.uid)) {
        const syncedUser = stripSensitiveUserFields(freshUserDoc);
        p.setLoginUser(syncedUser);
        const sealed = sealLocalJson(syncedUser);
        safeStorage.setItem('wase_login_user', sealed);
        safeCookie.setItem('wase_login_user', sealed);
        safeStorage.setItem('wase_linked_account_' + user.uid, p.loginUser.id);
        if (!p.settingsEmailInput && syncedUser.email) p.setSettingsEmailInput(syncedUser.email);
        p.setIsEnforcedLegacyLinkModalOpen(false);
        p.setSettingsLinkSuccess(
          `Googleアカウント (${user.email || syncedUser.email || '認証済み'}) で再認証しました！`
        );
        p.showToast(`Googleアカウントで再認証しました！ (@${p.loginUser.id}) 🎉`);
        return;
      }

      const newUids = Array.from(new Set([...existingKnownUids, user.uid].filter(Boolean)));
      const upd: any = {
        authUid: user.uid,
        authUids: newUids,
        email: user.email || freshUserDoc?.email || p.loginUser.email || '',
        authProvider: 'google',
        isMigrated: true,
        disabledLegacyLogin: true,
      };

      await fb.upd(getDocRef('users', p.loginUser.id), upd);

      const updatedUser = stripSensitiveUserFields({ ...(freshUserDoc || p.loginUser), ...upd });
      p.setLoginUser(updatedUser);
      const sealed = sealLocalJson(updatedUser);
      safeStorage.setItem('wase_login_user', sealed);
      safeCookie.setItem('wase_login_user', sealed);
      safeStorage.setItem('wase_linked_account_' + user.uid, p.loginUser.id);
      if (!p.settingsEmailInput && updatedUser.email) p.setSettingsEmailInput(updatedUser.email);
      p.setIsEnforcedLegacyLinkModalOpen(false);
      p.setSettingsLinkSuccess(`Googleアカウント (${updatedUser.email || '認証済み'}) と連携しました！`);
      p.showToast('Googleアカウントと連携しました！友達追加・チャットや着せ替えが有効です。🎉');
    } catch (err: any) {
      console.warn('Link Google error:', err);
      const msg = err.message || String(err);
      let friendly = '連携エラー: ' + msg;
      if (
        err.code === 'auth/popup-blocked' ||
        msg.includes('popup') ||
        msg.includes('ブロック') ||
        msg.includes('_open') ||
        msg.includes('_assert')
      ) {
        friendly =
          '⚠️ ポップアップがブロックされました。ブラウザの設定でポップアップを許可するか、メールアドレス認証をご利用ください。';
      } else if (err.code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        friendly =
          '⚠️ このURLドメインではGoogleポップアップ認証が許可されていません。Firebase Consoleで承認済みドメインに追加するか、「設定」からメール認証または本番URLをご利用ください。';
      } else if (err.code === 'auth/popup-closed-by-user' || msg.includes('closed-by-user')) {
        friendly = 'Google連携がキャンセルされました。';
      } else if (msg.includes('Missing or insufficient permissions') || msg.includes('permission')) {
        friendly = '⚠️ Firestoreセキュリティルールの反映、または元の連携済みGoogle/メールアカウントでの再ログインが必要です。';
      }
      p.setSettingsLinkError(friendly);
      p.setUiError(friendly);
      p.showToast(friendly);
    } finally {
      p.setIsPending(false);
    }
  };

  const handleLinkCurrentAccountWithEmail = async (email: string, pass: string) => {
    if (!p.loginUser) return;
    p.setUiError('');
    p.setSettingsLinkError('');
    p.setSettingsLinkSuccess('');
    const trimmedEmail = email.trim();
    const trimmedPass = pass.trim();
    if (!trimmedEmail || !trimmedPass) {
      const msg = 'メールアドレスとパスワードを入力してください。';
      p.setUiError(msg);
      p.setSettingsLinkError(msg);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      const msg = 'メールアドレスの形式が正しくありません。';
      p.setUiError(msg);
      p.setSettingsLinkError(msg);
      return;
    }
    if (trimmedPass.length < 6) {
      const msg = 'パスワードは6文字以上で設定してください。';
      p.setUiError(msg);
      p.setSettingsLinkError(msg);
      return;
    }
    p.setIsPending(true);
    try {
      let cred: any;
      const currentAuthUser = fb.auth.currentUser;
      const hasPasswordProvider = Boolean(
        currentAuthUser?.providerData?.some((pr: any) => pr.providerId === 'password')
      );

      if (currentAuthUser && !hasPasswordProvider) {
        try {
          cred = await fb.linkEmail(currentAuthUser, trimmedEmail, trimmedPass);
        } catch (linkErr: any) {
          if (
            linkErr.code === 'auth/email-already-in-use' ||
            linkErr.code === 'auth/credential-already-in-use' ||
            linkErr.code === 'auth/provider-already-linked'
          ) {
            cred = await fb.signInEmail(trimmedEmail, trimmedPass);
          } else if (linkErr.code === 'auth/requires-recent-login') {
            try {
              cred = await fb.signUpEmail(trimmedEmail, trimmedPass);
            } catch (signUpErr: any) {
              if (signUpErr.code === 'auth/email-already-in-use') {
                cred = await fb.signInEmail(trimmedEmail, trimmedPass);
              } else {
                throw signUpErr;
              }
            }
          } else {
            throw linkErr;
          }
        }
      } else {
        try {
          cred = await fb.signUpEmail(trimmedEmail, trimmedPass);
        } catch (signUpErr: any) {
          if (signUpErr.code === 'auth/email-already-in-use') {
            cred = await fb.signInEmail(trimmedEmail, trimmedPass);
          } else {
            throw signUpErr;
          }
        }
      }

      const user = cred.user;
      p.setCurrentUser(user);

      let verifyMailSent = false;
      if (user && !user.emailVerified) {
        try {
          await fb.sendVerifyEmail(user);
          verifyMailSent = true;
        } catch {}
      }

      try {
        let querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUid', '==', user.uid)));
        if (!querySnap || querySnap.empty) {
          querySnap = await fb.getDocs(fb.query(getColRef('users'), fb.where('authUids', 'array-contains', user.uid)));
        }
        if (querySnap && !querySnap.empty && querySnap.docs[0].id !== p.loginUser.id) {
          const conflictMsg =
            'このメールアドレスは既に別のアカウント (@' + querySnap.docs[0].id + ') に連携されています。';
          p.setUiError(conflictMsg);
          p.setSettingsLinkError(conflictMsg);
          p.showToast(conflictMsg);
          p.setIsPending(false);
          return;
        }
      } catch (checkErr) {
        console.warn('User query check warning:', checkErr);
      }

      const newUids = Array.from(
        new Set(
          [
            ...(Array.isArray(p.loginUser.authUids) ? p.loginUser.authUids : []),
            ...(p.loginUser.authUid ? [p.loginUser.authUid] : []),
            user.uid,
          ].filter(Boolean)
        )
      );

      const hasGoogleOnUid = Boolean(user?.providerData?.some((pr: any) => pr.providerId === 'google.com'));
      const upd: any = {
        authUid: user.uid,
        authUids: newUids,
        email: user.email || trimmedEmail,
        authProvider: hasGoogleOnUid ? 'google' : 'password',
        isMigrated: true,
        disabledLegacyLogin: true,
      };

      await fb.upd(getDocRef('users', p.loginUser.id), upd);

      const updatedUser = { ...p.loginUser, ...upd };
      p.setLoginUser(updatedUser);
      const sealed = sealLocalJson(updatedUser);
      safeStorage.setItem('wase_login_user', sealed);
      safeCookie.setItem('wase_login_user', sealed);
      safeStorage.setItem('wase_linked_account_' + user.uid, p.loginUser.id);
      p.setSettingsEmailInput(updatedUser.email);
      p.setSettingsEmailPassInput('');
      p.setIsEnforcedLegacyLinkModalOpen(false);
      const successMsg = verifyMailSent
        ? `メールアドレス (${updatedUser.email}) を追加・連携しました！確認メールも送信しました。`
        : `メールアドレス (${updatedUser.email}) を追加・連携しました！`;
      p.setSettingsLinkSuccess(successMsg);
      p.showToast('メールアドレスと連携しました！着せ替え・スタンプ申請や投稿が有効です。🎉');
    } catch (err: any) {
      console.warn('Link Email error:', err);
      const raw = err?.message || String(err || '');
      let msg = '連携エラー: ' + raw;
      if (err.code === 'auth/invalid-email') msg = 'メールアドレスの形式が正しくありません。';
      else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential')
        msg = '既存のメールアドレスのパスワードが一致しません。正しいパスワードを入力するかパスワード再設定をご利用ください。';
      else if (err.code === 'auth/weak-password') msg = 'パスワードが短すぎます。6文字以上の強力なパスワードを入力してください。';
      else if (err.code === 'auth/too-many-requests')
        msg = '試行回数が多すぎます。しばらく待ってから再度お試しください。';
      else if (err.code === 'auth/operation-not-allowed')
        msg = 'Firebaseコンソールでメール/パスワード認証が有効化されていません。';
      else if (raw.includes('Missing or insufficient permissions') || raw.includes('permission')) {
        msg =
          '⚠️ 権限エラー: 別端末で既に別のGoogle/メールアカウントと連携済みの可能性があります。登録済みのGoogleまたはメールで認証するか、確認メール内のリンクで認証後に再試行してください。';
      }
      p.setUiError(msg);
      p.setSettingsLinkError(msg);
      p.showToast(msg);
    } finally {
      p.setIsPending(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fb.signOutUser();
    } catch {}
    p.setLoginUser(null);
    p.setBookmarks([]);
    p.setBookmarkLists([]);
    p.setBookmarkPickerTarget(null);
    p.setIsRoomBookmarksOpen(false);
    p.setRecentSavedBookmark(null);
    p.setInboxNotifications([]);
    p.setFocusedTweetId(null);
    p.setMentionContext(null);
    p.prevInboxIdsRef.current = null;
    p.showToast('ログアウトしました');
    try {
      await fb.signAnon(fb.auth);
    } catch {}
  };

  return {
    checkBanStatus,
    handleGoogleSignIn,
    handleEmailAuthSubmit,
    handleRegisterPasskey,
    handleDeletePasskey,
    handlePasskeyLogin,
    handleConfirmLinkAccount,
    handleConfirmCreateNewWaseId,
    handleLinkCurrentAccountWithGoogle,
    handleLinkCurrentAccountWithEmail,
    handleLogout,
  };
}
