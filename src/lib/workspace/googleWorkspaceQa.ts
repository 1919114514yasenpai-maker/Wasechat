export const QA_WORKSPACE_DOC_ID = 'qa_workspace_config';
export const QA_WORKSPACE_SECRET_DOC_ID = 'qa_workspace_secret';
export const QA_QUESTION_DOC_PREFIX = 'qa_';
export const QA_SUBMISSION_MARKER = '[質問フォーム]';

export const QA_QUESTION_CATEGORIES = [
  '安全機能・セキュリティ',
  'アカウント・ログイン',
  '利用規約・プライバシー',
  '不具合・バグ',
  'その他',
] as const;

export const QA_SHEET_HEADERS = [
  '回答ID',
  '送信日時',
  'メールアドレス',
  'Wasechat ID',
  'カテゴリ',
  '質問内容',
  '対応ステータス',
  '運営の返答',
  '返答日時',
  '返答者',
] as const;

export interface QaWorkspaceConfig {
  formTitle: string;
  formResponderUrl: string;
  formEditUrl?: string;
  spreadsheetTitle: string;
  spreadsheetUrl?: string;
  gasWebAppUrl?: string;
  gasSharedSecret?: string;
  userIdEntryId?: string;
  emailEntryId?: string;
  extraAdminEmails?: string[];
  sharedAdminEmails?: string[];
  enableInAppForm?: boolean;
  lastSyncedAt?: number;
  lastSharedAt?: number;
  updatedAt?: number;
  updatedBy?: string;
}

export interface AdminRecordEntry {
  id: string;
  userId?: string;
  role?: string;
  time?: number;
}

export interface ResolvedAdminContact {
  userId: string;
  displayName: string;
  uids: string[];
  email: string | null;
  source: 'adminRecords' | 'dbUsers' | 'both';
}

export interface QaQuestionRow {
  id: string;
  submittedAtMs: number;
  submittedAtLabel: string;
  email: string;
  userId: string;
  category: string;
  questionBody: string;
  status: 'Open' | 'In Progress' | 'Resolved' | string;
  adminReply: string;
  repliedAtMs: number;
  repliedAtLabel: string;
  repliedBy: string;
}

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : '';
}

export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value).replace(/\u0000/g, '').trimEnd();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function parsePrefillEntryIdsFromUrl(rawUrl: string): {
  userIdEntryId?: string;
  emailEntryId?: string;
  cleanFormUrl?: string;
  allEntryIds: Array<{ entryId: string; value: string }>;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { allEntryIds: [] };
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return { allEntryIds: [] };
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return { allEntryIds: [] };
  }

  const allEntryIds: Array<{ entryId: string; value: string }> = [];
  parsedUrl.searchParams.forEach((value, key) => {
    const match = /^entry\.(\d+)$/.exec(key);
    if (match?.[1]) {
      allEntryIds.push({ entryId: match[1], value: String(value || '') });
    }
  });

  let emailEntryId: string | undefined;
  let userIdEntryId: string | undefined;

  for (const item of allEntryIds) {
    const val = item.value.toLowerCase();
    if (!emailEntryId && (val.includes('@') || val.includes('mail') || val.includes('メール'))) {
      emailEntryId = item.entryId;
      continue;
    }
    if (!userIdEntryId && (val.includes('id') || val.includes('user') || val.includes('wase') || val.includes('ユーザー'))) {
      userIdEntryId = item.entryId;
    }
  }

  if (!userIdEntryId && allEntryIds.length > 0) {
    const remaining = allEntryIds.find((it) => it.entryId !== emailEntryId);
    if (remaining) userIdEntryId = remaining.entryId;
  }

  const cleanUrl = isAllowedGoogleFormUrl(trimmed)
    ? `${parsedUrl.origin}${parsedUrl.pathname}`
    : undefined;

  return { userIdEntryId, emailEntryId, cleanFormUrl: cleanUrl, allEntryIds };
}

export function isAllowedGoogleFormUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'docs.google.com' || parsed.hostname === 'forms.gle') &&
      (parsed.hostname === 'forms.gle' || parsed.pathname.startsWith('/forms/'))
    );
  } catch {
    return false;
  }
}

export function isAllowedGoogleSheetUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'docs.google.com' &&
      parsed.pathname.startsWith('/spreadsheets/')
    );
  } catch {
    return false;
  }
}

export function isAllowedGasWebAppUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      /^\/(a\/[^/]+\/)?macros\/s\/[a-zA-Z0-9_-]+\/exec$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function buildPrefilledQuestionFormUrl(
  config: Pick<QaWorkspaceConfig, 'formResponderUrl' | 'userIdEntryId' | 'emailEntryId'> | null | undefined,
  user: { userId?: string; email?: string }
): string {
  if (!config || !isAllowedGoogleFormUrl(config.formResponderUrl)) return '';
  try {
    const url = new URL(config.formResponderUrl.trim());
    const cleanUserId = typeof user.userId === 'string' ? user.userId.trim() : '';
    const cleanEmail = normalizeEmail(user.email || '');
    if (config.userIdEntryId && /^\d+$/.test(config.userIdEntryId) && cleanUserId) {
      url.searchParams.set(`entry.${config.userIdEntryId}`, cleanUserId);
    }
    if (config.emailEntryId && /^\d+$/.test(config.emailEntryId) && cleanEmail) {
      url.searchParams.set(`entry.${config.emailEntryId}`, cleanEmail);
    }
    return url.toString();
  } catch {
    return '';
  }
}

export async function resolveCurrentAdminContacts(params: {
  adminRecords: AdminRecordEntry[];
  dbUsers: Record<string, any>;
  currentFbUid?: string;
  currentLoginUserId?: string;
  currentAuthEmail?: string;
  fetchPrivateEmail: (userId: string) => Promise<string | null>;
}): Promise<ResolvedAdminContact[]> {
  const {
    adminRecords,
    dbUsers,
    currentFbUid = '',
    currentLoginUserId = '',
    currentAuthEmail = '',
    fetchPrivateEmail,
  } = params;

  const adminUidSet = new Set(adminRecords.map((a) => a.id).filter(Boolean));
  const contactsMap = new Map<
    string,
    {
      userId: string;
      displayName: string;
      uids: Set<string>;
      inlineEmail: string;
      fromRecords: boolean;
      fromDbUsers: boolean;
    }
  >();

  const ensureEntry = (userId: string) => {
    let entry = contactsMap.get(userId);
    if (!entry) {
      entry = {
        userId,
        displayName: userId,
        uids: new Set<string>(),
        inlineEmail: '',
        fromRecords: false,
        fromDbUsers: false,
      };
      contactsMap.set(userId, entry);
    }
    return entry;
  };

  Object.values(dbUsers || {}).forEach((u: any) => {
    if (!u?.id) return;
    const userUids = [u.authUid, ...(Array.isArray(u.authUids) ? u.authUids : [])].filter(
      (id): id is string => typeof id === 'string' && id.length > 0
    );
    const matchedRecord =
      userUids.some((uid) => adminUidSet.has(uid)) ||
      adminRecords.some((rec) => rec.userId === u.id);
    const flaggedInDb = u.role === 'admin' || Boolean(u.isAdmin);
    if (!matchedRecord && !flaggedInDb) return;

    const entry = ensureEntry(String(u.id));
    entry.displayName = String(u.name || u.id);
    userUids.forEach((uid) => entry.uids.add(uid));
    if (matchedRecord) entry.fromRecords = true;
    if (flaggedInDb) entry.fromDbUsers = true;
    const inlineNorm = normalizeEmail(u.email);
    if (inlineNorm) entry.inlineEmail = inlineNorm;
  });

  adminRecords.forEach((rec) => {
    if (!rec?.userId) return;
    const entry = ensureEntry(String(rec.userId));
    entry.uids.add(rec.id);
    entry.fromRecords = true;
  });

  if (currentLoginUserId && currentFbUid && adminUidSet.has(currentFbUid)) {
    const entry = ensureEntry(currentLoginUserId);
    entry.uids.add(currentFbUid);
    entry.fromRecords = true;
    const normCurrent = normalizeEmail(currentAuthEmail);
    if (normCurrent && !entry.inlineEmail) {
      entry.inlineEmail = normCurrent;
    }
  }

  const resolvedList = await Promise.all(
    Array.from(contactsMap.values()).map(async (entry): Promise<ResolvedAdminContact> => {
      let email = entry.inlineEmail;
      if (!email) {
        const fetched = await fetchPrivateEmail(entry.userId).catch(() => null);
        const normFetched = normalizeEmail(fetched);
        if (normFetched) email = normFetched;
      }
      if (!email && entry.userId === currentLoginUserId) {
        const fallback = normalizeEmail(currentAuthEmail);
        if (fallback) email = fallback;
      }
      const source: ResolvedAdminContact['source'] =
        entry.fromRecords && entry.fromDbUsers
          ? 'both'
          : entry.fromRecords
            ? 'adminRecords'
            : 'dbUsers';
      return {
        userId: entry.userId,
        displayName: entry.displayName,
        uids: Array.from(entry.uids),
        email: email || null,
        source,
      };
    })
  );

  return resolvedList.sort((a, b) => a.userId.localeCompare(b.userId));
}

