import {
  buildCreatorCatalog,
  DEFAULT_CARD_FRAMES,
  encodeEmojiReactionKey,
  encodePackStickerReactionKey,
  formatRemainingDuration,
  getCardFrameInlineStyle,
  getMissionCooldownRemainingMs,
  getReactionEntries,
  getShopItemCreators,
  isFrameUnlocked,
  isShopItemCreator,
  isSpotlightActive,
  MISSION_COOLDOWN_MS,
  normalizeShopCoCreators,
  resolveCardFrame,
  resolveStickerReactionDisplay,
  sanitizeFrameBackground,
  sanitizeFrameColor,
} from './creatorEconomy';

describe('creatorEconomy helpers', () => {
  test('encodes and resolves emoji and sticker reaction keys deterministically', () => {
    const emojiKey = encodeEmojiReactionKey('🔥');
    expect(emojiKey.startsWith('e_')).toBe(true);
    const resolvedEmoji = resolveStickerReactionDisplay(emojiKey);
    expect(resolvedEmoji.kind).toBe('emoji');
    expect(resolvedEmoji.textLabel).toBe('🔥');

    const stickerKey = encodePackStickerReactionKey('pack_1', 2);
    expect(stickerKey).toBe('s_pack_1_2');
    const resolvedSticker = resolveStickerReactionDisplay(stickerKey, [
      { id: 'pack_1', name: 'Test Pack', price: 30, creator: 'alice', items: ['😀', '😎', '🎉'] },
    ]);
    expect(resolvedSticker.packId).toBe('pack_1');
    expect(resolvedSticker.textLabel).toBe('🎉');
    expect(resolvedSticker.creatorId).toBe('alice');
  });

  test('aggregates and sorts reaction entries descending by count', () => {
    const entries = getReactionEntries({
      e_2764: { alice: true, bob: false },
      e_1f525: { alice: true, bob: true, charlie: true },
    });
    expect(entries.map((e) => [e.key, e.count])).toEqual([
      ['e_1f525', 3],
      ['e_2764', 1],
    ]);
  });

  test('checks frame unlocks for free starter vs paid frames', () => {
    const starter = DEFAULT_CARD_FRAMES[0];
    expect(isFrameUnlocked({}, starter.id)).toBe(true);
    expect(isFrameUnlocked({ unlockedFrames: {} }, 'frame_amber_journal', 45)).toBe(false);
    expect(isFrameUnlocked({ unlockedFrames: { frame_amber_journal: true } }, 'frame_amber_journal', 45)).toBe(true);
    expect(resolveCardFrame('frame_amber_journal')?.name).toBe('アンバー・ジャーナル');
  });

  test('calculates mission cooldowns accurately against 20-hour window', () => {
    const now = 1700000000000;
    expect(getMissionCooldownRemainingMs({}, 'lastTweetMissionAt', now)).toBe(0);
    expect(
      getMissionCooldownRemainingMs({ lastTweetMissionAt: now - 5 * 60 * 60 * 1000 }, 'lastTweetMissionAt', now)
    ).toBe(MISSION_COOLDOWN_MS - 5 * 60 * 60 * 1000);
    expect(formatRemainingDuration(0)).toBe('受取可能');
    expect(formatRemainingDuration(90 * 60 * 1000)).toBe('あと1時間30分');
  });

  test('evaluates spotlight boost expiration and summarizes creator sales', () => {
    const now = 1700000000000;
    expect(isSpotlightActive({ expiresAt: now + 1000 }, now)).toBe(true);
    expect(isSpotlightActive({ expiresAt: now - 1 }, now)).toBe(false);

    const summary = buildCreatorCatalog(
      'alice',
      [
        { id: 's1', creator: 'alice', salesCount: 3 },
        { id: 's2', creator: 'bob', coCreators: ['alice'], salesCount: 5 },
        { id: 's3', creator: 'bob', salesCount: 99 },
      ],
      [{ id: 't1', creator: 'alice', salesCount: 2 }],
      [{ id: 'f1', name: 'F1', price: 20, icon: '✨', creator: 'carol', coCreators: ['alice'], salesCount: 4, frameConfig: DEFAULT_CARD_FRAMES[0].frameConfig }]
    );
    expect(summary.itemCount).toBe(4);
    expect(summary.totalSales).toBe(14);
  });

  test('normalizes and deduplicates shop co-creators while excluding lead creator', () => {
    expect(
      normalizeShopCoCreators(['bob', 'alice', 'bob', 'invalid handle!', 'c', 'd', 'e', 'f', 'g'], 'alice')
    ).toEqual(['bob', 'c', 'd', 'e', 'f']);
    expect(getShopItemCreators({ creator: 'alice', coCreators: ['bob', 'alice'] })).toEqual(['alice', 'bob']);
    expect(isShopItemCreator({ creator: 'alice', coCreators: ['bob'] }, 'bob')).toBe(true);
    expect(isShopItemCreator({ creator: 'alice', coCreators: ['bob'] }, 'dave')).toBe(false);
  });

  test('sanitizes frame colors and gradients against CSS injection and url() tracking', () => {
    expect(sanitizeFrameColor('#7c3aed')).toBe('#7c3aed');
    expect(sanitizeFrameColor('rgba(124, 58, 237, 0.35)')).toBe('rgba(124, 58, 237, 0.35)');
    expect(sanitizeFrameColor('red; background: url(https://evil.example)')).toBeUndefined();
    expect(sanitizeFrameColor('var(--secret)')).toBeUndefined();

    const validGrad = DEFAULT_CARD_FRAMES[0].frameConfig.bgLight;
    expect(sanitizeFrameBackground(validGrad)).toBe(validGrad);
    expect(sanitizeFrameBackground('url(https://evil.example/pixel.png)')).toBeUndefined();
    expect(sanitizeFrameBackground('linear-gradient(135deg, url(https://evil.example), #fff)')).toBeUndefined();
    expect(sanitizeFrameBackground('expression(alert(1))')).toBeUndefined();

    expect(
      getCardFrameInlineStyle('malicious_frame', [
        {
          id: 'malicious_frame',
          name: 'Bad',
          price: 10,
          icon: '⚠️',
          frameConfig: {
            accent: 'red;position:fixed',
            bgLight: 'url(https://evil.example/track.png)',
            bgDark: 'url(https://evil.example/track.png)',
            borderLight: 'expression(1)',
            borderDark: 'var(--x)',
          },
        },
      ])
    ).toBeUndefined();

    const royalStyle = getCardFrameInlineStyle('frame_royal_velvet', [], 'dark');
    expect(royalStyle?.borderWidth).toBe('2px');
    expect(typeof royalStyle?.boxShadow).toBe('string');
    expect(royalStyle?.boxShadow).toContain('rgba(');
  });
});
