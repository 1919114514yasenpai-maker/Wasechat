import {
  DEFAULT_BOT_EXECUTION_LIMITS,
  type AssignTarget,
  type BotCard,
  type BotEvent,
  type BotExecutionLimits,
  type BotScriptOutboundMessage,
  type BotScriptResult,
  type BotScriptRunOptions,
  type ExprNode,
  type FnParam,
  type SourcePos,
  type StmtNode,
} from './ast.js';
import {
  botValueToString,
  compileSafeRegex,
  isBotTruthy,
  isSafeKey,
  normalizeBotCard,
  parseBotCommand,
  parseStoreObject,
  rollDiceExpr,
} from './builtins.js';
import { parseBotScript } from './parser.js';

type BotValue =
  | number
  | string
  | boolean
  | null
  | BotValue[]
  | BotMap
  | BotCallable;

interface BotMap {
  [key: string]: BotValue;
}

interface BotCallable {
  readonly __botFn: true;
  readonly name: string;
  readonly arity?: number;
  call(args: BotValue[], pos: SourcePos): BotValue;
}

function isBotCallable(v: unknown): v is BotCallable {
  return Boolean(v && typeof v === 'object' && (v as BotCallable).__botFn === true);
}

class RuntimeError extends Error {
  readonly line: number;
  readonly column: number;
  constructor(pos: SourcePos, message: string) {
    super(message);
    this.line = pos.line;
    this.column = pos.column;
  }
}

class ReturnSignal {
  readonly value: BotValue;
  constructor(value: BotValue) {
    this.value = value;
  }
}

class BreakSignal {}
class ContinueSignal {}
class StopSignal {}

class Env {
  private readonly values = new Map<string, { value: BotValue; isConst: boolean }>();
  readonly parent: Env | null;

  constructor(parent: Env | null = null) {
    this.parent = parent;
  }

  define(name: string, value: BotValue, isConst: boolean): void {
    this.values.set(name, { value, isConst });
  }

  get(name: string, pos: SourcePos): BotValue {
    const slot = this.values.get(name);
    if (slot) return slot.value;
    if (this.parent) return this.parent.get(name, pos);
    throw new RuntimeError(pos, `未定義の変数 '${name}' です`);
  }

  assign(name: string, value: BotValue, pos: SourcePos): void {
    const slot = this.values.get(name);
    if (slot) {
      if (slot.isConst) {
        throw new RuntimeError(pos, `定数 '${name}' には再代入できません`);
      }
      slot.value = value;
      return;
    }
    if (this.parent) {
      this.parent.assign(name, value, pos);
      return;
    }
    throw new RuntimeError(pos, `未定義の変数 '${name}' に代入しようとしました`);
  }
}

function makeNativeFn(name: string, fn: (args: BotValue[], pos: SourcePos) => BotValue): BotCallable {
  return {
    __botFn: true,
    name,
    call: fn,
  };
}

function toSafeMap(entries: [string, unknown][]): BotMap {
  const obj: BotMap = Object.create(null) as BotMap;
  for (const [k, v] of entries) {
    if (isSafeKey(k)) {
      obj[k] = sanitizeToBotValue(v);
    }
  }
  return obj;
}

function sanitizeToBotValue(raw: unknown, depth = 0): BotValue {
  if (isBotCallable(raw)) return raw;
  if (depth > 8) return null;
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'string' || typeof raw === 'boolean') return raw;
  if (Array.isArray(raw)) return raw.map((x) => sanitizeToBotValue(x, depth + 1));
  if (typeof raw === 'object') {
    const out: BotMap = Object.create(null) as BotMap;
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (isSafeKey(k)) out[k] = sanitizeToBotValue(v, depth + 1);
    }
    return out;
  }
  return String(raw);
}

