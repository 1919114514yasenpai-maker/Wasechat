export type PolicyViolationCategory =
  | 'harassment'
  | 'illegal_or_harmful'
  | 'impersonation_or_fraud'
  | 'spam_or_bot'
  | 'malicious_injection'
  | 'pii_risk';

export type PolicyViolationSeverity = 'none' | 'warning' | 'block';

export interface PolicyViolationMatch {
  ruleId: string;
  category: PolicyViolationCategory;
  categoryLabel: string;
  severity: Exclude<PolicyViolationSeverity, 'none'>;
  reason: string;
  termsClause: string;
}

export interface PolicyViolationResult {
  severity: PolicyViolationSeverity;
  shouldBlock: boolean;
  shouldWarn: boolean;
  matches: PolicyViolationMatch[];
  primaryReason: string;
  summaryText: string;
}

export interface ViolationDetectionOptions {
  context?: 'tweet' | 'message' | 'reply' | 'blog' | 'blog_comment' | 'story' | 'profile';
  isConfidential?: boolean;
  /** Optional raw count of URLs threshold override */
  maxUrlsWarning?: number;
  maxUrlsBlock?: number;
}

export const CATEGORY_LABELS: Record<PolicyViolationCategory, string> = {
  harassment: '誹謗中傷・脅迫・攻撃的表現',
  illegal_or_harmful: '法令違反・危険行為・違法勧誘',
  impersonation_or_fraud: 'なりすまし・詐欺・アカウント売買',
  spam_or_bot: 'スパム・連投・不正ツール',
  malicious_injection: '不正スクリプト・改ざん試行',
  pii_risk: '個人情報・機密情報の流出リスク',
};

interface RuleDefinition {
  id: string;
  category: PolicyViolationCategory;
  severity: Exclude<PolicyViolationSeverity, 'none'>;
  termsClause: string;
  reason: string;
  patterns: RegExp[];
  useCompactMatch?: boolean;
}

const ZERO_WIDTH_RE = /[\u200B-\u200D\u2060\uFEFF]/g;
const E2EE_PAYLOAD_RE = /^(?:e2ee:v\d+:|e2eeimg:v\d+:)/i;

export function isEncryptedPayloadText(text: unknown): boolean {
  return typeof text === 'string' && E2EE_PAYLOAD_RE.test(text.trim());
}

