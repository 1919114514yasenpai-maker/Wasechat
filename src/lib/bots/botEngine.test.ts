import {
  isBotEligibleRoom,
  isBotActiveForRoom,
  safeEvalArithmetic,
  runDiceCommand,
  renderBotTemplate,
  evaluateCustomBot,
  runStandardBotCommand,
  type BotRecord,
} from './botEngine';
import {
  COMPILED_SELFBOT_LANG_MAX_LENGTH,
  fromWaseChatContext,
  isSelfBotLangSource,
  prepareSelfBotSandboxCode,
  runSelfBotLang,
  SELFBOT_LANG_HEADER_PREFIX,
  SELFBOT_LANG_TEMPLATES,
  withSelfBotLangHeader,
} from './botScript';

const baseCustomBot = (overrides: Partial<BotRecord> = {}): BotRecord => ({
  id: 'bot_1',
  ownerId: 'alice',
  ownerUid: 'uid_alice',
  kind: 'custom',
  name: 'テストBot',
  icon: '🤖',
  description: '',
  enabled: true,
  roomScope: 'all_private',
  roomIds: [],
  shareReply: true,
  prefix: '!',
  rules: [],
  code: '',
  stateJson: '{}',
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

describe('botEngine', () => {
  it('restricts bot eligibility strictly to DM and private rooms', () => {
    expect(isBotEligibleRoom('dm_alice_bob')).toBe(true);
    expect(isBotEligibleRoom('pri_room123')).toBe(true);
    expect(isBotEligibleRoom('private_rooms')).toBe(false);
    expect(isBotEligibleRoom('main')).toBe(false);
    expect(isBotEligibleRoom('waseda_general')).toBe(false);
    expect(isBotEligibleRoom('')).toBe(false);
    expect(isBotEligibleRoom(null)).toBe(false);
  });

  it('respects bot room scoping', () => {
    expect(isBotActiveForRoom(baseCustomBot({ roomScope: 'dm' }), 'dm_a_b')).toBe(true);
    expect(isBotActiveForRoom(baseCustomBot({ roomScope: 'dm' }), 'pri_x')).toBe(false);
    expect(isBotActiveForRoom(baseCustomBot({ roomScope: 'pri' }), 'pri_x')).toBe(true);
    expect(isBotActiveForRoom(baseCustomBot({ roomScope: 'pri' }), 'dm_a_b')).toBe(false);
    expect(
      isBotActiveForRoom(baseCustomBot({ roomScope: 'selected', roomIds: ['pri_abc'] }), 'pri_abc')
    ).toBe(true);
    expect(
      isBotActiveForRoom(baseCustomBot({ roomScope: 'selected', roomIds: ['pri_abc'] }), 'pri_xyz')
    ).toBe(false);
    expect(isBotActiveForRoom(baseCustomBot({ enabled: false }), 'dm_a_b')).toBe(false);
  });

  it('safely evaluates arithmetic expressions without eval', () => {
    expect(safeEvalArithmetic('(12 + 8) * 3')).toEqual({ ok: true, value: 60 });
    expect(safeEvalArithmetic('2 ^ 10')).toEqual({ ok: true, value: 1024 });
    expect(safeEvalArithmetic('-5 + 2.5')).toEqual({ ok: true, value: -2.5 });
    expect(safeEvalArithmetic('10 / 0').ok).toBe(false);
    expect(safeEvalArithmetic('alert(1)').ok).toBe(false);
    expect(safeEvalArithmetic('((1+2)').ok).toBe(false);
  });

  it('rolls dice deterministically with custom rng', () => {
    expect(runDiceCommand('2d6', () => 0.5)).toBe('2d6 → [4, 4] = 8');
    expect(runDiceCommand('1d100', () => 0.99)).toBe('1d100 → 100');
    expect(runDiceCommand('99d6', () => 0.1)).toContain('個数は');
  });

  it('renders template variables including random choice', () => {
    const out = renderBotTemplate(
      '{{user}}: {{args}} ({{random:A|B}})',
      { roomId: 'dm_a_b', roomType: 'dm', text: '!hi world', userId: 'alice', now: new Date(2026, 0, 1, 9, 30) },
      'world',
      () => 0
    );
    expect(out).toBe('alice: world (A)');
  });

  it('evaluates custom bot rules and blocks unsafe regexes safely', () => {
    const bot = baseCustomBot({
      rules: [
        { id: 'r1', triggerType: 'command', pattern: 'ping', response: 'pong {{user}}' },
        { id: 'r2', triggerType: 'contains', pattern: 'つかれた', response: 'おつかれさま！' },
        { id: 'r3', triggerType: 'regex', pattern: '(a+)+$', response: 'unsafe' },
        { id: 'r4', triggerType: 'regex', pattern: 'hello\\s+(\\w+)', response: 'hi {{args}}' },
      ],
    });
    const ctx = { roomId: 'dm_a_b', roomType: 'dm' as const, text: '!ping', userId: 'alice' };
    expect(evaluateCustomBot(bot, ctx)).toHaveLength(1);
    expect(evaluateCustomBot(bot, ctx)[0].text).toBe('pong alice');

    const ctx2 = { roomId: 'dm_a_b', roomType: 'dm' as const, text: '今日もつかれた', userId: 'alice' };
    expect(evaluateCustomBot(bot, ctx2)[0].text).toBe('おつかれさま！');

    const ctx3 = { roomId: 'dm_a_b', roomType: 'dm' as const, text: 'hello bob', userId: 'alice' };
    expect(evaluateCustomBot(bot, ctx3)[0].text).toBe('hi bob');

    const ctx4 = { roomId: 'dm_a_b', roomType: 'dm' as const, text: 'aaaaaaaa!', userId: 'alice' };
    expect(evaluateCustomBot(bot, ctx4)).toEqual([]);
  });

  it('runs standard bot commands including translation', async () => {
    const fakeTranslate = async (text: string, targetLang: string) => ({
      ok: true as const,
      translatedText: `[${targetLang}] ${text}`,
    });
    const ctxBase = { roomId: 'dm_a_b', roomType: 'dm' as const, userId: 'alice' };

    const tr = await runStandardBotCommand(
      ['std_translate'],
      { ...ctxBase, text: '/tr en こんにちは' },
      fakeTranslate
    );
    expect(tr?.text).toBe('(en) [en] こんにちは');
    expect(tr?.shareReply).toBe(true);

    const calc = await runStandardBotCommand(
      ['std_calc'],
      { ...ctxBase, text: '/calc 6 * 7' },
      fakeTranslate
    );
    expect(calc?.text).toBe('6 * 7 = 42');

    const disabled = await runStandardBotCommand(
      [],
      { ...ctxBase, text: '/calc 6 * 7' },
      fakeTranslate
    );
    expect(disabled).toBeNull();

    const choice = await runStandardBotCommand(
      ['std_dice'],
      { ...ctxBase, text: '/choice 寿司 カレー' },
      fakeTranslate,
      () => 0.9
    );
    expect(choice?.text).toBe('選びました → カレー');

    const count = await runStandardBotCommand(
      ['std_utility'],
      { ...ctxBase, text: '/count あい う' },
      fakeTranslate
    );
    expect(count?.text).toBe('文字数: 4（空白除く: 3）');
  });

  it('compiles and runs selfbot-lang safely for WaseChat self-bots', () => {
    const wrapped = withSelfBotLangHeader('on command "ping" { reply "pong ${user.name}" }');
    expect(wrapped.startsWith(SELFBOT_LANG_HEADER_PREFIX)).toBe(true);
    expect(isSelfBotLangSource(wrapped)).toBe(true);
    expect(isSelfBotLangSource('ctx.reply("plain js");')).toBe(false);

    const prepLang = prepareSelfBotSandboxCode(wrapped);
    expect(prepLang.ok).toBe(true);
    if (prepLang.ok) {
      expect(prepLang.language).toBe('selfbot-lang');
      expect(prepLang.maxCodeLength).toBe(COMPILED_SELFBOT_LANG_MAX_LENGTH);
      expect(prepLang.code).toContain('__cmdName');
    }

    const prepBad = prepareSelfBotSandboxCode('#!selfbot-lang\non command "hi" {\n  reply "unterminated\n}');
    expect(prepBad.ok).toBe(false);
    if ('error' in prepBad) {
      expect(prepBad.error).toMatch(/^3:\d+/);
    }

    const prepJs = prepareSelfBotSandboxCode('ctx.reply("hi");');
    expect(prepJs.ok).toBe(true);
    if (prepJs.ok) {
      expect(prepJs.language).toBe('js');
    }

    const ev = fromWaseChatContext({ roomId: 'dm_a_b', userId: 'alice', text: '!hello' });
    const runRes = runSelfBotLang(SELFBOT_LANG_TEMPLATES[0].code, ev);
    expect(runRes.ok).toBe(true);
    expect(runRes.replies).toEqual(['こんにちは、alice さん！ (wasechat)']);
  });
});
