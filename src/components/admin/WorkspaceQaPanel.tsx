import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../common/Icon';
import { fb } from '../../firebase/firebase';
import {
  QA_WORKSPACE_DOC_ID,
  QA_WORKSPACE_SECRET_DOC_ID,
  buildQaReplyMailtoUrl,
  buildQaSpreadsheetCsv,
  buildQaSpreadsheetTsv,
  generateAppsScriptSetupCode,
  generateRandomSharedSecret,
  getQaStatusLabel,
  isAllowedGasWebAppUrl,
  isAllowedGoogleFormUrl,
  isAllowedGoogleSheetUrl,
  isQaSubmissionDoc,
  normalizeEmail,
  parsePrefillEntryIdsFromUrl,
  parseQaBugDoc,
  postToGasWebApp,
  resolveCurrentAdminContacts,
  type AdminRecordEntry,
  type QaQuestionRow,
  type QaWorkspaceConfig,
  type ResolvedAdminContact,
} from '../../lib/workspace/googleWorkspaceQa';
import { generateSecureId, sanitizeMessageText } from '../../lib/security/quantumCrypto';

export interface WorkspaceQaPanelProps {
  styles: any;
  getDocRef: (colName: string, docId: string) => any;
  adminRecords: AdminRecordEntry[];
  dbUsers: Record<string, any>;
  bugs: any[];
  currentFbUid?: string;
  loginUser: any;
  currentAuthEmail?: string;
  qaWorkspaceConfig: QaWorkspaceConfig | null;
  onConfigUpdated: (cfg: QaWorkspaceConfig | null) => void;
  adminChangeSignal?: number;
  isPending: boolean;
  setIsPending: (v: boolean) => void;
  ensureUidOwnershipForWrite: (label: string) => string | null;
  formatFirestoreWriteError: (err: any, fallback: string) => string;
  showToast: (msg: string) => void;
}

