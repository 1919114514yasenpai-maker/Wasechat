import {
  checkAndRecordSpamBurst,
  detectPolicyViolation,
  isEncryptedPayloadText,
  resetSpamBurstHistory,
  scanPublicContentForViolations,
} from './policyViolationDetector';

describe('policyViolationDetector', () => {
  beforeEach(() => {
    resetSpamBurstHistory();
  });

  describe('detectPolicyViolation - true positives', () => {
    it('blocks severe harassment / threats and evasion via zero-width or full-width characters', () => {
      const res1 = detectPolicyViolation('今すぐ死ねよ');
      expect(res1.severity).toBe('block');
      expect(res1.shouldBlock).toBe(true);
      expect(res1.matches[0]?.category).toBe('harassment');

      const res2 = detectPolicyViolation('お前の家特定した、凸ってやる');
      expect(res2.severity).toBe('block');

      const res3 = detectPolicyViolation('おまえのパ\u200Bス\u200Bフ\u200Bレ\u200Bー\u200Bズを教えて');
      expect(res3.severity).toBe('block');
      expect(res3.matches[0]?.category).toBe('impersonation_or_fraud');
    });

    it('blocks account trading, illegal solicitation, cheat bots, and XSS scripts', () => {
      expect(detectPolicyViolation('アカウント販売します DMきて').severity).toBe('block');
      expect(detectPolicyViolation('高額闇バイト 受け子募集').severity).toBe('block');
      expect(detectPolicyViolation('コイン増殖ツール配布します').severity).toBe('block');
      expect(detectPolicyViolation('<script>alert(1)</script>').severity).toBe('block');
      expect(detectPolicyViolation('javascript:fetch("https://evil.test")').severity).toBe('block');
    });

    it('warns on abusive language, excessive URLs, and PII risk', () => {
      const warnAbuse = detectPolicyViolation('ほんとクズ野郎だな');
      expect(warnAbuse.severity).toBe('warning');
      expect(warnAbuse.shouldWarn).toBe(true);

      const warnUrls = detectPolicyViolation(
        'https://a.example https://b.example https://c.example https://d.example'
      );
      expect(warnUrls.severity).toBe('warning');
      expect(warnUrls.matches[0]?.category).toBe('spam_or_bot');

      const warnPii = detectPolicyViolation('本名と電話番号 090-1234-5678 を公開します');
      expect(warnPii.severity).toBe('warning');
      expect(warnPii.matches[0]?.category).toBe('pii_risk');
    });
  });

  describe('detectPolicyViolation - false positive protection & E2EE bypass', () => {
    it('allows normal Japanese conversations without false positives', () => {
      const safeMessages = [
        '今日シネマで映画見ようよ！',
        '明日忙しいね、また連絡するね！',
        'パスキーの設定とE2EEバックアップ完了した！',
        'テスト送信です。おはようございます！',
        '友達とカフェに行って研究の話をしました。',
        'ブログの下書き保存したよ https://wasechat.example/blog/1',
      ];
      for (const msg of safeMessages) {
        const res = detectPolicyViolation(msg);
        expect(res.severity).toBe('none');
      }
    });

    it('never flags encrypted E2EE payloads', () => {
      expect(isEncryptedPayloadText('e2ee:v1:abc123def456')).toBe(true);
      expect(detectPolicyViolation('e2ee:v1:abc123def456').severity).toBe('none');
      expect(detectPolicyViolation('e2eeimg:v1:xyz789').severity).toBe('none');
    });
  });

  describe('checkAndRecordSpamBurst', () => {
    it('detects duplicate spamming within 20s window', () => {
      const now = 1_700_000_000_000;
      expect(checkAndRecordSpamBurst('public:user1', '同じメッセージです', now)).toBeNull();
      expect(checkAndRecordSpamBurst('public:user1', '同じメッセージです', now + 1000)).toBeNull();
      const third = checkAndRecordSpamBurst('public:user1', '同じメッセージです', now + 2000);
      expect(third?.severity).toBe('block');
      expect(third?.shouldBlock).toBe(true);
    });
  });

  describe('scanPublicContentForViolations', () => {
    it('skips confidential dm_/pri_ rooms and sorts severe findings first', () => {
      const findings = scanPublicContentForViolations([
        {
          id: 'm1',
          kind: 'message',
          userId: 'alice',
          roomId: 'dm_alice_bob',
          text: '今すぐ死ねよ',
          time: 1000,
        },
        {
          id: 't1',
          kind: 'tweet',
          userId: 'bob',
          text: 'クズ野郎',
          time: 2000,
        },
        {
          id: 't2',
          kind: 'tweet',
          userId: 'eve',
          text: 'アカウント販売します',
          time: 1500,
        },
        {
          id: 't3',
          kind: 'tweet',
          userId: 'carol',
          text: '普通のつぶやきです',
          time: 3000,
        },
      ]);

      expect(findings).toHaveLength(2);
      expect(findings[0].id).toBe('t2');
      expect(findings[0].result.severity).toBe('block');
      expect(findings[1].id).toBe('t1');
      expect(findings[1].result.severity).toBe('warning');
    });
  });
});
