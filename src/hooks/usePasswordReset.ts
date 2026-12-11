import { fb } from '../firebase/firebase';
import { appId } from '../lib/firebase/refs';
import { checkAnswer, hashNewInput, isSHA256 } from '../lib/security/passwordHash';

const getDocRef = (colName: string, docId: string) =>
  fb.doc(fb.db, 'artifacts', appId, 'public', 'data', colName, docId);

export interface VerifyResetSecretParams {
  userId: string;
  inputSecret: string;
  mode: 'masterKey' | 'secretAnswer';
  authFailureRef: React.MutableRefObject<{ count: number; lockedUntil: number }>;
  newPassword: string;
}

export interface VerifyResetSecretResult {
  ok: boolean;
  error?: string;
  legacyCleanupWarning?: string;
}

export async function executePasswordResetWithSecret({
  userId,
  inputSecret,
  mode,
  authFailureRef,
  newPassword,
}: VerifyResetSecretParams): Promise<VerifyResetSecretResult> {
  const cleanId = userId.trim();
  const now = Date.now();
  if (authFailureRef.current.lockedUntil > now) {
    const waitSec = Math.ceil((authFailureRef.current.lockedUntil - now) / 1000);
    return {
      ok: false,
      error: `ブルートフォース保護が作動しています。${waitSec}秒後に再試行してください。`,
    };
  }

  const snap = await fb.getDoc(getDocRef('users', cleanId));
  if (!snap.exists()) {
    return {
      ok: false,
      error: mode === 'masterKey' ? 'IDが存在しません' : 'IDが存在しません',
    };
  }

  const secretSnap = await fb.getDoc(getDocRef('users_secrets', cleanId)).catch(() => null);
  const uData = snap.data();
  const hasSecrets = Boolean(secretSnap && secretSnap.exists());
  const secretData = hasSecrets ? secretSnap!.data() : null;

  const storedHash =
    mode === 'masterKey'
      ? hasSecrets
        ? secretData?.masterKey
        : uData.masterKey
      : hasSecrets
        ? secretData?.secretAnswer
        : uData.secretAnswer;

  if (!storedHash || !checkAnswer(inputSecret, storedHash)) {
    const nextCount = authFailureRef.current.count + 1;
    authFailureRef.current = {
      count: nextCount,
      lockedUntil: nextCount >= 5 ? Date.now() + 30000 : 0,
    };
    return {
      ok: false,
      error:
        nextCount >= 5
          ? '試行回数が上限に達しました。30秒後に再試行してください。'
          : mode === 'masterKey'
            ? 'マスターキーが無効です'
            : '秘密の回答が間違っています',
    };
  }

  authFailureRef.current = { count: 0, lockedUntil: 0 };

  let legacyCleanupWarning: string | undefined;
  try {
    const nextPassHash = hashNewInput(newPassword);
    if (hasSecrets) {
      await fb.upd(getDocRef('users_secrets', cleanId), {
        pass: nextPassHash,
        ...(mode === 'masterKey' ? { masterKey: fb.delField() } : {}),
      });
    } else {
      const legacyAns = uData.secretAnswer || '';
      const hashedAns = legacyAns && !isSHA256(legacyAns) ? hashNewInput(legacyAns) : legacyAns;
      await fb.setDoc(
        getDocRef('users_secrets', cleanId),
        {
          pass: nextPassHash,
          ...(mode === 'masterKey' ? { masterKey: '' } : {}),
          secretQuestion: uData.secretQuestion || '',
          secretAnswer: hashedAns,
        },
        { merge: true }
      );
      try {
        await fb.upd(getDocRef('users', cleanId), {
          pass: fb.delField(),
          ...(mode === 'masterKey' ? { masterKey: fb.delField() } : {}),
          secretQuestion: fb.delField(),
          secretAnswer: fb.delField(),
        });
      } catch (cleanupErr) {
        console.warn('[PasswordReset] Legacy public secret cleanup skipped/denied:', cleanupErr);
        legacyCleanupWarning = '再設定は完了しましたが、旧プロフィールのクリーンアップには再ログインが必要です。';
      }
    }
    return { ok: true, legacyCleanupWarning };
  } catch {
    return {
      ok: false,
      error:
        mode === 'masterKey'
          ? 'セキュリティ強化により他端末からのパスワード直接上書きが制限されています。連携済みメール/Googleでログインするか、管理者へ再設定をご依頼ください。'
          : 'セキュリティ強化により未所有端末からの直接パスワード変更が制限されています。連携済みメール/Googleまたは管理者へご依頼ください。',
    };
  }
}