export function normalizeTextForPolicyCheck(raw: string): {
  normalized: string;
  lower: string;
  compact: string;
} {
  const cleaned = String(raw || '')
    .replace(ZERO_WIDTH_RE, '')
    .normalize('NFKC');
  const normalized = cleaned.replace(/\s+/g, ' ').trim();
  const lower = normalized.toLowerCase();
  // Compact form strips spaces and middle-dot evasion separators (e.g. "死 ね", "闇・バイト")
  const compact = lower.replace(/[\s・･•*_~`'"]+/g, '');
  return { normalized, lower, compact };
}

const RULES: RuleDefinition[] = [
  // 1. 重大な脅迫・自傷他害・殺害予告・曝し予告
  {
    id: 'harassment_severe_threat',
    category: 'harassment',
    severity: 'block',
    termsClause: '利用規約 第3条（誹謗中傷・脅迫・ストーカー行為の禁止）',
    reason: '生命・身体への脅迫、自傷行為の教唆、または特定・晒しを予告する表現が含まれています。',
    patterns: [
      /(殺してやる|殺すぞ|ぶっ殺す|ころすぞ|ﾀﾋね|氏ね|自害しろ|自殺しろ|飛び降りろ|リスカしろ)/i,
      /死ね(?!(?:ない|なく|ぬ|る|ば|そう|た|て))/,
      /しね(?:よ|かす|ごみ|クズ|ゴミ|ばか|バカ)/i,
      /(?:^|[\s、。!！?？「」『』()（）])しね(?:$|[\s、。!！?？ｗw笑])/i,
      /(家特定した|住所晒すぞ|住所特定して|凸ってやる|殺害予告)/i,
      /\b(kill\s+yourself|kys|i\s+will\s+kill\s+you|go\s+die)\b/i,
    ],
    useCompactMatch: false,
  },
  // 2. 強い侮辱・誹謗中傷（警告）
  {
    id: 'harassment_abusive_language',
    category: 'harassment',
    severity: 'warning',
    termsClause: '利用規約 第3条（他のユーザーに対する嫌がらせ・誹謗中傷の禁止）',
    reason: '他のユーザーへの強い侮辱や攻撃的な表現が含まれている可能性があります。',
    patterns: [
      /(クズ野郎|ゴミ野郎|脳みそ腐って|頭おかしいんじゃない|生きている価値|キモすぎ消えろ|消え失せろ|死んだ方がいい)/i,
      /(ガイジ|池沼|障害者扱い)/i,
    ],
    useCompactMatch: true,
  },
  // 3. 違法取引・闇バイト・危険行為の勧誘
  {
    id: 'illegal_solicitation',
    category: 'illegal_or_harmful',
    severity: 'block',
    termsClause: '利用規約 第3条（法令・公序良俗に反する行為および助長の禁止）',
    reason: '違法行為・闇バイト・違法取引やサイバー攻撃の勧誘に該当する表現が検知されました。',
    patterns: [
      /(闇バイト|裏バイト|受け子募集|出し子募集|飛ばし携帯|違法薬物売買|大麻販売|覚せい剤譲渡|薬物売ります)/i,
      /(口座売買|銀行口座買います|銀行口座売ります|児童ポルノ|DDoS代行|不正アクセス代行|ランサムウェア配布)/i,
    ],
    useCompactMatch: true,
  },
  // 4. アカウント売買・譲渡・認証情報の詐取（第2条2項・第3条）
  {
    id: 'fraud_account_trade_or_phishing',
    category: 'impersonation_or_fraud',
    severity: 'block',
    termsClause: '利用規約 第2条2項・第3条（アカウント譲渡・売買・なりすまし・詐欺の禁止）',
    reason: 'アカウントの売買・譲渡、またはパスワード・パスフレーズ・暗号化鍵を聞き出す詐欺的表現が検知されました。',
    patterns: [
      /(アカウント(売ります|買います|販売|買取|譲渡)|垢(売り|買い|販売|譲ります))/i,
      /(パスフレーズを?教えて|パスワードを?教えて|秘密の質問の?答えを?教えて|認証コードを?送って|手動鍵コードを?送って)/i,
      /(公式運営ですが.*(パスワード|パスフレーズ|認証コード)|BANを解除する.*(パスワード|ギフト|送金))/i,
      /(無料配布.*ログインID.*パスワード|PayPay配布.*パスワード入力)/i,
    ],
    useCompactMatch: true,
  },
  // 5. 不正アクセス・コイン不正取得・ボット悪用
  {
    id: 'spam_cheat_or_bot_exploit',
    category: 'spam_or_bot',
    severity: 'block',
    termsClause: '利用規約 第3条（不正アクセス・プログラム改ざん・コイン不正取得・ボット使用の禁止）',
    reason: 'コインの不正取得やチート・自動化ボット・改ざんツールの配布・勧誘が検知されました。',
    patterns: [
      /(コイン不正取得|コイン増殖ツール|コイン無限バグ悪用|自動荒らしbot|スパムbot配布|アカウント乗っ取りツール)/i,
    ],
    useCompactMatch: true,
  },
  // 6. XSS / 悪意あるスクリプトインジェクション試行
  {
    id: 'malicious_script_injection',
    category: 'malicious_injection',
    severity: 'block',
    termsClause: '利用規約 第3条（不正なアクセス・プログラム改ざんの禁止）',
    reason: '危険なスクリプトやインジェクションコード（XSS等）の記述が検知されました。',
    patterns: [
      /<script[\s>]/i,
      /javascript\s*:\s*[a-z_$]/i,
      /\bon(?:error|load|mouseover|focus)\s*=\s*['"][^'"]*(?:alert|fetch|eval|document\.cookie|localStorage)/i,
      /\beval\s*\(\s*atob\s*\(/i,
    ],
    useCompactMatch: false,
  },
  // 7. なりすまし・不審な外部誘導（警告）
  {
    id: 'impersonation_suspicious_claim',
    category: 'impersonation_or_fraud',
    severity: 'warning',
    termsClause: '利用規約 第3条（虚偽の情報発信・なりすまし行為の禁止）',
    reason: '運営・公式を名乗る表現や不審な勧誘表現が含まれている可能性があります。',
    patterns: [
      /(私はWasechat公式運営|運営公式アカウントからのお知らせ.*登録|今すぐここからログインしないと垢BAN)/i,
    ],
    useCompactMatch: true,
  },
  // 8. 個人情報の晒し・流出リスク（警告）
  {
    id: 'pii_exposure_warning',
    category: 'pii_risk',
    severity: 'warning',
    termsClause: '利用規約 第3条・プライバシー保護（個人情報・機密情報の保護）',
    reason: '電話番号やクレジットカード番号・個人情報が含まれている可能性があります。晒し行為や誤送信にご注意ください。',
    patterns: [
      /(?:^|\D)(?:4\d{3}|5[1-5]\d{2}|35\d{2})[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}(?:\D|$)/,
      /(?:本名|住所|実家|電話番号|連絡先).{0,20}(?:0[789]0[-\s]?\d{4}[-\s]?\d{4}|0\d{1,3}[-\s]?\d{2,4}[-\s]?\d{4})/,
    ],
    useCompactMatch: false,
  },
];

export function detectPolicyViolation(
  rawText: string,
  options: ViolationDetectionOptions = {}
): PolicyViolationResult {
  const text = String(rawText || '');
  if (!text.trim() || isEncryptedPayloadText(text)) {
    return {
      severity: 'none',
      shouldBlock: false,
      shouldWarn: false,
      matches: [],
      primaryReason: '',
      summaryText: '',
    };
  }

  const { lower, compact } = normalizeTextForPolicyCheck(text);
  const matches: PolicyViolationMatch[] = [];
  const seenRuleIds = new Set<string>();

  const addMatch = (match: PolicyViolationMatch) => {
    if (seenRuleIds.has(match.ruleId)) return;
    seenRuleIds.add(match.ruleId);
    matches.push(match);
  };

  for (const rule of RULES) {
    const matched = rule.patterns.some((re) => {
      if (re.test(lower)) return true;
      if (rule.useCompactMatch && re.test(compact)) return true;
      return false;
    });
    if (matched) {
      addMatch({
        ruleId: rule.id,
        category: rule.category,
        categoryLabel: CATEGORY_LABELS[rule.category],
        severity: rule.severity,
        reason: rule.reason,
        termsClause: rule.termsClause,
      });
    }
  }

  // URL spam / link flooding check
  const urlMatches = lower.match(/https?:\/\/[^\s　]+/gi) || [];
  const maxUrlsWarning = options.maxUrlsWarning ?? (options.context === 'blog' ? 20 : 4);
  const maxUrlsBlock = options.maxUrlsBlock ?? (options.context === 'blog' ? 40 : 8);
  if (urlMatches.length >= maxUrlsBlock) {
    addMatch({
      ruleId: 'spam_excessive_urls_block',
      category: 'spam_or_bot',
      categoryLabel: CATEGORY_LABELS.spam_or_bot,
      severity: 'block',
      termsClause: '利用規約 第3条（スパム・迷惑誘導の禁止）',
      reason: `短文内に過剰な数のURL（${urlMatches.length}件）が含まれており、スパム投稿と判定されました。`,
    });
  } else if (urlMatches.length >= maxUrlsWarning) {
    addMatch({
      ruleId: 'spam_multiple_urls_warn',
      category: 'spam_or_bot',
      categoryLabel: CATEGORY_LABELS.spam_or_bot,
      severity: 'warning',
      termsClause: '利用規約 第3条（スパム・迷惑誘導の禁止）',
      reason: `多数のURL（${urlMatches.length}件）が含まれています。スパムや不審な外部誘導と誤解されないようご注意ください。`,
    });
  }

  // Extreme single character flooding (e.g., 45+ identical non-whitespace non-separator characters)
  if (/([^\sー\-=*#・.。!！?？wｗ])\1{44,}/i.test(lower)) {
    addMatch({
      ruleId: 'spam_character_flood',
      category: 'spam_or_bot',
      categoryLabel: CATEGORY_LABELS.spam_or_bot,
      severity: 'warning',
      termsClause: '利用規約 第3条（迷惑行為・荒らしの禁止）',
      reason: '同一文字の極端な連続入力が検知されました。視認性を著しく損なう連投はお控えください。',
    });
  }

  const hasBlock = matches.some((m) => m.severity === 'block');
  const hasWarn = matches.some((m) => m.severity === 'warning');
  const severity: PolicyViolationSeverity = hasBlock ? 'block' : hasWarn ? 'warning' : 'none';

  // Sort block matches before warning matches
  matches.sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === 'block' ? -1 : 1;
  });

  const primaryReason = matches[0]?.reason || '';
  const summaryText = matches.map((m) => `[${m.categoryLabel}] ${m.reason}`).join(' / ');

  return {
    severity,
    shouldBlock: severity === 'block',
    shouldWarn: severity === 'warning',
    matches,
    primaryReason,
    summaryText,
  };
}

// ---------------------------------------------------------------------------
// Client-side rate / duplicate spam burst guard
// ---------------------------------------------------------------------------

interface RecentSubmissionEntry {
  textKey: string;
  at: number;
}

const recentSubmissionsByScope = new Map<string, RecentSubmissionEntry[]>();

export function resetSpamBurstHistory(scope?: string): void {
  if (scope) {
    recentSubmissionsByScope.delete(scope);
  } else {
    recentSubmissionsByScope.clear();
  }
}

export function checkAndRecordSpamBurst(
  scope: string,
  rawText: string,
  nowMs = Date.now(),
  record = true
): PolicyViolationResult | null {
  const { compact } = normalizeTextForPolicyCheck(rawText);
  const windowMs = 20_000;
  const rapidWindowMs = 10_000;
  const existing = (recentSubmissionsByScope.get(scope) || []).filter((e) => nowMs - e.at <= windowMs);

  const recent10sCount = existing.filter((e) => nowMs - e.at <= rapidWindowMs).length;
  const duplicateCount = compact ? existing.filter((e) => e.textKey === compact).length : 0;

  if (record && compact) {
    existing.push({ textKey: compact, at: nowMs });
    recentSubmissionsByScope.set(scope, existing.slice(-20));
  }

  if (duplicateCount >= 2) {
    const match: PolicyViolationMatch = {
      ruleId: 'spam_duplicate_burst',
      category: 'spam_or_bot',
      categoryLabel: CATEGORY_LABELS.spam_or_bot,
      severity: 'block',
      termsClause: '利用規約 第3条（スパム・連続投稿の禁止）',
      reason: '同一内容のメッセージ・投稿が短時間に連続送信されました（スパム防止のため一時制限）。',
    };
    return {
      severity: 'block',
      shouldBlock: true,
      shouldWarn: false,
      matches: [match],
      primaryReason: match.reason,
      summaryText: `[${match.categoryLabel}] ${match.reason}`,
    };
  }

  if (recent10sCount >= 7) {
    const match: PolicyViolationMatch = {
      ruleId: 'spam_rate_burst_block',
      category: 'spam_or_bot',
      categoryLabel: CATEGORY_LABELS.spam_or_bot,
      severity: 'block',
      termsClause: '利用規約 第3条（ボット・連続連投の禁止）',
      reason: '短時間に投稿が集中しています。数秒おいてから再度送信してください。',
    };
    return {
      severity: 'block',
      shouldBlock: true,
      shouldWarn: false,
      matches: [match],
      primaryReason: match.reason,
      summaryText: `[${match.categoryLabel}] ${match.reason}`,
    };
  }

  if (recent10sCount >= 5) {
    const match: PolicyViolationMatch = {
      ruleId: 'spam_rate_burst_warn',
      category: 'spam_or_bot',
      categoryLabel: CATEGORY_LABELS.spam_or_bot,
      severity: 'warning',
      termsClause: '利用規約 第3条（連続投稿に関する注意）',
      reason: '連続した投稿が続いています。連投によるスパム判定を避けるため少し間隔を空けてください。',
    };
    return {
      severity: 'warning',
      shouldBlock: false,
      shouldWarn: true,
      matches: [match],
      primaryReason: match.reason,
      summaryText: `[${match.categoryLabel}] ${match.reason}`,
    };
  }

  return null;
}

export function mergeViolationResults(
  a: PolicyViolationResult,
  b: PolicyViolationResult | null
): PolicyViolationResult {
  if (!b || b.severity === 'none') return a;
  if (a.severity === 'none') return b;

  const combined: PolicyViolationMatch[] = [...a.matches];
  const seen = new Set(a.matches.map((m) => m.ruleId));
  for (const m of b.matches) {
    if (!seen.has(m.ruleId)) {
      seen.add(m.ruleId);
      combined.push(m);
    }
  }
  combined.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'block' ? -1 : 1));
  const severity: PolicyViolationSeverity = combined.some((m) => m.severity === 'block')
    ? 'block'
    : combined.some((m) => m.severity === 'warning')
      ? 'warning'
      : 'none';

  return {
    severity,
    shouldBlock: severity === 'block',
    shouldWarn: severity === 'warning',
    matches: combined,
    primaryReason: combined[0]?.reason || '',
    summaryText: combined.map((m) => `[${m.categoryLabel}] ${m.reason}`).join(' / '),
  };
}

// ---------------------------------------------------------------------------
// Admin Content Scanner helper (Public / Non-E2EE content only)
// ---------------------------------------------------------------------------

export interface ScannableContentInput {
  id: string;
  kind: 'tweet' | 'message' | 'reply' | 'blog';
  userId: string;
  text: string;
  title?: string;
  roomId?: string;
  time?: number;
}

export interface PolicyScanFinding {
  id: string;
  kind: 'tweet' | 'message' | 'reply' | 'blog';
  userId: string;
  excerpt: string;
  roomId?: string;
  time: number;
  result: PolicyViolationResult;
}

export function scanPublicContentForViolations(items: ScannableContentInput[]): PolicyScanFinding[] {
  const findings: PolicyScanFinding[] = [];
  for (const item of items) {
    if (!item?.id || !item.text) continue;
    // Never attempt to scan E2EE ciphertext or confidential rooms
    if (item.roomId && (item.roomId.startsWith('dm_') || item.roomId.startsWith('pri_'))) {
      continue;
    }
    if (isEncryptedPayloadText(item.text)) continue;

    const combinedText = item.title ? `${item.title}\n${item.text}` : item.text;
    const context = item.kind === 'blog' ? 'blog' : item.kind;
    const result = detectPolicyViolation(combinedText, { context });
    if (result.severity !== 'none') {
      findings.push({
        id: item.id,
        kind: item.kind,
        userId: item.userId || 'unknown',
        excerpt: combinedText.replace(/\s+/g, ' ').trim().slice(0, 220),
        roomId: item.roomId,
        time: Number(item.time) || 0,
        result,
      });
    }
  }

  findings.sort((a, b) => {
    if (a.result.severity !== b.result.severity) {
      return a.result.severity === 'block' ? -1 : 1;
    }
    return b.time - a.time;
  });

  return findings;
}
