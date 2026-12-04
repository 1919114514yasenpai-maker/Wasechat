import {
  buildPrefilledQuestionFormUrl,
  buildQaReplyMailtoUrl,
  buildQaSpreadsheetCsv,
  buildQaSpreadsheetTsv,
  formatQaBugPayload,
  generateAppsScriptSetupCode,
  isAllowedGasWebAppUrl,
  isAllowedGoogleFormUrl,
  isQaSubmissionDoc,
  normalizeEmail,
  parsePrefillEntryIdsFromUrl,
  parseQaBugDoc,
  resolveCurrentAdminContacts,
  sanitizeSpreadsheetCell,
} from './googleWorkspaceQa';

describe('googleWorkspaceQa helpers (no-custom-domain architecture)', () => {
  test('normalizeEmail trims, lowercases, and rejects invalid addresses', () => {
    expect(normalizeEmail('  Admin@Example.COM ')).toBe('admin@example.com');
    expect(normalizeEmail('not-an-email')).toBe('');
    expect(normalizeEmail('')).toBe('');
  });

  test('sanitizeSpreadsheetCell guards against spreadsheet formula injection', () => {
    expect(sanitizeSpreadsheetCell('=IMPORTXML("http://evil")')).toBe('\'=IMPORTXML("http://evil")');
    expect(sanitizeSpreadsheetCell('+1+2')).toBe("'+1+2");
    expect(sanitizeSpreadsheetCell('-cmd')).toBe("'-cmd");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('通常の質問テキスト')).toBe('通常の質問テキスト');
  });

  test('parsePrefillEntryIdsFromUrl extracts userId and email entry IDs and buildPrefilledQuestionFormUrl applies them', () => {
    const prefill = parsePrefillEntryIdsFromUrl(
      'https://docs.google.com/forms/d/e/1FAIpQLSfExample/viewform?usp=pp_url&entry.111222333=WASE_ID_PLACEHOLDER&entry.444555666=example@waseda.jp'
    );
    expect(prefill.userIdEntryId).toBe('111222333');
    expect(prefill.emailEntryId).toBe('444555666');
    expect(prefill.cleanFormUrl).toBe('https://docs.google.com/forms/d/e/1FAIpQLSfExample/viewform');

    const finalUrl = buildPrefilledQuestionFormUrl(
      {
        formResponderUrl: prefill.cleanFormUrl!,
        userIdEntryId: prefill.userIdEntryId,
        emailEntryId: prefill.emailEntryId,
      },
      { userId: 'taro_wase', email: 'Taro@Waseda.jp' }
    );
    expect(finalUrl).toContain('entry.111222333=taro_wase');
    expect(finalUrl).toContain('entry.444555666=taro%40waseda.jp');
  });

  test('URL validators allow Google Forms/GAS URLs and reject arbitrary domains', () => {
    expect(isAllowedGoogleFormUrl('https://docs.google.com/forms/d/e/abc/viewform')).toBe(true);
    expect(isAllowedGoogleFormUrl('https://forms.gle/xyz123')).toBe(true);
    expect(isAllowedGoogleFormUrl('https://evil.example.com/forms')).toBe(false);

    expect(isAllowedGasWebAppUrl('https://script.google.com/macros/s/AKfycb123_abc/exec')).toBe(true);
    expect(isAllowedGasWebAppUrl('https://evil.example.com/exec')).toBe(false);
  });

  test('resolveCurrentAdminContacts combines /admins records, dbUsers admin flags, and users_private emails', async () => {
    const privEmails: Record<string, string | null> = {
      admin_a: 'alpha@example.com',
      admin_b: 'beta@example.com',
      admin_no_email: null,
    };
    const contacts = await resolveCurrentAdminContacts({
      adminRecords: [
        { id: 'uid_a', userId: 'admin_a', role: 'admin' },
        { id: 'uid_no_email', userId: 'admin_no_email', role: 'admin' },
      ],
      dbUsers: {
        admin_a: { id: 'admin_a', name: 'Alpha', authUid: 'uid_a', role: 'admin', isAdmin: true },
        admin_b: { id: 'admin_b', name: 'Beta', authUid: 'uid_b', role: 'user', isAdmin: true },
        normal_u: { id: 'normal_u', name: 'Normal', authUid: 'uid_n', role: 'user', isAdmin: false },
      },
      currentFbUid: 'uid_a',
      currentLoginUserId: 'admin_a',
      currentAuthEmail: 'alpha@example.com',
      fetchPrivateEmail: async (userId) => privEmails[userId] ?? null,
    });

    expect(contacts.map((c) => c.userId)).toEqual(['admin_a', 'admin_b', 'admin_no_email']);
    expect(contacts.find((c) => c.userId === 'admin_a')?.email).toBe('alpha@example.com');
    expect(contacts.find((c) => c.userId === 'admin_b')?.email).toBe('beta@example.com');
    expect(contacts.find((c) => c.userId === 'admin_no_email')?.email).toBeNull();
  });

  test('formatQaBugPayload, parseQaBugDoc, CSV, and TSV round-trip cleanly', () => {
    const payload = formatQaBugPayload({
      email: 'User@Waseda.jp',
      category: '安全機能・セキュリティ',
      questionBody: 'E2EEの鍵のバックアップ方法を教えてください。\n複数端末で使いたいです。',
    });
    const doc = {
      id: 'qa_1700000000000_abcd',
      u: 'taro_wase',
      t: payload,
      status: 'Resolved',
      time: 1700000000000,
      adminReply: '基本設定から復元パスフレーズを設定してください。',
      repliedAt: 1700003600000,
      repliedBy: 'admin_a',
    };
    expect(isQaSubmissionDoc(doc)).toBe(true);
    const row = parseQaBugDoc(doc)!;
    expect(row).not.toBeNull();
    expect(row.email).toBe('user@waseda.jp');
    expect(row.userId).toBe('taro_wase');
    expect(row.category).toBe('安全機能・セキュリティ');
    expect(row.questionBody).toContain('E2EEの鍵のバックアップ');
    expect(row.adminReply).toBe('基本設定から復元パスフレーズを設定してください。');
    expect(row.repliedBy).toBe('admin_a');
    expect(row.repliedAtLabel).not.toBe('');

    const csv = buildQaSpreadsheetCsv([row]);
    expect(csv).toContain('回答ID');
    expect(csv).toContain('運営の返答');
    expect(csv).toContain('user@waseda.jp');
    expect(csv).toContain('基本設定から復元パスフレーズ');

    const tsv = buildQaSpreadsheetTsv([row]);
    expect(tsv.split('\n')).toHaveLength(2);
    expect(tsv).toContain('対応済み');
    expect(tsv).toContain('admin_a');

    const mailto = buildQaReplyMailtoUrl(row, '回答テスト');
    expect(mailto).toContain('mailto:user%40waseda.jp');
    expect(mailto).toContain(encodeURIComponent('回答テスト'));
  });

  test('generateAppsScriptSetupCode embeds current admin emails and Form/Sheet setup', () => {
    const code = generateAppsScriptSetupCode({
      formTitle: 'Wasechat 質問',
      sheetTitle: 'Wasechat 集計',
      adminEmails: ['Admin1@Example.com', 'admin2@example.com'],
      sharedSecret: 'wsq_secret_123',
    });
    expect(code).toContain('admin1@example.com');
    expect(code).toContain('admin2@example.com');
    expect(code).toContain('setupQaFormAndSheet');
    expect(code).toContain('syncSpreadsheetEditors_');
  });
});