export function runBotScript(
  source: string,
  event: BotEvent,
  options: BotScriptRunOptions = {}
): BotScriptResult {
  const limits: BotExecutionLimits = {
    ...DEFAULT_BOT_EXECUTION_LIMITS,
    ...(options.limits ?? {}),
  };

  const initialStore = parseStoreObject(options.stateJson);
  const initialStateSerialized = JSON.stringify(initialStore);

  if (typeof source !== 'string' || source.length > limits.maxCodeLength) {
    const msg =
      typeof source !== 'string'
        ? 'コードは文字列である必要があります'
        : `コードが長すぎます（最大 ${limits.maxCodeLength} 文字）`;
    return {
      ok: false,
      replies: [],
      whispers: [],
      outbound: [],
      reactions: [],
      cards: [],
      logs: [],
      stateJson: initialStateSerialized,
      stepsUsed: 0,
      stopped: false,
      matchedTriggers: [],
      diagnostics: [{ line: 1, column: 1, message: msg }],
      error: msg,
    };
  }

  const parsed = parseBotScript(source);
  if (!parsed.ok) {
    const diags = 'diagnostics' in parsed ? parsed.diagnostics : [];
    const first = diags[0];
    return {
      ok: false,
      replies: [],
      whispers: [],
      outbound: [],
      reactions: [],
      cards: [],
      logs: [],
      stateJson: initialStateSerialized,
      stepsUsed: 0,
      stopped: false,
      matchedTriggers: [],
      diagnostics: diags,
      error: first ? `${first.line}:${first.column} ${first.message}` : '構文エラー',
    };
  }

  const rng = options.random ?? Math.random;
  const storeObj: Record<string, BotValue> = { ...(sanitizeToBotValue(initialStore) as BotMap) };
  const replies: string[] = [];
  const whispers: string[] = [];
  const outbound: BotScriptOutboundMessage[] = [];
  const reactions: string[] = [];
  const cards: BotCard[] = [];
  const logs: string[] = [];
  const matchedTriggers: string[] = [];

  const prefixes = event.prefixes?.length ? event.prefixes : event.prefix ? [event.prefix] : ['!', '/'];
  const parsedCmd = parseBotCommand(event.text, prefixes);
  const nowMs = typeof event.now === 'number' && Number.isFinite(event.now) ? event.now : Date.now();
  const eventType = String(event.eventType || 'message').toLowerCase();

  let stepsUsed = 0;
  let callDepth = 0;
  let stopped = false;

  const tick = (pos: SourcePos) => {
    stepsUsed++;
    if (stepsUsed > limits.maxSteps) {
      throw new RuntimeError(pos, `実行ステップ上限（${limits.maxSteps}）を超えました（無限ループの可能性）`);
    }
  };

  const pushReply = (text: unknown, ephemeral: boolean) => {
    const body = botValueToString(text).trim().slice(0, limits.maxReplyLength);
    if (!body) return;
    if (ephemeral) {
      if (whispers.length < limits.maxReplies) whispers.push(body);
    } else if (replies.length < limits.maxReplies) {
      replies.push(body);
    }
  };

  const pushLog = (val: unknown) => {
    if (logs.length >= limits.maxLogs) return;
    logs.push(botValueToString(val).slice(0, limits.maxLogLength));
  };

  const globalEnv = new Env();

  // Context objects
  const userObj = toSafeMap([
    ['id', String(event.user?.id ?? '')],
    ['name', String(event.user?.name ?? event.user?.id ?? '')],
    ['roles', Array.isArray(event.user?.roles) ? event.user.roles.map(String) : []],
  ]);
  const channelObj = toSafeMap([
    ['id', String(event.channel?.id ?? '')],
    ['kind', String(event.channel?.kind ?? 'dm')],
    ['name', String(event.channel?.name ?? '')],
  ]);
  const msgObj = toSafeMap([
    ['id', String(event.messageId ?? '')],
    ['text', String(event.text ?? '')],
    ['command', parsedCmd ? parsedCmd.name : null],
    ['prefix', parsedCmd ? parsedCmd.prefix : null],
    ['args', parsedCmd ? parsedCmd.args : []],
    ['rawArgs', parsedCmd ? parsedCmd.rawArgs : ''],
    ['now', nowMs],
  ]);
  const eventObj = toSafeMap([
    ['platform', String(event.platform || 'generic')],
    ['type', eventType],
    ['actionId', event.actionId ? String(event.actionId) : null],
    ['now', nowMs],
    ['user', userObj],
    ['channel', channelObj],
    ['msg', msgObj],
  ]);

  const storeApi = toSafeMap([
    [
      'get',
      makeNativeFn('store.get', ([key, fallback]) => {
        const k = botValueToString(key);
        if (!isSafeKey(k)) return fallback ?? null;
        return Object.prototype.hasOwnProperty.call(storeObj, k) ? storeObj[k]! : (fallback ?? null);
      }),
    ],
    [
      'set',
      makeNativeFn('store.set', ([key, val]) => {
        const k = botValueToString(key);
        if (!isSafeKey(k)) return false;
        storeObj[k] = sanitizeToBotValue(val);
        return true;
      }),
    ],
    [
      'del',
      makeNativeFn('store.del', ([key]) => {
        const k = botValueToString(key);
        if (!isSafeKey(k)) return false;
        delete storeObj[k];
        return true;
      }),
    ],
    [
      'has',
      makeNativeFn('store.has', ([key]) => {
        const k = botValueToString(key);
        return isSafeKey(k) && Object.prototype.hasOwnProperty.call(storeObj, k);
      }),
    ],
    [
      'inc',
      makeNativeFn('store.inc', ([key, delta]) => {
        const k = botValueToString(key);
        if (!isSafeKey(k)) return 0;
        const cur = Number(storeObj[k] ?? 0);
        const step = delta === undefined ? 1 : Number(delta);
        const next = (Number.isFinite(cur) ? cur : 0) + (Number.isFinite(step) ? step : 1);
        storeObj[k] = next;
        return next;
      }),
    ],
    [
      'keys',
      makeNativeFn('store.keys', () => Object.keys(storeObj)),
    ],
    [
      'clear',
      makeNativeFn('store.clear', () => {
        for (const k of Object.keys(storeObj)) delete storeObj[k];
        return true;
      }),
    ],
    [
      'userKey',
      makeNativeFn('store.userKey', ([key]) => `u:${String(event.user?.id ?? '')}:${botValueToString(key)}`.slice(0, 64)),
    ],
    [
      'channelKey',
      makeNativeFn('store.channelKey', ([key]) => `c:${String(event.channel?.id ?? '')}:${botValueToString(key)}`.slice(0, 64)),
    ],
  ]);

  globalEnv.define('platform', String(event.platform || 'generic'), true);
  globalEnv.define('user', userObj, true);
  globalEnv.define('channel', channelObj, true);
  globalEnv.define('msg', msgObj, true);
  globalEnv.define('event', eventObj, true);
  globalEnv.define('text', String(event.text ?? ''), true);
  globalEnv.define('command', parsedCmd ? parsedCmd.name : null, true);
  globalEnv.define('args', parsedCmd ? [...parsedCmd.args] : [], true);
  globalEnv.define('rawArgs', parsedCmd ? parsedCmd.rawArgs : '', true);
  globalEnv.define('now', nowMs, true);
  globalEnv.define('store', storeApi, true);

  // Built-in bot functions
  const builtins: [string, (args: BotValue[], pos: SourcePos) => BotValue][] = [
    [
      'arg',
      ([idx, fallback]) => {
        const list = parsedCmd ? parsedCmd.args : [];
        const i = Math.trunc(Number(idx ?? 0));
        if (i < 0 || i >= list.length) return fallback ?? null;
        return list[i] ?? fallback ?? null;
      },
    ],
    [
      'cooldown',
      ([key, seconds]) => {
        const k = `cd:${botValueToString(key)}`.slice(0, 64);
        const ms = Math.max(0, Number(seconds ?? 0)) * 1000;
        const last = Number(storeObj[k] ?? 0);
        if (Number.isFinite(last) && nowMs - last < ms) return false;
        storeObj[k] = nowMs;
        return true;
      },
    ],
    [
      'cooldown_remaining',
      ([key, seconds]) => {
        const k = `cd:${botValueToString(key)}`.slice(0, 64);
        const ms = Math.max(0, Number(seconds ?? 0)) * 1000;
        const last = Number(storeObj[k] ?? 0);
        if (!Number.isFinite(last) || nowMs - last >= ms) return 0;
        return Math.ceil((ms - (nowMs - last)) / 1000);
      },
    ],
    [
      'has_role',
      ([role]) => {
        const target = botValueToString(role).toLowerCase();
        return Array.isArray(event.user?.roles)
          ? event.user.roles.some((r) => String(r).toLowerCase() === target)
          : false;
      },
    ],
    [
      'rand',
      ([minVal, maxVal]) => {
        let lo = Math.trunc(Number(minVal ?? 0));
        let hi = Math.trunc(Number(maxVal ?? 1));
        if (!Number.isFinite(lo)) lo = 0;
        if (!Number.isFinite(hi)) hi = 1;
        if (lo > hi) [lo, hi] = [hi, lo];
        return Math.floor(rng() * (hi - lo + 1)) + lo;
      },
    ],
    [
      'pick',
      ([list]) => {
        if (!Array.isArray(list) || list.length === 0) return null;
        return list[Math.floor(rng() * list.length)] ?? null;
      },
    ],
    [
      'roll',
      ([expr]) => {
        const rolled = rollDiceExpr(botValueToString(expr), rng);
        if (!rolled) return null;
        return toSafeMap([
          ['total', rolled.total],
          ['rolls', rolled.rolls],
          ['count', rolled.count],
          ['sides', rolled.sides],
        ]);
      },
    ],
    [
      'roll_total',
      ([expr]) => {
        const rolled = rollDiceExpr(botValueToString(expr), rng);
        return rolled ? rolled.total : null;
      },
    ],
    ['len', ([v]) => (typeof v === 'string' || Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0)],
    ['str', ([v]) => botValueToString(v)],
    [
      'num',
      ([v, fallback]) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback !== undefined ? Number(fallback) || 0 : 0;
      },
    ],
    ['trim', ([s]) => botValueToString(s).trim()],
    ['lower', ([s]) => botValueToString(s).toLowerCase()],
    ['upper', ([s]) => botValueToString(s).toUpperCase()],
    ['contains', ([hay, needle]) => (Array.isArray(hay) ? hay.includes(needle ?? null) : botValueToString(hay).includes(botValueToString(needle)))],
    ['starts_with', ([s, p]) => botValueToString(s).startsWith(botValueToString(p))],
    ['ends_with', ([s, p]) => botValueToString(s).endsWith(botValueToString(p))],
    ['split', ([s, sep]) => botValueToString(s).split(sep === undefined ? /\s+/ : botValueToString(sep))],
    ['join', ([arr, sep]) => (Array.isArray(arr) ? arr.map(botValueToString).join(sep === undefined ? ', ' : botValueToString(sep)) : '')],
    ['replace', ([s, from, to]) => botValueToString(s).split(botValueToString(from)).join(botValueToString(to))],
    [
      'slice',
      ([v, start, end]) => {
        const s = Math.trunc(Number(start ?? 0));
        const e = end === undefined ? undefined : Math.trunc(Number(end));
        if (typeof v === 'string' || Array.isArray(v)) return v.slice(s, e);
        return null;
      },
    ],
    [
      'push',
      ([arr, item]) => {
        if (Array.isArray(arr)) {
          arr.push(item ?? null);
          return arr.length;
        }
        return 0;
      },
    ],
    [
      'pop',
      ([arr]) => (Array.isArray(arr) && arr.length > 0 ? arr.pop() ?? null : null),
    ],
    [
      'keys',
      ([obj]) => (obj && typeof obj === 'object' && !Array.isArray(obj) && !isBotCallable(obj) ? Object.keys(obj) : []),
    ],
    ['min', (vals) => (vals.length === 0 ? 0 : Math.min(...vals.map((x) => Number(x))))],
    ['max', (vals) => (vals.length === 0 ? 0 : Math.max(...vals.map((x) => Number(x))))],
    ['floor', ([v]) => Math.floor(Number(v ?? 0))],
    ['ceil', ([v]) => Math.ceil(Number(v ?? 0))],
    ['round', ([v]) => Math.round(Number(v ?? 0))],
    ['abs', ([v]) => Math.abs(Number(v ?? 0))],
    [
      'clamp',
      ([v, lo, hi]) => {
        const n = Number(v ?? 0);
        const minN = Number(lo ?? 0);
        const maxN = Number(hi ?? 1);
        return Math.min(maxN, Math.max(minN, n));
      },
    ],
    [
      'json_encode',
      ([v]) => {
        try {
          return JSON.stringify(v);
        } catch {
          return 'null';
        }
      },
    ],
    [
      'json_decode',
      ([s]) => {
        try {
          return sanitizeToBotValue(JSON.parse(botValueToString(s)));
        } catch {
          return null;
        }
      },
    ],
    [
      'format_time',
      ([ts]) => new Date(ts === undefined ? nowMs : Number(ts)).toISOString(),
    ],
  ];

  for (const [name, fn] of builtins) {
    globalEnv.define(name, makeNativeFn(name, fn), true);
  }

  const evalExpr = (expr: ExprNode, env: Env): BotValue => {
    tick(expr.pos);
    switch (expr.kind) {
      case 'NumberLiteral':
      case 'StringLiteral':
      case 'BooleanLiteral':
        return expr.value;
      case 'NullLiteral':
        return null;
      case 'Identifier':
        return env.get(expr.name, expr.pos);
      case 'TemplateLiteral':
        return expr.parts.map((part) => botValueToString(evalExpr(part, env))).join('');
      case 'ListLiteral':
        return expr.elements.map((el) => evalExpr(el, env));
      case 'MapLiteral': {
        const map: BotMap = Object.create(null) as BotMap;
        for (const entry of expr.entries) {
          if (isSafeKey(entry.key)) {
            map[entry.key] = evalExpr(entry.value, env);
          }
        }
        return map;
      }
      case 'RangeExpr': {
        const start = Math.trunc(Number(evalExpr(expr.start, env)));
        const end = Math.trunc(Number(evalExpr(expr.end, env)));
        if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
        const list: number[] = [];
        const step = start <= end ? 1 : -1;
        const count = Math.abs(end - start) + 1;
        if (count > 5000) {
          throw new RuntimeError(expr.pos, '範囲式 `..` の要素数が上限（5000）を超えています');
        }
        for (let cur = start; step > 0 ? cur <= end : cur >= end; cur += step) {
          list.push(cur);
        }
        return list;
      }
      case 'UnaryExpr': {
        const v = evalExpr(expr.expr, env);
        if (expr.op === '-') return -Number(v ?? 0);
        return !isBotTruthy(v);
      }
      case 'BinaryExpr': {
        if (expr.op === '&&') {
          const l = evalExpr(expr.left, env);
          return isBotTruthy(l) ? evalExpr(expr.right, env) : l;
        }
        if (expr.op === '||') {
          const l = evalExpr(expr.left, env);
          return isBotTruthy(l) ? l : evalExpr(expr.right, env);
        }
        const l = evalExpr(expr.left, env);
        const r = evalExpr(expr.right, env);
        switch (expr.op) {
          case '+':
            return typeof l === 'string' || typeof r === 'string'
              ? botValueToString(l) + botValueToString(r)
              : Number(l ?? 0) + Number(r ?? 0);
          case '-':
            return Number(l ?? 0) - Number(r ?? 0);
          case '*':
            return Number(l ?? 0) * Number(r ?? 0);
          case '/': {
            const denom = Number(r ?? 0);
            if (denom === 0) throw new RuntimeError(expr.pos, '0 で割ることはできません');
            return Number(l ?? 0) / denom;
          }
          case '%': {
            const denom = Number(r ?? 0);
            if (denom === 0) throw new RuntimeError(expr.pos, '0 で剰余を取ることはできません');
            return Number(l ?? 0) % denom;
          }
          case '^':
            return Math.pow(Number(l ?? 0), Number(r ?? 0));
          case '==':
            return l === r;
          case '!=':
            return l !== r;
          case '<':
            return Number(l ?? 0) < Number(r ?? 0);
          case '<=':
            return Number(l ?? 0) <= Number(r ?? 0);
          case '>':
            return Number(l ?? 0) > Number(r ?? 0);
          case '>=':
            return Number(l ?? 0) >= Number(r ?? 0);
        }
      }
      case 'IndexExpr': {
        const target = evalExpr(expr.target, env);
        const idx = evalExpr(expr.index, env);
        if (Array.isArray(target) || typeof target === 'string') {
          const n = Math.trunc(Number(idx));
          if (n < 0 || n >= target.length) return null;
          return target[n] ?? null;
        }
        if (target && typeof target === 'object' && !isBotCallable(target)) {
          const k = botValueToString(idx);
          if (!isSafeKey(k)) return null;
          return Object.prototype.hasOwnProperty.call(target, k) ? target[k] ?? null : null;
        }
        return null;
      }
      case 'MemberExpr': {
        const target = evalExpr(expr.target, env);
        const prop = expr.property;
        if (!isSafeKey(prop)) return null;
        if (Array.isArray(target)) {
          if (prop === 'len' || prop === 'length') return target.length;
          if (prop === 'push') return makeNativeFn('array.push', ([v]) => { target.push(v ?? null); return target.length; });
          if (prop === 'pop') return makeNativeFn('array.pop', () => (target.length > 0 ? target.pop() ?? null : null));
          if (prop === 'join') return makeNativeFn('array.join', ([s]) => target.map(botValueToString).join(s === undefined ? ', ' : botValueToString(s)));
          if (prop === 'includes') return makeNativeFn('array.includes', ([v]) => target.includes(v ?? null));
          if (prop === 'slice') return makeNativeFn('array.slice', ([s, e]) => target.slice(Number(s ?? 0), e === undefined ? undefined : Number(e)));
          return null;
        }
        if (typeof target === 'string') {
          if (prop === 'len' || prop === 'length') return target.length;
          if (prop === 'trim') return makeNativeFn('string.trim', () => target.trim());
          if (prop === 'lower') return makeNativeFn('string.lower', () => target.toLowerCase());
          if (prop === 'upper') return makeNativeFn('string.upper', () => target.toUpperCase());
          if (prop === 'includes') return makeNativeFn('string.includes', ([v]) => target.includes(botValueToString(v)));
          if (prop === 'startsWith') return makeNativeFn('string.startsWith', ([v]) => target.startsWith(botValueToString(v)));
          if (prop === 'split') return makeNativeFn('string.split', ([v]) => target.split(v === undefined ? /\s+/ : botValueToString(v)));
          return null;
        }
        if (target && typeof target === 'object' && !isBotCallable(target)) {
          return Object.prototype.hasOwnProperty.call(target, prop) ? target[prop] ?? null : null;
        }
        return null;
      }
      case 'CallExpr': {
        const callee = evalExpr(expr.callee, env);
        const args = expr.args.map((a) => evalExpr(a, env));
        if (!isBotCallable(callee)) {
          throw new RuntimeError(expr.pos, '関数ではない値を呼び出そうとしました');
        }
        return callee.call(args, expr.pos);
      }
    }
  };

  const makeUserFn = (name: string, params: FnParam[], body: StmtNode[], closure: Env): BotCallable => ({
    __botFn: true,
    name,
    call(args: BotValue[], pos: SourcePos): BotValue {
      if (callDepth >= limits.maxCallDepth) {
        throw new RuntimeError(pos, `関数の再帰呼び出し上限（${limits.maxCallDepth}）を超えました`);
      }
      callDepth++;
      const fnEnv = new Env(closure);
      try {
        for (let i = 0; i < params.length; i++) {
          const p = params[i]!;
          let val: BotValue = i < args.length ? (args[i] ?? null) : null;
          if (i >= args.length && p.defaultValue) {
            val = evalExpr(p.defaultValue, fnEnv);
          }
          fnEnv.define(p.name, val, false);
        }
        execBlock(body, fnEnv);
        return null;
      } catch (sig) {
        if (sig instanceof ReturnSignal) {
          return sig.value;
        }
        throw sig;
      } finally {
        callDepth--;
      }
    },
  });

  const applyCompoundOp = (
    cur: BotValue,
    op: '=' | '+=' | '-=' | '*=' | '/=',
    rhs: BotValue,
    pos: SourcePos
  ): BotValue => {
    if (op === '=') return rhs;
    if (op === '+=') {
      return typeof cur === 'string' || typeof rhs === 'string'
        ? botValueToString(cur) + botValueToString(rhs)
        : Number(cur ?? 0) + Number(rhs ?? 0);
    }
    if (op === '-=') return Number(cur ?? 0) - Number(rhs ?? 0);
    if (op === '*=') return Number(cur ?? 0) * Number(rhs ?? 0);
    const denom = Number(rhs ?? 0);
    if (denom === 0) throw new RuntimeError(pos, '0 で割ることはできません');
    return Number(cur ?? 0) / denom;
  };

  const assignToTarget = (
    target: AssignTarget,
    op: '=' | '+=' | '-=' | '*=' | '/=',
    rhs: BotValue,
    env: Env,
    pos: SourcePos
  ) => {
    if (target.kind === 'Identifier') {
      const next = op === '=' ? rhs : applyCompoundOp(env.get(target.name, target.pos), op, rhs, pos);
      env.assign(target.name, next, target.pos);
      return;
    }
    if (target.kind === 'IndexTarget') {
      const obj = evalExpr(target.target, env);
      const idx = evalExpr(target.index, env);
      if (Array.isArray(obj)) {
        const i = Math.trunc(Number(idx));
        if (i < 0 || i >= obj.length) throw new RuntimeError(pos, `配列インデックス ${i} が範囲外です`);
        obj[i] = applyCompoundOp(obj[i] ?? null, op, rhs, pos);
        return;
      }
      if (obj && typeof obj === 'object' && !isBotCallable(obj)) {
        const k = botValueToString(idx);
        if (!isSafeKey(k)) return;
        obj[k] = applyCompoundOp(obj[k] ?? null, op, rhs, pos);
        return;
      }
      throw new RuntimeError(pos, 'インデックス代入できない対象です');
    }
    const obj = evalExpr(target.target, env);
    if (obj && typeof obj === 'object' && !isBotCallable(obj) && !Array.isArray(obj)) {
      if (!isSafeKey(target.property)) return;
      obj[target.property] = applyCompoundOp(obj[target.property] ?? null, op, rhs, pos);
      return;
    }
    throw new RuntimeError(pos, 'プロパティ代入できない対象です');
  };

  const execBlock = (stmts: StmtNode[], env: Env): void => {
    for (const stmt of stmts) {
      execStmt(stmt, env);
    }
  };

  const execStmt = (stmt: StmtNode, env: Env): void => {
    tick(stmt.pos);
    switch (stmt.kind) {
      case 'VarDecl':
        env.define(stmt.name, evalExpr(stmt.value, env), stmt.isConst);
        return;
      case 'AssignStmt':
        assignToTarget(stmt.target, stmt.op, evalExpr(stmt.value, env), env, stmt.pos);
        return;
      case 'ExprStmt':
        evalExpr(stmt.expr, env);
        return;
      case 'BlockStmt':
        execBlock(stmt.body, new Env(env));
        return;
      case 'FnDecl':
        env.define(stmt.name, makeUserFn(stmt.name, stmt.params, stmt.body, env), true);
        return;
      case 'ReturnStmt':
        throw new ReturnSignal(stmt.value ? evalExpr(stmt.value, env) : null);
      case 'BreakStmt':
        throw new BreakSignal();
      case 'ContinueStmt':
        throw new ContinueSignal();
      case 'StopStmt':
        throw new StopSignal();
      case 'ReplyStmt':
        pushReply(evalExpr(stmt.value, env), stmt.ephemeral);
        return;
      case 'SendStmt': {
        if (stmt.channel) {
          const ch = botValueToString(evalExpr(stmt.channel, env)).trim();
          const body = botValueToString(evalExpr(stmt.value, env)).trim().slice(0, limits.maxReplyLength);
          if (ch && body && outbound.length < limits.maxReplies) {
            outbound.push({ channelId: ch, text: body });
          }
        } else {
          pushReply(evalExpr(stmt.value, env), false);
        }
        return;
      }
      case 'ReactStmt': {
        const emoji = botValueToString(evalExpr(stmt.emoji, env)).trim().slice(0, 32);
        if (emoji && reactions.length < limits.maxReactions) reactions.push(emoji);
        return;
      }
      case 'CardStmt': {
        const card = normalizeBotCard(evalExpr(stmt.value, env));
        if (card && cards.length < limits.maxCards) {
          cards.push(card);
        }
        return;
      }
      case 'LogStmt':
        pushLog(evalExpr(stmt.value, env));
        return;
      case 'IfStmt': {
        if (isBotTruthy(evalExpr(stmt.condition, env))) {
          execBlock(stmt.consequent, new Env(env));
        } else if (stmt.alternate) {
          execBlock(stmt.alternate, new Env(env));
        }
        return;
      }
      case 'WhileStmt': {
        while (isBotTruthy(evalExpr(stmt.condition, env))) {
          try {
            execBlock(stmt.body, new Env(env));
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'ForInStmt': {
        const iter = evalExpr(stmt.iterable, env);
        const items: BotValue[] = Array.isArray(iter)
          ? iter
          : typeof iter === 'string'
            ? Array.from(iter)
            : iter && typeof iter === 'object' && !isBotCallable(iter)
              ? Object.keys(iter)
              : [];
        for (const item of items) {
          const loopEnv = new Env(env);
          loopEnv.define(stmt.varName, item, false);
          try {
            execBlock(stmt.body, loopEnv);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        return;
      }
      case 'OnStmt': {
        const trig = stmt.trigger;
        if (trig.kind === 'command') {
          if (eventType !== 'message' || !parsedCmd || !trig.names.includes(parsedCmd.name)) return;
          matchedTriggers.push(`command:${parsedCmd.name}`);
          const trigEnv = new Env(env);
          if (trig.argVar) trigEnv.define(trig.argVar, [...parsedCmd.args], true);
          execBlock(stmt.body, trigEnv);
          return;
        }
        if (trig.kind === 'match') {
          if (eventType !== 'message') return;
          const rawText = String(event.text ?? '').trim();
          const lowerText = rawText.toLowerCase();
          const hit = trig.patterns.find((p) =>
            trig.exact ? lowerText === p.trim().toLowerCase() : lowerText.includes(p.toLowerCase())
          );
          if (!hit) return;
          matchedTriggers.push(`${trig.exact ? 'exact' : 'match'}:${hit}`);
          execBlock(stmt.body, new Env(env));
          return;
        }
        if (trig.kind === 'regex') {
          if (eventType !== 'message') return;
          const re = compileSafeRegex(trig.pattern);
          if (!re) return;
          const m = re.exec(String(event.text ?? ''));
          if (!m) return;
          matchedTriggers.push(`regex:${trig.pattern}`);
          const trigEnv = new Env(env);
          if (trig.captureVar) trigEnv.define(trig.captureVar, Array.from(m).map((s) => s ?? null), true);
          execBlock(stmt.body, trigEnv);
          return;
        }
        if (trig.kind === 'event') {
          if (!trig.names.includes(eventType)) return;
          matchedTriggers.push(`event:${eventType}`);
          execBlock(stmt.body, new Env(env));
          return;
        }
        if (trig.kind === 'any') {
          matchedTriggers.push('any');
          execBlock(stmt.body, new Env(env));
        }
      }
    }
  };

  try {
    execBlock(parsed.program.statements, globalEnv);
  } catch (err) {
    if (err instanceof StopSignal) {
      stopped = true;
    } else if (err instanceof RuntimeError) {
      return {
        ok: false,
        replies,
        whispers,
        outbound,
        reactions,
        cards,
        logs,
        stateJson: initialStateSerialized,
        stepsUsed,
        stopped: false,
        matchedTriggers,
        diagnostics: [{ line: err.line, column: err.column, message: err.message }],
        error: `${err.line}:${err.column} ${err.message}`,
      };
    } else if (err instanceof ReturnSignal || err instanceof BreakSignal || err instanceof ContinueSignal) {
      const msg =
        err instanceof ReturnSignal
          ? '関数の外で `return` は使えません'
          : 'ループの外で `break` / `continue` は使えません';
      return {
        ok: false,
        replies,
        whispers,
        outbound,
        reactions,
        cards,
        logs,
        stateJson: initialStateSerialized,
        stepsUsed,
        stopped: false,
        matchedTriggers,
        diagnostics: [{ line: 1, column: 1, message: msg }],
        error: msg,
      };
    } else {
      const msg = err instanceof Error ? err.message : '実行エラー';
      return {
        ok: false,
        replies,
        whispers,
        outbound,
        reactions,
        cards,
        logs,
        stateJson: initialStateSerialized,
        stepsUsed,
        stopped: false,
        matchedTriggers,
        diagnostics: [{ line: 1, column: 1, message: msg }],
        error: msg,
      };
    }
  }

  let nextStateJson = initialStateSerialized;
  try {
    const serialized = JSON.stringify(storeObj);
    if (serialized.length <= limits.maxStateBytes) {
      nextStateJson = serialized;
    }
  } catch {
    nextStateJson = initialStateSerialized;
  }

  return {
    ok: true,
    replies,
    whispers,
    outbound,
    reactions,
    cards,
    logs,
    stateJson: nextStateJson,
    stepsUsed,
    stopped,
    matchedTriggers,
    diagnostics: [],
  };
}
