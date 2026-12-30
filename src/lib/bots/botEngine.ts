import { safeStorage } from '../storage/storage';

export type StandardBotId = 'std_translate' | 'std_calc' | 'std_dice' | 'std_utility';

export type BotTriggerType = 'command' | 'contains' | 'startsWith' | 'regex';

export type BotRoomScope = 'all_private' | 'dm' | 'pri' | 'selected';

export interface BotRule {
  id: string;
  triggerType: BotTriggerType;
  pattern: string;
  response: string;
}

export interface BotRecord {
  id: string;
  ownerId: string;
  ownerUid: string;
  kind: 'custom' | 'self';
  name: string;
  icon: string;
  description: string;
  enabled: boolean;
  roomScope: BotRoomScope;
  roomIds: string[];
  shareReply: boolean;
  prefix: string;
  rules: BotRule[];
  code: string;
  stateJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface BotMessageContext {
  roomId: string;
  roomType: 'dm' | 'pri';
  text: string;
  userId: string;
  now?: Date;
}

export interface BotReply {
  botName: string;
  botIcon: string;
  text: string;
  shareReply: boolean;
  source: 'standard' | 'custom' | 'self';
}

export interface StandardBotMeta {
  id: StandardBotId;
  icon: string;
  nameKey: string;
  descKey: string;
  commands: string[];
}

export const STANDARD_BOTS: StandardBotMeta[] = [
  {
    id: 'std_translate',
    icon: '🌐',
    nameKey: 'bot.std.translate.name',
    descKey: 'bot.std.translate.desc',
    commands: ['/tr en こんにちは', '/tr ja Hello world'],
  },
  {
    id: 'std_calc',
    icon: '🧮',
    nameKey: 'bot.std.calc.name',
    descKey: 'bot.std.calc.desc',
    commands: ['/calc (12 + 8) * 3', '/calc 2 ^ 10'],
  },
  {
    id: 'std_dice',
    icon: '🎲',
    nameKey: 'bot.std.dice.name',
    descKey: 'bot.std.dice.desc',
    commands: ['/dice 2d6', '/choice ラーメン カレー 寿司', '/coin'],
  },
  {
    id: 'std_utility',
    icon: '🧰',
    nameKey: 'bot.std.utility.name',
    descKey: 'bot.std.utility.desc',
    commands: ['/time', '/count テキスト', '/help'],
  },
];

export const DEFAULT_ENABLED_STANDARD_BOTS: StandardBotId[] = [
  'std_translate',
  'std_calc',
  'std_dice',
  'std_utility',
];

export interface SelfBotTemplate {
  id: string;
  labelKey: string;
  name: string;
  icon: string;
  code: string;
}

export const SELF_BOT_TEMPLATES: SelfBotTemplate[] = [
  {
    id: 'greeting',
    labelKey: 'bot.template.greeting',
    name: 'Greeting Self-Bot',
    icon: '👋',
    code: `// msg: { text, userId, roomId, roomType, now }
// ctx: { reply(text), store: { get(k), set(k, v) } }
const text = msg.text.trim();
if (text === '!hello' || text === 'おはよ') {
  ctx.reply('こんにちは、' + msg.userId + ' さん！');
}`,
  },
  {
    id: 'counter',
    labelKey: 'bot.template.counter',
    name: 'Counter Self-Bot',
    icon: '📊',
    code: `const text = msg.text.trim();
if (text === '!count') {
  const n = (Number(ctx.store.get('hits')) || 0) + 1;
  ctx.store.set('hits', n);
  ctx.reply('カウント: ' + n + ' 回目');
}
if (text === '!reset') {
  ctx.store.set('hits', 0);
  ctx.reply('カウントをリセットしました');
}`,
  },
  {
    id: 'gacha',
    labelKey: 'bot.template.gacha',
    name: 'Gacha Self-Bot',
    icon: '🎰',
    code: `if (msg.text.trim() === '!gacha') {
  const pool = ['UR ★5', 'SR ★4', 'R ★3', 'R ★3', 'N ★2'];
  const pick = pool[Math.floor(Math.random() * pool.length)];
  ctx.reply('結果: ' + pick);
}`,
  },
  {
    id: 'formatter',
    labelKey: 'bot.template.formatter',
    name: 'Formatter Self-Bot',
    icon: '✍️',
    code: `if (msg.text.startsWith('!upper ')) {
  const body = msg.text.slice(7).trim();
  if (body) ctx.reply(body.toUpperCase());
}
if (msg.text.startsWith('!rev ')) {
  const body = msg.text.slice(5);
  if (body) ctx.reply(Array.from(body).reverse().join(''));
}`,
  },
];

export const MAX_BOT_RULES = 20;
export const MAX_BOT_CODE_LENGTH = 8000;
export const MAX_BOT_STATE_LENGTH = 4096;
export const MAX_BOT_NAME_LENGTH = 40;
export const MAX_BOT_ICON_LENGTH = 8;
export const MAX_BOT_DESC_LENGTH = 160;
export const MAX_BOT_REPLY_LENGTH = 800;

export const ALLOWED_TRANSLATE_LANGS = [
  'ja',
  'en',
  'fr',
  'zh',
  'zh-CN',
  'zh-TW',
  'ko',
  'es',
] as const;

export type TranslateLang = (typeof ALLOWED_TRANSLATE_LANGS)[number];

const STD_BOT_STORAGE_PREFIX = 'wase_std_bots_';

export function isBotEligibleRoom(roomId: string | null | undefined): boolean {
  if (!roomId || typeof roomId !== 'string') return false;
  if (roomId.startsWith('dm_')) return true;
  if (roomId.startsWith('pri_') && roomId !== 'private_rooms') return true;
  return false;
}

export function getBotRoomType(roomId: string): 'dm' | 'pri' | null {
  if (roomId.startsWith('dm_')) return 'dm';
  if (roomId.startsWith('pri_') && roomId !== 'private_rooms') return 'pri';
  return null;
}

export function isBotActiveForRoom(bot: Pick<BotRecord, 'enabled' | 'roomScope' | 'roomIds'>, roomId: string): boolean {
  if (!bot.enabled) return false;
  const roomType = getBotRoomType(roomId);
  if (!roomType) return false;
  if (bot.roomScope === 'all_private') return true;
  if (bot.roomScope === 'dm') return roomType === 'dm';
  if (bot.roomScope === 'pri') return roomType === 'pri';
  if (bot.roomScope === 'selected') {
    return Array.isArray(bot.roomIds) && bot.roomIds.includes(roomId);
  }
  return false;
}

export function loadEnabledStandardBots(userId: string): StandardBotId[] {
  if (!userId) return [...DEFAULT_ENABLED_STANDARD_BOTS];
  try {
    const raw = safeStorage.getItem(`${STD_BOT_STORAGE_PREFIX}${userId}`);
    if (!raw) return [...DEFAULT_ENABLED_STANDARD_BOTS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_ENABLED_STANDARD_BOTS];
    const validSet = new Set<string>(STANDARD_BOTS.map((b) => b.id));
    return parsed.filter((id): id is StandardBotId => typeof id === 'string' && validSet.has(id));
  } catch {
    return [...DEFAULT_ENABLED_STANDARD_BOTS];
  }
}

export function saveEnabledStandardBots(userId: string, ids: StandardBotId[]): void {
  if (!userId) return;
  try {
    const validSet = new Set<string>(STANDARD_BOTS.map((b) => b.id));
    const sanitized = Array.from(new Set(ids.filter((id) => validSet.has(id))));
    safeStorage.setItem(`${STD_BOT_STORAGE_PREFIX}${userId}`, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
}

export function formatBotReplyText(botIcon: string, botName: string, text: string): string {
  const safeIcon = (botIcon || '🤖').slice(0, MAX_BOT_ICON_LENGTH);
  const safeName = (botName || 'Bot').slice(0, MAX_BOT_NAME_LENGTH);
  const body = String(text ?? '').trim().slice(0, MAX_BOT_REPLY_LENGTH);
  return `${safeIcon} [${safeName}] ${body}`;
}

/**
 * Safe recursive-descent arithmetic evaluator.
 * Supports +, -, *, /, %, ^, unary +/-, parentheses, and decimal numbers.
 * Never uses eval or new Function.
 */
export function safeEvalArithmetic(rawExpr: string): { ok: true; value: number } | { ok: false; error: string } {
  const expr = String(rawExpr ?? '').replace(/\s+/g, '');
  if (!expr) return { ok: false, error: '式を入力してください' };
  if (expr.length > 120) return { ok: false, error: '式が長すぎます（最大120文字）' };
  if (!/^[0-9+\-*/%^().]+$/.test(expr)) {
    return { ok: false, error: '使用できない文字が含まれています' };
  }

  let pos = 0;
  let depth = 0;
  const MAX_DEPTH = 32;

  const parseExpression = (): number => {
    let left = parseTerm();
    while (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) {
      const op = expr[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (pos < expr.length && (expr[pos] === '*' || expr[pos] === '/' || expr[pos] === '%')) {
      const op = expr[pos++];
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) {
        throw new Error('0で割ることはできません');
      }
      if (op === '*') left *= right;
      else if (op === '/') left /= right;
      else left %= right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (pos < expr.length && expr[pos] === '^') {
      pos++;
      const exponent = parsePower();
      if (Math.abs(exponent) > 1000) {
        throw new Error('指数が大きすぎます');
      }
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (expr[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (expr[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (expr[pos] === '(') {
      depth++;
      if (depth > MAX_DEPTH) throw new Error('括弧のネストが深すぎます');
      pos++;
      const val = parseExpression();
      if (expr[pos] !== ')') throw new Error('括弧が閉じていません');
      pos++;
      depth--;
      return val;
    }
    const start = pos;
    let seenDot = false;
    while (pos < expr.length && (isDigit(expr[pos]) || expr[pos] === '.')) {
      if (expr[pos] === '.') {
        if (seenDot) throw new Error('数値の形式が不正です');
        seenDot = true;
      }
      pos++;
    }
    if (start === pos) throw new Error('構文エラー');
    const token = expr.slice(start, pos);
    if (token === '.') throw new Error('数値の形式が不正です');
    const num = Number(token);
    if (!Number.isFinite(num)) throw new Error('数値が無効です');
    return num;
  };

  const isDigit = (ch: string): boolean => ch >= '0' && ch <= '9';

  try {
    const value = parseExpression();
    if (pos !== expr.length) return { ok: false, error: '構文エラー' };
    if (!Number.isFinite(value)) return { ok: false, error: '計算結果が範囲外です' };
    const rounded = Math.round(value * 1e10) / 1e10;
    return { ok: true, value: Object.is(rounded, -0) ? 0 : rounded };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '計算エラー' };
  }
}

export function runDiceCommand(argRaw: string, rng: () => number = Math.random): string {
  const arg = (argRaw || '1d6').trim().toLowerCase();
  const match = /^(\d{1,2})d(\d{1,4})$/.exec(arg);
  if (!match) {
    if (/^\d{1,4}$/.test(arg)) {
      const sides = Number(arg);
      if (sides < 2 || sides > 1000) return '面の数は 2〜1000 で指定してください';
      const roll = Math.floor(rng() * sides) + 1;
      return `1d${sides} → ${roll}`;
    }
    return '例: /dice 2d6 / /dice 100';
  }
  const count = Number(match[1]);
  const sides = Number(match[2]);
  if (count < 1 || count > 20) return '個数は 1〜20 で指定してください';
  if (sides < 2 || sides > 1000) return '面の数は 2〜1000 で指定してください';
  const rolls: number[] = [];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const v = Math.floor(rng() * sides) + 1;
    rolls.push(v);
    sum += v;
  }
  if (count === 1) return `1d${sides} → ${sum}`;
  return `${count}d${sides} → [${rolls.join(', ')}] = ${sum}`;
}

export function renderBotTemplate(
  template: string,
  ctx: BotMessageContext,
  args = '',
  rng: () => number = Math.random
): string {
  const now = ctx.now ?? new Date();
  const timeStr = now.toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return String(template ?? '')
    .replace(/\{\{random:([^}]+)\}\}/g, (_, choices: string) => {
      const items = choices
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.length === 0) return '';
      return items[Math.floor(rng() * items.length)];
    })
    .replace(/\{\{user\}\}/g, ctx.userId)
    .replace(/\{\{text\}\}/g, ctx.text)
    .replace(/\{\{args\}\}/g, args)
    .replace(/\{\{room\}\}/g, ctx.roomId)
    .replace(/\{\{time\}\}/g, timeStr)
    .slice(0, MAX_BOT_REPLY_LENGTH);
}

export function isSafeRegexPattern(pattern: string): boolean {
  if (!pattern || pattern.length > 80) return false;
  // Reject nested quantifiers, quantified alternations, and backreferences to guard against ReDoS.
  if (/(\+|\*|\{[0-9,]+\})\s*\)(\+|\*|\{[0-9,]+\})/.test(pattern)) return false;
  if (/\([^)]*(\+|\*|\{[0-9,]+\})[^)]*\)\s*(\+|\*|\?|\{[0-9,]+\})/.test(pattern)) return false;
  if (/\([^)]*\|[^)]*\)\s*(\+|\*|\?|\{[0-9,]+\})/.test(pattern)) return false;
  if (/\\[1-9]/.test(pattern)) return false;
  const quantifierMatches = pattern.match(/(?<!\\)(\+|\*|\{[0-9,]+\})/g);
  if (quantifierMatches && quantifierMatches.length > 6) return false;
  return true;
}

export function evaluateCustomBot(
  bot: BotRecord,
  ctx: BotMessageContext,
  rng: () => number = Math.random
): BotReply[] {
  if (!isBotActiveForRoom(bot, ctx.roomId)) return [];
  if (bot.kind !== 'custom' || !Array.isArray(bot.rules)) return [];

  const text = ctx.text.trim();
  if (!text) return [];
  const prefix = (bot.prefix || '').trim();
  const replies: BotReply[] = [];

  for (const rule of bot.rules.slice(0, MAX_BOT_RULES)) {
    const pattern = String(rule.pattern ?? '').trim();
    const response = String(rule.response ?? '').trim();
    if (!pattern || !response) continue;

    let matched = false;
    let args = '';

    if (rule.triggerType === 'command') {
      const fullCmd = pattern.startsWith(prefix) || !prefix ? pattern : `${prefix}${pattern}`;
      if (text === fullCmd) {
        matched = true;
        args = '';
      } else if (text.startsWith(`${fullCmd} `)) {
        matched = true;
        args = text.slice(fullCmd.length + 1).trim();
      }
    } else if (rule.triggerType === 'startsWith') {
      if (text.startsWith(pattern)) {
        matched = true;
        args = text.slice(pattern.length).trim();
      }
    } else if (rule.triggerType === 'contains') {
      if (text.toLowerCase().includes(pattern.toLowerCase())) {
        matched = true;
        args = text;
      }
    } else if (rule.triggerType === 'regex') {
      if (isSafeRegexPattern(pattern)) {
        try {
          const re = new RegExp(pattern, 'i');
          const m = re.exec(text.slice(0, 300));
          if (m) {
            matched = true;
            args = m[1] ?? m[0] ?? '';
          }
        } catch {
          matched = false;
        }
      }
    }

    if (matched) {
      const rendered = renderBotTemplate(response, ctx, args, rng);
      if (rendered.trim()) {
        replies.push({
          botName: bot.name,
          botIcon: bot.icon || '🤖',
          text: rendered,
          shareReply: bot.shareReply,
          source: 'custom',
        });
      }
      if (replies.length >= 2) break;
    }
  }

  return replies;
}

export type TranslateFn = (
  text: string,
  targetLang: TranslateLang,
  sourceLang?: string
) => Promise<{ ok: true; translatedText: string } | { ok: false; error: string }>;

function normalizeTranslateLang(raw: string): TranslateLang | null {
  const lower = raw.trim().toLowerCase();
  const map: Record<string, TranslateLang> = {
    ja: 'ja',
    jp: 'ja',
    en: 'en',
    fr: 'fr',
    zh: 'zh',
    'zh-cn': 'zh-CN',
    'zh-tw': 'zh-TW',
    ko: 'ko',
    es: 'es',
  };
  return map[lower] ?? null;
}

export async function runStandardBotCommand(
  enabledIds: StandardBotId[],
  ctx: BotMessageContext,
  translateFn: TranslateFn,
  rng: () => number = Math.random
): Promise<BotReply | null> {
  const trimmed = ctx.text.trim();
  if (!trimmed.startsWith('/')) return null;

  const firstSpace = trimmed.indexOf(' ');
  const cmd = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
  const rest = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();
  const enabled = new Set(enabledIds);

  // Translation bot
  if (enabled.has('std_translate') && (cmd === '/tr' || cmd === '/translate')) {
    const parts = rest.split(/\s+/);
    const langToken = parts[0] || '';
    const lang = normalizeTranslateLang(langToken);
    if (!lang || parts.length < 2) {
      return {
        botName: '翻訳Bot',
        botIcon: '🌐',
        text: '使い方: /tr <言語コード> <テキスト>\n言語: ja / en / fr / zh / zh-TW / ko / es',
        shareReply: false,
        source: 'standard',
      };
    }
    const sourceText = rest.slice(langToken.length).trim().slice(0, 500);
    if (!sourceText) {
      return {
        botName: '翻訳Bot',
        botIcon: '🌐',
        text: '翻訳するテキストを入力してください',
        shareReply: false,
        source: 'standard',
      };
    }
    const result = await translateFn(sourceText, lang);
    if (result.ok === false) {
      return {
        botName: '翻訳Bot',
        botIcon: '🌐',
        text: `翻訳できませんでした: ${result.error}`,
        shareReply: false,
        source: 'standard',
      };
    }
    return {
      botName: '翻訳Bot',
      botIcon: '🌐',
      text: `(${lang}) ${result.translatedText}`,
      shareReply: true,
      source: 'standard',
    };
  }

  // Calculator bot
  if (enabled.has('std_calc') && cmd === '/calc') {
    const res = safeEvalArithmetic(rest);
    if (res.ok === false) {
      return {
        botName: '計算Bot',
        botIcon: '🧮',
        text: `${res.error}（例: /calc (12 + 8) * 3）`,
        shareReply: false,
        source: 'standard',
      };
    }
    return {
      botName: '計算Bot',
      botIcon: '🧮',
      text: `${rest} = ${res.value}`,
      shareReply: true,
      source: 'standard',
    };
  }

  // Dice / Choice / Coin bot
  if (enabled.has('std_dice') && cmd === '/dice') {
    return {
      botName: 'ダイスBot',
      botIcon: '🎲',
      text: runDiceCommand(rest, rng),
      shareReply: true,
      source: 'standard',
    };
  }
  if (enabled.has('std_dice') && cmd === '/choice') {
    const options = rest
      .split(/[\s,、/／]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (options.length < 2) {
      return {
        botName: 'ダイスBot',
        botIcon: '🎲',
        text: '使い方: /choice 選択肢1 選択肢2 ...',
        shareReply: false,
        source: 'standard',
      };
    }
    const pick = options[Math.floor(rng() * options.length)];
    return {
      botName: 'ダイスBot',
      botIcon: '🎲',
      text: `選びました → ${pick}`,
      shareReply: true,
      source: 'standard',
    };
  }
  if (enabled.has('std_dice') && cmd === '/coin') {
    const face = rng() < 0.5 ? '表 (Heads)' : '裏 (Tails)';
    return {
      botName: 'ダイスBot',
      botIcon: '🎲',
      text: `コイントス → ${face}`,
      shareReply: true,
      source: 'standard',
    };
  }

  // Utility bot
  if (enabled.has('std_utility') && cmd === '/time') {
    const now = ctx.now ?? new Date();
    const formatted = now.toLocaleString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return {
      botName: 'ユーティリティBot',
      botIcon: '🧰',
      text: `現在時刻: ${formatted}`,
      shareReply: false,
      source: 'standard',
    };
  }
  if (enabled.has('std_utility') && cmd === '/count') {
    const charCount = Array.from(rest).length;
    const noSpaceCount = Array.from(rest.replace(/\s+/g, '')).length;
    return {
      botName: 'ユーティリティBot',
      botIcon: '🧰',
      text: `文字数: ${charCount}（空白除く: ${noSpaceCount}）`,
      shareReply: false,
      source: 'standard',
    };
  }
  if (enabled.has('std_utility') && (cmd === '/help' || cmd === '/bot')) {
    const lines: string[] = ['利用可能な標準Botコマンド:'];
    if (enabled.has('std_translate')) lines.push('• /tr <ja|en|fr|zh|zh-TW|ko|es> <テキスト>');
    if (enabled.has('std_calc')) lines.push('• /calc <数式>');
    if (enabled.has('std_dice')) lines.push('• /dice [NdM] / /choice <A B ...> / /coin');
    if (enabled.has('std_utility')) lines.push('• /time / /count <テキスト> / /help');
    return {
      botName: 'ユーティリティBot',
      botIcon: '🧰',
      text: lines.join('\n'),
      shareReply: false,
      source: 'standard',
    };
  }

  return null;
}