export function formatQaBugPayload(params: {
  email?: string;
  category: string;
  questionBody: string;
}): string {
  const cleanEmail = normalizeEmail(params.email || '') || String(params.email || '').trim().slice(0, 120) || '未入力';
  const cleanCategory = String(params.category || 'その他').replace(/\r?\n/g, ' ').trim().slice(0, 80) || 'その他';
  const cleanBody = String(params.questionBody || '').trim().slice(0, 1650);
  return `${QA_SUBMISSION_MARKER}\nメール: ${cleanEmail}\nカテゴリ: ${cleanCategory}\n\n${cleanBody}`.slice(0, 2000);
}

export function isQaSubmissionDoc(doc: any): boolean {
  if (!doc) return false;
  if (typeof doc.id === 'string' && doc.id.startsWith(QA_QUESTION_DOC_PREFIX)) return true;
  if (typeof doc.t === 'string' && doc.t.startsWith(QA_SUBMISSION_MARKER)) return true;
  return false;
}

export function parseQaBugDoc(doc: any): QaQuestionRow | null {
  if (!isQaSubmissionDoc(doc)) return null;
  const rawText = String(doc.t || '');
  let email = '';
  let category = 'その他';
  let questionBody = rawText;

  if (rawText.startsWith(QA_SUBMISSION_MARKER)) {
    const lines = rawText.split(/\r?\n/);
    const bodyStartLines: string[] = [];
    let inHeader = true;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (inHeader && line.startsWith('メール:')) {
        email = line.slice('メール:'.length).trim();
        if (email === '未入力') email = '';
        continue;
      }
      if (inHeader && line.startsWith('カテゴリ:')) {
        category = line.slice('カテゴリ:'.length).trim() || 'その他';
        continue;
      }
      if (inHeader && line.trim() === '') {
        inHeader = false;
        continue;
      }
      inHeader = false;
      bodyStartLines.push(line);
    }
    questionBody = bodyStartLines.join('\n').trim();
  }

  const ts = typeof doc.time === 'number' && doc.time > 0 ? doc.time : 0;
  const repliedAtMs = typeof doc.repliedAt === 'number' && doc.repliedAt > 0 ? doc.repliedAt : 0;
  const adminReply = typeof doc.adminReply === 'string' ? doc.adminReply.trim() : '';
  const repliedBy = typeof doc.repliedBy === 'string' ? doc.repliedBy.trim() : '';
  return {
    id: String(doc.id || ''),
    submittedAtMs: ts,
    submittedAtLabel: ts ? new Date(ts).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }) : '',
    email,
    userId: String(doc.u || 'anon'),
    category,
    questionBody,
    status: String(doc.status || 'Open'),
    adminReply,
    repliedAtMs,
    repliedAtLabel: repliedAtMs
      ? new Date(repliedAtMs).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
      : '',
    repliedBy,
  };
}

export function getQaStatusLabel(status: string): string {
  if (status === 'In Progress') return '対応中';
  if (status === 'Resolved') return '対応済み';
  return '未対応';
}