export const WorkspaceQaPanel: React.FC<WorkspaceQaPanelProps> = ({
  styles,
  getDocRef,
  adminRecords,
  dbUsers,
  bugs,
  currentFbUid = '',
  loginUser,
  currentAuthEmail = '',
  qaWorkspaceConfig,
  onConfigUpdated,
  adminChangeSignal = 0,
  isPending,
  setIsPending,
  ensureUidOwnershipForWrite,
  formatFirestoreWriteError,
  showToast,
}) => {
  const [adminContacts, setAdminContacts] = useState<ResolvedAdminContact[]>([]);
  const [resolvingAdmins, setResolvingAdmins] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'All' | 'Open' | 'In Progress' | 'Resolved'>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [formTitleInput, setFormTitleInput] = useState('Wasechat 質問・お問い合わせフォーム');
  const [sheetTitleInput, setSheetTitleInput] = useState('Wasechat 質問一覧・管理者確認シート');
  const [formUrlInput, setFormUrlInput] = useState('');
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [gasUrlInput, setGasUrlInput] = useState('');
  const [gasSecretInput, setGasSecretInput] = useState(() => generateRandomSharedSecret());
  const [userIdEntryInput, setUserIdEntryInput] = useState('');
  const [emailEntryInput, setEmailEntryInput] = useState('');
  const [extraEmailsInput, setExtraEmailsInput] = useState('');
  const [syncingGas, setSyncingGas] = useState(false);
  const [showScriptPreview, setShowScriptPreview] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [replyTargetRow, setReplyTargetRow] = useState<QaQuestionRow | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyStatusInput, setReplyStatusInput] = useState<'Open' | 'In Progress' | 'Resolved'>('Resolved');
  const [savingReply, setSavingReply] = useState(false);

  useEffect(() => {
    if (!qaWorkspaceConfig) return;
    setFormTitleInput(qaWorkspaceConfig.formTitle || 'Wasechat 質問・お問い合わせフォーム');
    setSheetTitleInput(qaWorkspaceConfig.spreadsheetTitle || 'Wasechat 質問一覧・管理者確認シート');
    setFormUrlInput(qaWorkspaceConfig.formResponderUrl || '');
    setSheetUrlInput(qaWorkspaceConfig.spreadsheetUrl || '');
    setGasUrlInput(qaWorkspaceConfig.gasWebAppUrl || '');
    setUserIdEntryInput(qaWorkspaceConfig.userIdEntryId || '');
    setEmailEntryInput(qaWorkspaceConfig.emailEntryId || '');
    setExtraEmailsInput((qaWorkspaceConfig.extraAdminEmails || []).join(', '));
  }, [qaWorkspaceConfig]);

  useEffect(() => {
    let cancelled = false;
    fb.getDoc(getDocRef('policy_secrets', QA_WORKSPACE_SECRET_DOC_ID))
      .then((snap: any) => {
        if (cancelled) return;
        const secret = snap?.exists?.() ? snap.data()?.gasSharedSecret : '';
        if (typeof secret === 'string' && secret.trim()) {
          setGasSecretInput(secret.trim());
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getDocRef]);

  const refreshAdminContacts = useCallback(async () => {
    setResolvingAdmins(true);
    try {
      const contacts = await resolveCurrentAdminContacts({
        adminRecords,
        dbUsers,
        currentFbUid,
        currentLoginUserId: loginUser?.id || '',
        currentAuthEmail,
        fetchPrivateEmail: async (userId: string) => {
          const snap: any = await fb.getDoc(getDocRef('users_private', userId)).catch(() => null);
          if (snap && snap.exists?.()) {
            const data = snap.data() || {};
            return typeof data.email === 'string' ? data.email : null;
          }
          return null;
        },
      });
      setAdminContacts(contacts);
    } finally {
      setResolvingAdmins(false);
    }
  }, [adminRecords, dbUsers, currentFbUid, loginUser?.id, currentAuthEmail, getDocRef]);

  useEffect(() => {
    void refreshAdminContacts();
  }, [refreshAdminContacts, adminChangeSignal]);

  const parsedExtraEmails = useMemo(() => {
    return Array.from(
      new Set(
        extraEmailsInput
          .split(/[\s,;]+/)
          .map((s) => normalizeEmail(s))
          .filter(Boolean)
      )
    );
  }, [extraEmailsInput]);

  const currentTargetAdminEmails = useMemo(() => {
    const set = new Set<string>();
    adminContacts.forEach((c) => {
      if (c.email) set.add(c.email);
    });
    parsedExtraEmails.forEach((e) => set.add(e));
    return Array.from(set).sort();
  }, [adminContacts, parsedExtraEmails]);

  const hasShareDrift = useMemo(() => {
    if (!qaWorkspaceConfig?.sharedAdminEmails || qaWorkspaceConfig.sharedAdminEmails.length === 0) {
      return false;
    }
    const prev = Array.from(
      new Set(qaWorkspaceConfig.sharedAdminEmails.map((e) => normalizeEmail(e)).filter(Boolean))
    ).sort();
    if (prev.length !== currentTargetAdminEmails.length) return true;
    return prev.some((email, idx) => email !== currentTargetAdminEmails[idx]);
  }, [qaWorkspaceConfig, currentTargetAdminEmails]);

  const qaRows = useMemo<QaQuestionRow[]>(() => {
    const parsed: QaQuestionRow[] = [];
    (bugs || []).forEach((doc) => {
      if (!isQaSubmissionDoc(doc)) return;
      const row = parseQaBugDoc(doc);
      if (row) parsed.push(row);
    });
    parsed.sort((a, b) => b.submittedAtMs - a.submittedAtMs);
    return parsed;
  }, [bugs]);

  const filteredQaRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return qaRows.filter((row) => {
      if (statusFilter !== 'All' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.userId.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        row.questionBody.toLowerCase().includes(q) ||
        row.adminReply.toLowerCase().includes(q)
      );
    });
  }, [qaRows, statusFilter, searchQuery]);

  const generatedGasCode = useMemo(
    () =>
      generateAppsScriptSetupCode({
        formTitle: formTitleInput,
        sheetTitle: sheetTitleInput,
        adminEmails: currentTargetAdminEmails,
        sharedSecret: gasSecretInput,
      }),
    [formTitleInput, sheetTitleInput, currentTargetAdminEmails, gasSecretInput]
  );

  const handleCopyText = async (text: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label}をコピーしました`);
    } catch {
      showToast(`${label}のコピーに失敗しました`);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildQaSpreadsheetCsv(filteredQaRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute('download', `wasechat_questions_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`質問一覧 CSV（${filteredQaRows.length}件）をダウンロードしました`);
  };

  const handleCopyTsv = async () => {
    const tsv = buildQaSpreadsheetTsv(filteredQaRows);
    await handleCopyText(tsv, 'Googleスプレッドシート貼り付け用データ (TSV)');
  };

  const handleFormUrlInputChange = (val: string) => {
    setFormUrlInput(val);
    if (val.includes('entry.')) {
      const parsed = parsePrefillEntryIdsFromUrl(val);
      if (parsed.userIdEntryId) setUserIdEntryInput(parsed.userIdEntryId);
      if (parsed.emailEntryId) setEmailEntryInput(parsed.emailEntryId);
      if (parsed.cleanFormUrl) setFormUrlInput(parsed.cleanFormUrl);
      if (parsed.allEntryIds.length > 0) {
        showToast('事前入力URLから自動入力項目ID (entry) を自動抽出しました');
      }
    }
  };

  const handleSaveConfig = async () => {
    if (!ensureUidOwnershipForWrite('質問フォーム・シート連携設定の保存')) return;
    const cleanFormUrl = formUrlInput.trim();
    const cleanSheetUrl = sheetUrlInput.trim();
    const cleanGasUrl = gasUrlInput.trim();

    if (cleanFormUrl && !isAllowedGoogleFormUrl(cleanFormUrl)) {
      showToast('有効な GoogleフォームURL (docs.google.com/forms/... または forms.gle/...) を入力してください');
      return;
    }
    if (cleanSheetUrl && !isAllowedGoogleSheetUrl(cleanSheetUrl)) {
      showToast('有効な GoogleスプレッドシートURL (docs.google.com/spreadsheets/...) を入力してください');
      return;
    }
    if (cleanGasUrl && !isAllowedGasWebAppUrl(cleanGasUrl)) {
      showToast('有効な Google Apps Script WebアプリURL (https://script.google.com/macros/s/.../exec) を入力してください');
      return;
    }

    const nextConfig: QaWorkspaceConfig = {
      formTitle: formTitleInput.trim() || 'Wasechat 質問・お問い合わせフォーム',
      formResponderUrl: cleanFormUrl,
      spreadsheetTitle: sheetTitleInput.trim() || 'Wasechat 質問一覧・管理者確認シート',
      ...(cleanSheetUrl ? { spreadsheetUrl: cleanSheetUrl } : {}),
      ...(cleanGasUrl ? { gasWebAppUrl: cleanGasUrl } : {}),
      userIdEntryId: userIdEntryInput.trim().replace(/[^\d]/g, ''),
      emailEntryId: emailEntryInput.trim().replace(/[^\d]/g, ''),
      extraAdminEmails: parsedExtraEmails,
      sharedAdminEmails: qaWorkspaceConfig?.sharedAdminEmails || currentTargetAdminEmails,
      enableInAppForm: true,
      updatedAt: Date.now(),
      updatedBy: loginUser?.id || currentFbUid || 'admin',
    };

    setIsPending(true);
    try {
      await fb.setDoc(getDocRef('policy', QA_WORKSPACE_DOC_ID), nextConfig);
      if (gasSecretInput.trim()) {
        await fb.setDoc(getDocRef('policy_secrets', QA_WORKSPACE_SECRET_DOC_ID), {
          gasSharedSecret: gasSecretInput.trim(),
          updatedAt: Date.now(),
          updatedBy: loginUser?.id || currentFbUid || 'admin',
        });
      }
      onConfigUpdated(nextConfig);
      showToast('質問フォーム＆スプレッドシート連携設定を保存しました！');
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '設定の保存に失敗しました。'));
    } finally {
      setIsPending(false);
    }
  };

  const handleSyncViaGas = async (mode: 'sync_questions' | 'sync_admins') => {
    const cleanGasUrl = (gasUrlInput || qaWorkspaceConfig?.gasWebAppUrl || '').trim();
    if (!isAllowedGasWebAppUrl(cleanGasUrl)) {
      showToast('先に GAS ウェブアプリURL を入力して設定を保存してください');
      return;
    }
    setSyncingGas(true);
    try {
      const payload: Record<string, unknown> = {
        action: mode,
        secret: gasSecretInput.trim(),
        adminEmails: currentTargetAdminEmails,
      };
      if (mode === 'sync_questions') {
        payload.rows = qaRows.map((r) => ({
          id: r.id,
          submittedAtLabel: r.submittedAtLabel,
          email: r.email || '未入力',
          userId: r.userId,
          category: r.category,
          questionBody: r.questionBody,
          statusLabel: getQaStatusLabel(r.status),
          adminReply: r.adminReply || '',
          repliedAtLabel: r.repliedAtLabel || '',
          repliedBy: r.repliedBy || '',
        }));
      }
      const res = await postToGasWebApp(cleanGasUrl, payload);
      const nextSheetUrl =
        res.spreadsheetUrl && isAllowedGoogleSheetUrl(res.spreadsheetUrl)
          ? res.spreadsheetUrl
          : sheetUrlInput.trim() || qaWorkspaceConfig?.spreadsheetUrl;
      if (nextSheetUrl) setSheetUrlInput(nextSheetUrl);

      if (qaWorkspaceConfig) {
        const { gasSharedSecret: _ignoredSecret, ...safeBaseConfig } = qaWorkspaceConfig;
        const updated: QaWorkspaceConfig = {
          ...safeBaseConfig,
          ...(nextSheetUrl ? { spreadsheetUrl: nextSheetUrl } : {}),
          gasWebAppUrl: cleanGasUrl,
          extraAdminEmails: parsedExtraEmails,
          sharedAdminEmails: currentTargetAdminEmails,
          lastSyncedAt: mode === 'sync_questions' ? Date.now() : qaWorkspaceConfig.lastSyncedAt,
          lastSharedAt: Date.now(),
          updatedAt: Date.now(),
        };
        await fb.setDoc(getDocRef('policy', QA_WORKSPACE_DOC_ID), updated).catch(() => {});
        if (gasSecretInput.trim()) {
          await fb
            .setDoc(getDocRef('policy_secrets', QA_WORKSPACE_SECRET_DOC_ID), {
              gasSharedSecret: gasSecretInput.trim(),
              updatedAt: Date.now(),
              updatedBy: loginUser?.id || currentFbUid || 'admin',
            })
            .catch(() => {});
        }
        onConfigUpdated(updated);
      }
      const addedLen = res.shareResult?.added?.length ?? 0;
      const removedLen = res.shareResult?.removed?.length ?? 0;
      showToast(
        mode === 'sync_questions'
          ? `Googleスプレッドシートへ ${res.syncedRows ?? qaRows.length}件を同期し、管理者共有を更新しました（追加 ${addedLen} / 解除 ${removedLen}）`
          : `Googleスプレッドシートの管理者共有を同期しました（追加 ${addedLen} / 解除 ${removedLen}）`
      );
    } catch (err: any) {
      showToast(err?.message || 'GAS同期エラー');
    } finally {
      setSyncingGas(false);
    }
  };

  const handleResetConfig = async () => {
    setConfirmResetOpen(false);
    if (!ensureUidOwnershipForWrite('連携設定のリセット')) return;
    setIsPending(true);
    try {
      await fb.del(getDocRef('policy', QA_WORKSPACE_DOC_ID));
      await fb.del(getDocRef('policy_secrets', QA_WORKSPACE_SECRET_DOC_ID)).catch(() => {});
      onConfigUpdated(null);
      setFormUrlInput('');
      setSheetUrlInput('');
      setGasUrlInput('');
      setUserIdEntryInput('');
      setEmailEntryInput('');
      showToast('Googleフォーム/シート外部リンク設定をクリアしました');
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '設定クリアに失敗しました'));
    } finally {
      setIsPending(false);
    }
  };

  const openReplyEditor = (row: QaQuestionRow) => {
    setReplyTargetRow(row);
    setReplyDraft(row.adminReply || '');
    if (row.status === 'In Progress') {
      setReplyStatusInput('In Progress');
    } else {
      setReplyStatusInput('Resolved');
    }
  };

  const handleSaveReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTargetRow || savingReply) return;
    const cleanReply = replyDraft.trim().slice(0, 1500);
    if (!cleanReply) {
      showToast('返答内容を入力してください');
      return;
    }
    if (!ensureUidOwnershipForWrite('質問への返答送信')) return;
    setSavingReply(true);
    try {
      const nowTs = Date.now();
      const responderId = loginUser?.id || currentFbUid || 'admin';
      await fb.upd(getDocRef('bugs', replyTargetRow.id), {
        adminReply: cleanReply,
        repliedAt: nowTs,
        repliedBy: responderId,
        status: replyStatusInput,
      });

      let notifiedInApp = false;
      if (replyTargetRow.userId && replyTargetRow.userId !== 'anon' && currentFbUid && loginUser?.id) {
        const targetUser = dbUsers?.[replyTargetRow.userId];
        const recipientUid =
          (typeof targetUser?.authUid === 'string' && targetUser.authUid) ||
          (Array.isArray(targetUser?.authUids) && typeof targetUser.authUids[0] === 'string'
            ? targetUser.authUids[0]
            : '');
        if (recipientUid) {
          try {
            const notifId = generateSecureId('notif');
            const cleanExcerpt = sanitizeMessageText(cleanReply).trim().slice(0, 120) || '運営から返答があります';
            await fb.setDoc(getDocRef('inbox_notifications', notifId), {
              id: notifId,
              recipientId: replyTargetRow.userId,
              recipientUid,
              senderId: loginUser.id,
              senderUid: currentFbUid,
              type: 'qa_reply',
              sourceId: replyTargetRow.id,
              roomName: '安全機能・FAQ',
              excerpt: cleanExcerpt,
              isAnonymous: false,
              isRead: false,
              createdAt: nowTs,
            });
            notifiedInApp = true;
          } catch (notifErr) {
            console.warn('QA reply notification skipped:', notifErr);
          }
        }
      }

      showToast(
        notifiedInApp
          ? `@${replyTargetRow.userId} へ返答を保存し、アプリ内通知を送信しました`
          : '返答を保存しました（FAQ画面に反映されます）'
      );
      setReplyTargetRow(null);
      setReplyDraft('');
    } catch (err: any) {
      showToast(formatFirestoreWriteError(err, '返答の送信に失敗しました'));
    } finally {
      setSavingReply(false);
    }
  };

  const safeSheetUrl = isAllowedGoogleSheetUrl(sheetUrlInput || qaWorkspaceConfig?.spreadsheetUrl)
    ? (sheetUrlInput || qaWorkspaceConfig?.spreadsheetUrl)!
    : '';
  const safeFormUrl = isAllowedGoogleFormUrl(formUrlInput || qaWorkspaceConfig?.formResponderUrl)
    ? (formUrlInput || qaWorkspaceConfig?.formResponderUrl)!
    : '';
  const hasGasUrl = isAllowedGasWebAppUrl(gasUrlInput || qaWorkspaceConfig?.gasWebAppUrl);

  return (
    <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-5 space-y-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div>
          <h4 className="font-extrabold text-sm flex items-center gap-1.5 text-emerald-500">
            <Icon name="FileSpreadsheet" size={17} /> 質問収集フォーム ＆ 確認用シート（管理者自動共有・独自ドメイン不要）
          </h4>
          <p className="text-[11px] font-bold text-slate-400 mt-1 leading-relaxed">
            GoogleのOAuth審査（独自ドメイン必須）を使わず、Wasechatの管理者権限（<span className="font-mono">/admins/&#123;uid&#125;</span>）と自動連動する確認用質問シート＋Googleフォーム/スプレッドシートGAS連携を提供します。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={filteredQaRows.length === 0}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-black border-0 cursor-pointer inline-flex items-center gap-1 transition"
          >
            <Icon name="Download" size={13} /> CSV出力
          </button>
          <button
            type="button"
            onClick={() => void handleCopyTsv()}
            disabled={filteredQaRows.length === 0}
            className={`px-3 py-1.5 rounded-xl border text-[11px] font-black cursor-pointer disabled:opacity-40 inline-flex items-center gap-1 ${styles.bgInput} ${styles.borderMain}`}
          >
            <Icon name="Copy" size={13} /> スプレッドシート用にコピー
          </button>
        </div>
      </div>

      {/* 現在のWasechat管理者（自動共有対象） */}
      <div className={`p-3.5 rounded-xl border space-y-2.5 ${styles.bgInput} ${styles.borderMain}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black">
            <Icon name="ShieldCheck" size={14} className="text-emerald-500" />
            <span>現在のWasechat管理者（閲覧・共有対象）</span>
            <span className="text-[10px] text-slate-400 font-bold">
              {resolvingAdmins ? '確認中...' : `${adminContacts.length}名の管理者 / メール ${currentTargetAdminEmails.length}件`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void refreshAdminContacts()}
            disabled={resolvingAdmins}
            className="text-[11px] font-black text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 cursor-pointer flex items-center gap-1"
          >
            <Icon name="RefreshCw" size={11} /> 管理者メールを再取得
          </button>
        </div>

        <p className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
          下の「質問確認シート」は Firestore ルールにより現在の管理者のみに自動で閲覧・編集共有されます（権限を剥奪すると即座にアクセス対象から外れます）。外部Googleスプレッドシートにも下のGASコードまたは同期ボタンで同じ管理者一覧を共有できます。
        </p>

        <div className="flex flex-wrap gap-1.5">
          {adminContacts.length === 0 ? (
            <span className="text-[11px] text-slate-400 font-bold">管理者レコードが見つかりません</span>
          ) : (
            adminContacts.map((admin) => (
              <div
                key={admin.userId}
                className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold flex items-center gap-1.5 ${
                  admin.email
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                }`}
              >
                <span>@{admin.userId}</span>
                <span className="opacity-60">:</span>
                <span className="font-mono">{admin.email || 'メール未登録'}</span>
              </div>
            ))
          )}
        </div>

        <div className="space-y-1">
          <label className="text-[10px] font-black text-slate-400 block">
            外部シート追加共有用メールアドレス（任意・カンマ区切り）
          </label>
          <input
            type="text"
            value={extraEmailsInput}
            onChange={(e) => setExtraEmailsInput(e.target.value)}
            placeholder="admin-sub@gmail.com, ops@gmail.com"
            className={`w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none ${styles.bgCard} ${styles.borderMain} focus:border-emerald-500`}
          />
        </div>
      </div>

      {/* 管理者変更検知バナー */}
      {hasShareDrift && (
        <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
            <Icon name="AlertTriangle" size={16} className="mt-0.5 shrink-0 text-amber-500" />
            <div>
              <div>管理者の追加または権限剥奪を検知しました</div>
              <div className="text-[10.5px] opacity-85 mt-0.5">
                {hasGasUrl
                  ? 'GASウェブアプリ連携を使って外部Googleスプレッドシートの共有権限も同期できます。'
                  : '下の「最新管理者でGASコードをコピー」からGoogleスプレッドシート側の共有も更新できます。'}
              </div>
            </div>
          </div>
          {hasGasUrl ? (
            <button
              type="button"
              disabled={syncingGas}
              onClick={() => void handleSyncViaGas('sync_admins')}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black border-0 cursor-pointer"
            >
              {syncingGas ? '同期中...' : 'Googleシート共有を同期'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleCopyText(generatedGasCode, '最新管理者入りGASコード')}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black border-0 cursor-pointer"
            >
              最新管理者でGASコードをコピー
            </button>
          )}
        </div>
      )}

      {/* 質問確認用スプレッドシート風テーブル */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h5 className="text-xs font-black flex items-center gap-1.5 text-purple-500">
              <Icon name="List" size={14} /> 受信した質問一覧シート（{qaRows.length}件）
            </h5>
            {safeSheetUrl && (
              <a
                href={safeSheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
              >
                <Icon name="ExternalLink" size={11} /> 外部Googleシートを開く
              </a>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="メール・ID・質問を検索..."
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} ${styles.borderMain}`}
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} ${styles.borderMain}`}
            >
              <option value="All">すべて ({qaRows.length})</option>
              <option value="Open">未対応</option>
              <option value="In Progress">対応中</option>
              <option value="Resolved">対応済み</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse min-w-[920px] text-xs">
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-[10px] uppercase text-slate-500 font-black z-10">
              <tr>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700">送信日時</th>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700">メールアドレス</th>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700">Wasechat ID</th>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700">カテゴリ</th>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700 min-w-[220px]">質問内容</th>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700 min-w-[200px]">運営の返答</th>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700">対応ステータス</th>
                <th className="p-2.5 border-b border-slate-200 dark:border-slate-700 text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredQaRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-xs text-slate-400 font-bold">
                    条件に一致する質問はまだありません。「設定 ＞ 安全機能・FAQ」の質問フォームから送信された質問がリアルタイムで表示されます。
                  </td>
                </tr>
              ) : (
                filteredQaRows.map((row) => {
                  const mailtoUrl = buildQaReplyMailtoUrl(row, row.adminReply);
                  return (
                  <tr
                    key={row.id}
                    className="border-b border-slate-200 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/30 align-top"
                  >
                    <td className="p-2.5 text-[10.5px] font-mono text-slate-400 whitespace-nowrap">
                      {row.submittedAtLabel || '-'}
                    </td>
                    <td className="p-2.5 font-mono text-[11px] font-bold">
                      {row.email ? (
                        <span className="text-emerald-600 dark:text-emerald-400">{row.email}</span>
                      ) : (
                        <span className="text-slate-400">未入力</span>
                      )}
                    </td>
                    <td className="p-2.5 font-bold whitespace-nowrap">@{row.userId}</td>
                    <td className="p-2.5 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-300 text-[10px] font-black">
                        {row.category}
                      </span>
                    </td>
                    <td className="p-2.5 whitespace-pre-wrap leading-relaxed font-medium break-words">
                      {row.questionBody}
                    </td>
                    <td className="p-2.5 leading-relaxed">
                      {row.adminReply ? (
                        <div className="space-y-1">
                          <p className="whitespace-pre-wrap break-words text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            {row.adminReply}
                          </p>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {row.repliedBy ? `@${row.repliedBy}` : ''}
                            {row.repliedBy && row.repliedAtLabel ? ' · ' : ''}
                            {row.repliedAtLabel}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-500/10 text-slate-400 text-[10px] font-bold">
                          未返信
                        </span>
                      )}
                    </td>
                    <td className="p-2.5">
                      <select
                        value={row.status}
                        onChange={async (e) => {
                          const next = e.target.value;
                          try {
                            await fb.upd(getDocRef('bugs', row.id), { status: next });
                            showToast(`質問のステータスを「${getQaStatusLabel(next)}」に更新しました`);
                          } catch (err: any) {
                            showToast(formatFirestoreWriteError(err, 'ステータス更新に失敗しました'));
                          }
                        }}
                        className={`px-2 py-1 rounded-lg text-[11px] font-black border outline-none ${styles.bgInput} ${styles.borderMain}`}
                      >
                        <option value="Open">未対応</option>
                        <option value="In Progress">対応中</option>
                        <option value="Resolved">対応済み</option>
                      </select>
                    </td>
                    <td className="p-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openReplyEditor(row)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black border-0 cursor-pointer inline-flex items-center gap-1 transition"
                          title={row.adminReply ? '返答を編集' : '返答する'}
                        >
                          <Icon name={row.adminReply ? 'Edit3' : 'CornerUpLeft'} size={12} />
                          <span>{row.adminReply ? '編集' : '返答'}</span>
                        </button>
                        {mailtoUrl && (
                          <a
                            href={mailtoUrl}
                            className="p-1.5 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 inline-flex items-center justify-center no-underline"
                            title="メールアプリで返信"
                          >
                            <Icon name="Mail" size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await fb.del(getDocRef('bugs', row.id));
                              showToast('質問を削除しました');
                            } catch (err: any) {
                              showToast(formatFirestoreWriteError(err, '削除に失敗しました'));
                            }
                          }}
                          className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 border-0 cursor-pointer"
                          title="削除"
                        >
                          <Icon name="Trash2" size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Googleフォーム＆Googleスプレッドシート連携 (Google Apps Script / 独自ドメイン不要) */}
      <details className={`p-4 rounded-xl border ${styles.bgInput} ${styles.borderMain}`} open={Boolean(qaWorkspaceConfig)}>
        <summary className="text-xs font-black cursor-pointer select-none flex items-center justify-between gap-2 text-emerald-600 dark:text-emerald-400">
          <span className="flex items-center gap-1.5">
            <Icon name="Link2" size={14} /> Googleフォーム ＆ Googleスプレッドシート連携（Google Apps Script方式・独自ドメイン不要）
          </span>
          <span className="text-[10px] text-slate-400 font-bold">クリックして開閉</span>
        </summary>

        <div className="mt-4 space-y-4">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-bold leading-relaxed space-y-1.5">
            <div className="font-black text-emerald-700 dark:text-emerald-300">
              外部Googleフォーム・スプレッドシートを独自ドメインなしで自動作成＆共有する手順:
            </div>
            <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-300">
              <li>
                下の「セットアップ用GASコードをコピー」を押し、<a href="https://script.new" target="_blank" rel="noopener noreferrer" className="text-purple-600 dark:text-purple-400 underline font-black">Google Apps Script (script.new)</a> に貼り付けて <span className="font-mono">setupQaFormAndSheet</span> を1回実行します（自分のGoogleアカウントで動作するため審査不要）。
              </li>
              <li>
                ログ（またはシート内「設定・共有情報」タブ）に出た<strong>事前入力サンプルURL</strong>と<strong>スプレッドシートURL</strong>を下に入力して保存すると、設定画面のFAQからも開けます。
              </li>
              <li>
                （任意）GASで「デプロイ ＞ ウェブアプリ（全員にアクセス許可）」URLを登録すると、Wasechatからボタン1つで質問データ送信＆管理者共有同期ができます。
              </li>
            </ol>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-500 block">フォームタイトル</label>
              <input
                type="text"
                value={formTitleInput}
                onChange={(e) => setFormTitleInput(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgCard} ${styles.borderMain}`}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-500 block">スプレッドシートタイトル</label>
              <input
                type="text"
                value={sheetTitleInput}
                onChange={(e) => setSheetTitleInput(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgCard} ${styles.borderMain}`}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyText(generatedGasCode, 'Google Apps Script セットアップコード')}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black border-0 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Icon name="Copy" size={14} /> セットアップ用GASコードをコピー
            </button>
            <a
              href="https://script.new"
              target="_blank"
              rel="noopener noreferrer"
              className={`px-4 py-2 rounded-xl border text-xs font-black inline-flex items-center gap-1.5 no-underline ${styles.bgCard} ${styles.borderMain}`}
            >
              <Icon name="ExternalLink" size={14} /> script.new を開く
            </a>
            <button
              type="button"
              onClick={() => setShowScriptPreview((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${styles.bgCard} ${styles.borderMain}`}
            >
              {showScriptPreview ? 'コードを隠す' : 'コードを確認'}
            </button>
          </div>

          {showScriptPreview && (
            <textarea
              readOnly
              value={generatedGasCode}
              className={`w-full h-44 p-3 rounded-xl text-[10.5px] font-mono border outline-none ${styles.bgCard} ${styles.borderMain}`}
            />
          )}

          <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700">
            <div className="space-y-1">
              <label className="text-[10px] font-black text-slate-500 block">
                Googleフォーム URL または 事前入力サンプルURL（entry.XXX を自動抽出します）
              </label>
              <input
                type="url"
                value={formUrlInput}
                onChange={(e) => handleFormUrlInputChange(e.target.value)}
                placeholder="https://docs.google.com/forms/d/e/.../viewform?usp=pp_url&entry.123=ID&entry.456=mail"
                className={`w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none ${styles.bgCard} ${styles.borderMain}`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-500 block">
                  Wasechat ID 自動入力用 entry ID（任意・数字のみ）
                </label>
                <input
                  type="text"
                  value={userIdEntryInput}
                  onChange={(e) => setUserIdEntryInput(e.target.value)}
                  placeholder="自動抽出または手入力"
                  className={`w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none ${styles.bgCard} ${styles.borderMain}`}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-500 block">
                  メールアドレス 自動入力用 entry ID（任意・数字のみ）
                </label>
                <input
                  type="text"
                  value={emailEntryInput}
                  onChange={(e) => setEmailEntryInput(e.target.value)}
                  placeholder="自動抽出または手入力"
                  className={`w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none ${styles.bgCard} ${styles.borderMain}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-500 block">
                  Googleスプレッドシート URL（任意）
                </label>
                <input
                  type="url"
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                  className={`w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none ${styles.bgCard} ${styles.borderMain}`}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-slate-500 block">
                  GAS ウェブアプリ連携URL（任意・自動同期用）
                </label>
                <input
                  type="url"
                  value={gasUrlInput}
                  onChange={(e) => setGasUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className={`w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none ${styles.bgCard} ${styles.borderMain}`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                {safeFormUrl && (
                  <a
                    href={safeFormUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`px-3 py-2 rounded-xl border text-xs font-black inline-flex items-center gap-1 no-underline ${styles.bgCard} ${styles.borderMain}`}
                  >
                    <Icon name="ExternalLink" size={13} /> フォームを確認
                  </a>
                )}
                {safeSheetUrl && (
                  <a
                    href={safeSheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`px-3 py-2 rounded-xl border text-xs font-black inline-flex items-center gap-1 no-underline ${styles.bgCard} ${styles.borderMain}`}
                  >
                    <Icon name="FileSpreadsheet" size={13} /> シートを開く
                  </a>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {hasGasUrl && (
                  <button
                    type="button"
                    disabled={syncingGas || isPending}
                    onClick={() => void handleSyncViaGas('sync_questions')}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Icon name="RefreshCw" size={13} />
                    {syncingGas ? '同期中...' : 'GAS経由でシート＆共有を同期'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => void handleSaveConfig()}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Icon name="Save" size={13} /> 連携設定を保存
                </button>
                {qaWorkspaceConfig && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => setConfirmResetOpen(true)}
                    className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-black border border-rose-500/25 cursor-pointer"
                  >
                    解除
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </details>

      {replyTargetRow && (
        <div
          className="fixed inset-0 z-[125] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !savingReply && setReplyTargetRow(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
              <h5 className="font-black text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                <Icon name="CornerUpLeft" size={16} /> 質問に返答する
              </h5>
              <button
                type="button"
                disabled={savingReply}
                onClick={() => setReplyTargetRow(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-transparent border-0 cursor-pointer"
                aria-label="閉じる"
              >
                <Icon name="X" size={18} />
              </button>
            </div>

            <div className={`p-3 rounded-xl border space-y-2 ${styles.bgInput} ${styles.borderMain}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-black text-purple-600 dark:text-purple-300">
                    @{replyTargetRow.userId}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-300 text-[10px] font-black">
                    {replyTargetRow.category}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {replyTargetRow.submittedAtLabel || '-'}
                </span>
              </div>
              {replyTargetRow.email && (
                <div className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  連絡先: {replyTargetRow.email}
                </div>
              )}
              <div className="text-xs font-medium whitespace-pre-wrap break-words leading-relaxed pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                {replyTargetRow.questionBody}
              </div>
            </div>

            {replyTargetRow.userId && replyTargetRow.userId !== 'anon' ? (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
                <Icon name="Bell" size={14} className="mt-0.5 shrink-0" />
                <span>
                  返答を保存すると、@{replyTargetRow.userId} の「設定 ＞ 安全機能・FAQ」に表示され、通知ボックスにもリアルタイム通知が届きます。
                </span>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-start gap-2">
                <Icon name="AlertTriangle" size={14} className="mt-0.5 shrink-0" />
                <span>
                  未ログイン（ゲスト）送信のためアプリ内通知は送れません。連絡用メールアドレスがある場合は下の「メールアプリで返信」もご利用ください。
                </span>
              </div>
            )}

            <form onSubmit={handleSaveReply} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[10.5px] font-black text-slate-500 dark:text-slate-300 block">
                  返答メッセージ
                </label>
                <textarea
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  rows={4}
                  maxLength={1500}
                  placeholder="質問者への回答内容を入力してください..."
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none resize-y ${styles.bgInput} ${styles.borderMain} focus:border-emerald-500`}
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-black text-slate-500 dark:text-slate-300 block">
                  返答後の対応ステータス
                </label>
                <select
                  value={replyStatusInput}
                  onChange={(e) => setReplyStatusInput(e.target.value as 'Open' | 'In Progress' | 'Resolved')}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} ${styles.borderMain}`}
                >
                  <option value="Resolved">対応済み（回答完了）</option>
                  <option value="In Progress">対応中（追加確認あり）</option>
                  <option value="Open">未対応のまま下書き保存</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div>
                  {buildQaReplyMailtoUrl(replyTargetRow, replyDraft) && (
                    <a
                      href={buildQaReplyMailtoUrl(replyTargetRow, replyDraft)}
                      className={`px-3 py-2 rounded-xl border text-xs font-black inline-flex items-center gap-1.5 no-underline ${styles.bgInput} ${styles.borderMain} text-sky-600 dark:text-sky-300`}
                    >
                      <Icon name="Mail" size={13} /> メールアプリで返信
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingReply}
                    onClick={() => setReplyTargetRow(null)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${styles.bgInput} ${styles.borderMain}`}
                  >
                    キャンセル
                  </button>
                  <button
                    type="submit"
                    disabled={savingReply || !replyDraft.trim()}
                    className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white border-0 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Icon name="Send" size={13} />
                    {savingReply ? '送信中...' : '返答を保存して送信'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4`}>
            <h5 className="font-black text-sm text-rose-500 flex items-center gap-2">
              <Icon name="AlertTriangle" size={16} /> 外部Googleフォーム/シート連携を解除しますか？
            </h5>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-300 leading-relaxed">
              アプリに保存された外部フォームURL・スプレッドシートURLの設定のみを削除します。アプリ内の質問確認シートやGoogleドライブ上のファイルは削除されません。
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${styles.bgInput} ${styles.borderMain}`}
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => void handleResetConfig()}
                className="px-4 py-2 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-700 text-white border-0 cursor-pointer"
              >
                解除する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkspaceQaPanel;