export function buildQaReplyMailtoUrl(
  row: Pick<QaQuestionRow, 'email' | 'category' | 'questionBody' | 'userId'>,
  replyDraft?: string
): string {
  const safeEmail = normalizeEmail(row.email);
  if (!safeEmail) return '';
  const subject = `[Wasechat運営] ご質問への回答（${row.category || 'お問い合わせ'}）`;
  const lines: string[] = [];
  if (row.userId && row.userId !== 'anon') {
    lines.push(`@${row.userId} 様`, '');
  }
  if (replyDraft && replyDraft.trim()) {
    lines.push(replyDraft.trim(), '');
  } else {
    lines.push('お問い合わせありがとうございます。Wasechat運営より回答いたします。', '');
  }
  lines.push('--- お問い合わせ内容 ---');
  lines.push(`カテゴリ: ${row.category || 'その他'}`);
  lines.push(String(row.questionBody || '').slice(0, 600));
  const body = lines.join('\n');
  return `mailto:${encodeURIComponent(safeEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function escapeCsvField(val: string): string {
  const safe = sanitizeSpreadsheetCell(val);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildQaSpreadsheetCsv(rows: QaQuestionRow[]): string {
  const headerLine = QA_SHEET_HEADERS.map((h) => escapeCsvField(h)).join(',');
  const lines = rows.map((r) =>
    [
      r.id,
      r.submittedAtLabel,
      r.email || '未入力',
      r.userId,
      r.category,
      r.questionBody,
      getQaStatusLabel(r.status),
      r.adminReply || '',
      r.repliedAtLabel || '',
      r.repliedBy || '',
    ]
      .map((cell) => escapeCsvField(cell))
      .join(',')
  );
  return `\uFEFF${[headerLine, ...lines].join('\r\n')}`;
}

export function buildQaSpreadsheetTsv(rows: QaQuestionRow[]): string {
  const cleanCell = (v: string) => sanitizeSpreadsheetCell(v).replace(/[\t\r\n]+/g, ' ');
  const headerLine = QA_SHEET_HEADERS.map((h) => cleanCell(h)).join('\t');
  const lines = rows.map((r) =>
    [
      r.id,
      r.submittedAtLabel,
      r.email || '未入力',
      r.userId,
      r.category,
      r.questionBody,
      getQaStatusLabel(r.status),
      r.adminReply || '',
      r.repliedAtLabel || '',
      r.repliedBy || '',
    ]
      .map((cell) => cleanCell(cell))
      .join('\t')
  );
  return [headerLine, ...lines].join('\n');
}

export function generateRandomSharedSecret(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = 'wsq_';
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const arr = new Uint8Array(24);
    cryptoObj.getRandomValues(arr);
    for (let i = 0; i < arr.length; i++) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  }
  for (let i = 0; i < 24; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function escapeGasString(value: string): string {
  return JSON.stringify(String(value || ''));
}

export function generateAppsScriptSetupCode(params: {
  formTitle: string;
  sheetTitle: string;
  adminEmails: string[];
  sharedSecret: string;
}): string {
  const cleanEmails = Array.from(new Set(params.adminEmails.map((e) => normalizeEmail(e)).filter(Boolean)));
  const cleanFormTitle = params.formTitle.trim() || 'Wasechat 質問・お問い合わせフォーム';
  const cleanSheetTitle = params.sheetTitle.trim() || 'Wasechat 質問一覧・管理者確認シート';
  const secret = params.sharedSecret || 'wsq_change_me';

  return `/**
 * Wasechat 質問フォーム＆管理者自動共有 Google Apps Script（独自ドメイン・GCP審査不要）
 * 使い方:
 * 1. https://script.new を開いてこのコードを貼り付け、保存します
 * 2. 上部メニューから「setupQaFormAndSheet」を選んで「実行」を押します
 * 3. ログ出力（または作成されたシート内の「設定情報」タブ）に表示されたURLをWasechat管理画面に貼り付けます
 * 4. （任意）管理者増減やアプリ内質問の自動同期を使う場合は「デプロイ > 新しいデプロイ > ウェブアプリ（全員にアクセス許可）」のURLをWasechatへ登録してください
 */

const CONFIG = {
  FORM_TITLE: ${escapeGasString(cleanFormTitle)},
  SHEET_TITLE: ${escapeGasString(cleanSheetTitle)},
  SHARED_SECRET: ${escapeGasString(secret)},
  ADMIN_EMAILS: ${JSON.stringify(cleanEmails, null, 2)}
};

function setupQaFormAndSheet() {
  const props = PropertiesService.getScriptProperties();
  let formId = props.getProperty('FORM_ID');
  let sheetId = props.getProperty('SHEET_ID');

  let form = formId ? FormApp.openById(formId) : FormApp.create(CONFIG.FORM_TITLE);
  if (!formId) {
    form.setTitle(CONFIG.FORM_TITLE);
    form.setDescription('Wasechatに関する質問をお送りください。内容は運営管理者用スプレッドシートへ自動集計されます。');
    form.setCollectEmail(true);

    const uidItem = form.addTextItem().setTitle('Wasechat ユーザーID').setRequired(false);
    const mailItem = form.addTextItem().setTitle('連絡用メールアドレス（任意）').setRequired(false);
    const catItem = form.addMultipleChoiceItem().setTitle('質問カテゴリ').setRequired(true);
    catItem.setChoiceValues([
      '安全機能・セキュリティ',
      'アカウント・ログイン',
      '利用規約・プライバシー',
      '不具合・バグ',
      'その他'
    ]);
    form.addParagraphTextItem().setTitle('質問・お問い合わせ内容').setRequired(true);

    const sampleResp = form.createResponse();
    sampleResp.withItemResponse(uidItem.createResponse('WASE_ID_PLACEHOLDER'));
    sampleResp.withItemResponse(mailItem.createResponse('example@waseda.jp'));
    props.setProperty('PREFILL_URL', sampleResp.toPrefilledUrl());
    props.setProperty('FORM_ID', form.getId());
  }

  let ss = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.create(CONFIG.SHEET_TITLE);
  if (!sheetId) {
    props.setProperty('SHEET_ID', ss.getId());
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  }

  const infoSheet = ss.getSheetByName('設定・共有情報') || ss.insertSheet('設定・共有情報');
  infoSheet.clearContents();
  infoSheet.getRange(1, 1, 5, 2).setValues([
    ['項目', '値'],
    ['質問フォーム回答URL', form.getPublishedUrl()],
    ['質問フォーム編集URL', form.getEditUrl()],
    ['事前入力サンプルURL（entry ID抽出用）', props.getProperty('PREFILL_URL') || form.getPublishedUrl()],
    ['集計スプレッドシートURL', ss.getUrl()]
  ]);
  infoSheet.setFrozenRows(1);

  const shareResult = syncSpreadsheetEditors_(ss, CONFIG.ADMIN_EMAILS);
  Logger.log('=== Wasechat セットアップ完了 ===');
  Logger.log('回答URL: ' + form.getPublishedUrl());
  Logger.log('事前入力サンプルURL: ' + (props.getProperty('PREFILL_URL') || ''));
  Logger.log('スプレッドシートURL: ' + ss.getUrl());
  Logger.log('共有同期結果: ' + JSON.stringify(shareResult));

  return {
    ok: true,
    formResponderUrl: form.getPublishedUrl(),
    formEditUrl: form.getEditUrl(),
    prefillSampleUrl: props.getProperty('PREFILL_URL') || '',
    spreadsheetUrl: ss.getUrl(),
    shareResult: shareResult
  };
}

function syncAdminShares() {
  const sheetId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!sheetId) throw new Error('先に setupQaFormAndSheet() を実行してください');
  const ss = SpreadsheetApp.openById(sheetId);
  const res = syncSpreadsheetEditors_(ss, CONFIG.ADMIN_EMAILS);
  Logger.log('共有同期完了: ' + JSON.stringify(res));
  return res;
}

function syncSpreadsheetEditors_(ss, targetEmails) {
  const ownerEmail = (ss.getOwner() ? ss.getOwner().getEmail() : '').toLowerCase();
  const normalizedTarget = [];
  const seen = {};
  (targetEmails || []).forEach(function(raw) {
    const email = String(raw || '').trim().toLowerCase();
    if (email && email.indexOf('@') > 0 && !seen[email]) {
      seen[email] = true;
      normalizedTarget.push(email);
    }
  });

  const currentEditors = ss.getEditors().map(function(u) { return u.getEmail().toLowerCase(); });
  const added = [];
  const removed = [];
  const warnings = [];

  normalizedTarget.forEach(function(email) {
    if (email !== ownerEmail && currentEditors.indexOf(email) === -1) {
      try {
        ss.addEditor(email);
        added.push(email);
      } catch (err) {
        warnings.push(email + ': ' + err.message);
      }
    }
  });

  currentEditors.forEach(function(email) {
    if (email !== ownerEmail && !seen[email]) {
      try {
        ss.removeEditor(email);
        removed.push(email);
      } catch (err) {
        warnings.push(email + ': ' + err.message);
      }
    }
  });

  return {
    targetEmails: normalizedTarget,
    added: added,
    removed: removed,
    warnings: warnings
  };
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!CONFIG.SHARED_SECRET || body.secret !== CONFIG.SHARED_SECRET) {
      return jsonOut_({ ok: false, error: 'Unauthorized secret' });
    }
    const props = PropertiesService.getScriptProperties();
    const sheetId = props.getProperty('SHEET_ID');
    const ss = sheetId ? SpreadsheetApp.openById(sheetId) : null;

    if (body.action === 'sync_admins') {
      if (!ss) return jsonOut_({ ok: false, error: '先にGAS上で setupQaFormAndSheet() を実行してください' });
      const res = syncSpreadsheetEditors_(ss, body.adminEmails || CONFIG.ADMIN_EMAILS);
      return jsonOut_({ ok: true, shareResult: res, spreadsheetUrl: ss.getUrl() });
    }

    if (body.action === 'sync_questions') {
      if (!ss) return jsonOut_({ ok: false, error: '先にGAS上で setupQaFormAndSheet() を実行してください' });
      const sheet = ss.getSheetByName('Wasechatアプリ質問') || ss.insertSheet('Wasechatアプリ質問');
      const rows = Array.isArray(body.rows) ? body.rows : [];
      sheet.clearContents();
      const header = ['回答ID', '送信日時', 'メールアドレス', 'Wasechat ID', 'カテゴリ', '質問内容', '対応ステータス', '運営の返答', '返答日時', '返答者'];
      const values = [header].concat(rows.map(function(r) {
        return [
          String(r.id || ''),
          String(r.submittedAtLabel || ''),
          String(r.email || ''),
          String(r.userId || ''),
          String(r.category || ''),
          String(r.questionBody || ''),
          String(r.statusLabel || '未対応'),
          String(r.adminReply || ''),
          String(r.repliedAtLabel || ''),
          String(r.repliedBy || '')
        ];
      }));
      sheet.getRange(1, 1, values.length, header.length).setValues(values);
      sheet.setFrozenRows(1);
      const res = syncSpreadsheetEditors_(ss, body.adminEmails || CONFIG.ADMIN_EMAILS);
      return jsonOut_({ ok: true, syncedRows: rows.length, shareResult: res, spreadsheetUrl: ss.getUrl() });
    }

    return jsonOut_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
}

export async function postToGasWebApp(
  gasWebAppUrl: string,
  payload: Record<string, unknown>
): Promise<{
  ok: boolean;
  error?: string;
  syncedRows?: number;
  spreadsheetUrl?: string;
  shareResult?: {
    targetEmails?: string[];
    added?: string[];
    removed?: string[];
    warnings?: string[];
  };
}> {
  if (!isAllowedGasWebAppUrl(gasWebAppUrl)) {
    throw new Error('有効な Google Apps Script ウェブアプリURL (https://script.google.com/macros/s/.../exec) を入力してください');
  }

  const res = await fetch(gasWebAppUrl.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  try {
    const json = JSON.parse(text);
    if (!json || json.ok === false) {
      throw new Error(json?.error || `GASエラー (HTTP ${res.status})`);
    }
    return json;
  } catch (err: any) {
    if (!res.ok) {
      throw new Error(`GAS呼び出しエラー (HTTP ${res.status})`);
    }
    if (err instanceof SyntaxError) {
      throw new Error('GASから正しいJSON応答が返りませんでした。デプロイ時のアクセス権限を「全員」に設定しているか確認してください。');
    }
    throw err;
  }
}
