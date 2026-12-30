import {
  DEFAULT_BOT_EXECUTION_LIMITS,
  type AssignTarget,
  type ExprNode,
  type ProgramNode,
  type StmtNode,
} from './ast.js';
import { compileSafeRegex, FORBIDDEN_PROPERTIES } from './builtins.js';
import { parseBotScript } from './parser.js';
import type { SelfBotCompileResult, SelfBotCompiler, SelfBotDiagnostic } from '../types.js';

class SafeCompileError extends Error {
  diagnostic: SelfBotDiagnostic;
  constructor(message: string, line = 1, column = 1) {
    super(message);
    this.diagnostic = { line, column, message };
  }
}

export const SELF_BOT_LANG_NAME = 'selfbot-lang';
export const SELFBOT_LANG_HEADER_PREFIX = '#!selfbot-lang';
export const BOTSCRIPT_HEADER_PREFIX = SELFBOT_LANG_HEADER_PREFIX;

export function isSelfBotLangSource(source: string): boolean {
  if (typeof source !== 'string') return false;
  const trimmed = source.trimStart();
  return (
    trimmed.startsWith(SELFBOT_LANG_HEADER_PREFIX) ||
    trimmed.startsWith('#!botscript') ||
    trimmed.startsWith('// @lang selfbot-lang') ||
    trimmed.startsWith('# @lang selfbot-lang') ||
    trimmed.startsWith('// @lang botscript') ||
    trimmed.startsWith('# @lang botscript')
  );
}

export const isBotScriptSource = isSelfBotLangSource;

export function withSelfBotLangHeader(source: string): string {
  if (isSelfBotLangSource(source)) return source;
  return `${SELFBOT_LANG_HEADER_PREFIX}\n${source}`;
}

export const withBotScriptHeader = withSelfBotLangHeader;

export function stripSelfBotLangHeader(source: string): string {
  if (typeof source !== 'string') return '';
  return source.replace(
    /^\s*(?:#!selfbot-lang|#!botscript|\/\/\s*@lang\s+(?:selfbot-lang|botscript)|#\s*@lang\s+(?:selfbot-lang|botscript))\r?\n?/,
    ''
  );
}

export const stripBotScriptHeader = stripSelfBotLangHeader;

const RESERVED_JS_IDS = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if',
  'import', 'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'let', 'await', 'async',
  'implements', 'interface', 'package', 'private', 'protected', 'public', 'static',
  'msg', 'ctx', 'Object', 'Array', 'Math', 'JSON', 'Number', 'String', 'Boolean', 'Date', 'RegExp',
  'window', 'document', 'globalThis', 'Function', 'eval',
]);

function safeVarName(name: string): string {
  if (FORBIDDEN_PROPERTIES.has(name) || RESERVED_JS_IDS.has(name) || name.startsWith('__bs')) {
    return `__u_${name}`;
  }
  return name;
}

function safePropAccess(targetCode: string, prop: string): string {
  if (FORBIDDEN_PROPERTIES.has(prop)) return 'null';
  return `(${targetCode})[${JSON.stringify(prop)}]`;
}

function emitExpr(expr: ExprNode): string {
  switch (expr.kind) {
    case 'NumberLiteral':
      return Number.isFinite(expr.value) ? String(expr.value) : '0';
    case 'StringLiteral':
      return JSON.stringify(expr.value);
    case 'BooleanLiteral':
      return expr.value ? 'true' : 'false';
    case 'NullLiteral':
      return 'null';
    case 'Identifier': {
      switch (expr.name) {
        case 'platform':
          return '__platform';
        case 'user':
          return '__user';
        case 'channel':
          return '__channel';
        case 'event':
          return '__event';
        case 'text':
          return '__text';
        case 'command':
          return '__cmdName';
        case 'args':
          return '__cmdArgs';
        case 'rawArgs':
          return '__rawArgs';
        case 'now':
          return '__now';
        case 'store':
          return '__store';
        case 'arg':
          return '__arg';
        case 'cooldown':
          return '__cooldown';
        case 'cooldown_remaining':
          return '__cooldownRemaining';
        case 'has_role':
          return '__hasRole';
        case 'rand':
          return '__rand';
        case 'pick':
          return '__pick';
        case 'roll':
          return '__roll';
        case 'roll_total':
          return '__rollTotal';
        case 'len':
          return '__len';
        case 'str':
          return '__str';
        case 'num':
          return '__num';
        case 'trim':
          return '__trim';
        case 'lower':
          return '__lower';
        case 'upper':
          return '__upper';
        case 'contains':
          return '__contains';
        case 'starts_with':
          return '__startsWith';
        case 'ends_with':
          return '__endsWith';
        case 'split':
          return '__split';
        case 'join':
          return '__join';
        case 'replace':
          return '__replace';
        case 'slice':
          return '__slice';
        case 'push':
          return '__push';
        case 'pop':
          return '__pop';
        case 'keys':
          return '__keys';
        case 'min':
          return 'Math.min';
        case 'max':
          return 'Math.max';
        case 'floor':
          return 'Math.floor';
        case 'ceil':
          return 'Math.ceil';
        case 'round':
          return 'Math.round';
        case 'abs':
          return 'Math.abs';
        case 'clamp':
          return '__clamp';
        case 'json_encode':
          return 'JSON.stringify';
        case 'json_decode':
          return '__jsonDecode';
        case 'format_time':
          return '__formatTime';
        case 'msg':
          return '__msgObj';
        default:
          return safeVarName(expr.name);
      }
    }
    case 'TemplateLiteral':
      return expr.parts.length === 0
        ? '""'
        : `(${expr.parts.map((p) => `__str(${emitExpr(p)})`).join(' + ')})`;
    case 'ListLiteral':
      return `[${expr.elements.map(emitExpr).join(', ')}]`;
    case 'MapLiteral': {
      const pairs = expr.entries
        .filter((e) => !FORBIDDEN_PROPERTIES.has(e.key))
        .map((e) => `${JSON.stringify(e.key)}: ${emitExpr(e.value)}`);
      return `({ ${pairs.join(', ')} })`;
    }
    case 'RangeExpr':
      return `__range(${emitExpr(expr.start)}, ${emitExpr(expr.end)})`;
    case 'UnaryExpr':
      return expr.op === '-' ? `(-Number(${emitExpr(expr.expr)} || 0))` : `(!__truthy(${emitExpr(expr.expr)}))`;
    case 'BinaryExpr': {
      const l = emitExpr(expr.left);
      const r = emitExpr(expr.right);
      switch (expr.op) {
        case '+':
          return `__add(${l}, ${r})`;
        case '-':
          return `(Number(${l} || 0) - Number(${r} || 0))`;
        case '*':
          return `(Number(${l} || 0) * Number(${r} || 0))`;
        case '/':
          return `__div(${l}, ${r})`;
        case '%':
          return `__mod(${l}, ${r})`;
        case '^':
          return `Math.pow(Number(${l} || 0), Number(${r} || 0))`;
        case '==':
          return `(${l} === ${r})`;
        case '!=':
          return `(${l} !== ${r})`;
        case '<':
          return `(Number(${l} || 0) < Number(${r} || 0))`;
        case '<=':
          return `(Number(${l} || 0) <= Number(${r} || 0))`;
        case '>':
          return `(Number(${l} || 0) > Number(${r} || 0))`;
        case '>=':
          return `(Number(${l} || 0) >= Number(${r} || 0))`;
        case '&&':
          return `(__truthy(${l}) ? (${r}) : (${l}))`;
        case '||':
          return `(__truthy(${l}) ? (${l}) : (${r}))`;
      }
    }
    case 'IndexExpr':
      return `__getIdx(${emitExpr(expr.target)}, ${emitExpr(expr.index)})`;
    case 'MemberExpr':
      return `__getMember(${emitExpr(expr.target)}, ${JSON.stringify(expr.property)})`;
    case 'CallExpr': {
      const args = expr.args.map(emitExpr).join(', ');
      return `(${emitExpr(expr.callee)})(${args})`;
    }
  }
}

function emitAssignTarget(target: AssignTarget): string {
  if (target.kind === 'Identifier') return safeVarName(target.name);
  if (target.kind === 'IndexTarget') {
    return `${emitExpr(target.target)}[${emitExpr(target.index)}]`;
  }
  return safePropAccess(emitExpr(target.target), target.property);
}

function emitBlock(stmts: StmtNode[], indent: string): string {
  return stmts.map((s) => emitStmt(s, indent)).join('\n');
}

function emitStmt(stmt: StmtNode, indent: string): string {
  switch (stmt.kind) {
    case 'VarDecl':
      return `${indent}${stmt.isConst ? 'const' : 'let'} ${safeVarName(stmt.name)} = ${emitExpr(stmt.value)};`;
    case 'AssignStmt': {
      if (stmt.target.kind === 'Identifier') {
        const lhs = emitAssignTarget(stmt.target);
        const rhs = emitExpr(stmt.value);
        if (stmt.op === '+=') return `${indent}${lhs} = __add(${lhs}, ${rhs});`;
        if (stmt.op === '/=') return `${indent}${lhs} = __div(${lhs}, ${rhs});`;
        return `${indent}${lhs} ${stmt.op} ${rhs};`;
      }
      if (stmt.target.kind === 'IndexTarget') {
        return `${indent}__setIdx(${emitExpr(stmt.target.target)}, ${emitExpr(stmt.target.index)}, ${JSON.stringify(stmt.op)}, ${emitExpr(stmt.value)});`;
      }
      return `${indent}__setMember(${emitExpr(stmt.target.target)}, ${JSON.stringify(stmt.target.property)}, ${JSON.stringify(stmt.op)}, ${emitExpr(stmt.value)});`;
    }
    case 'ExprStmt':
      return `${indent}${emitExpr(stmt.expr)};`;
    case 'BlockStmt':
      return `${indent}{\n${emitBlock(stmt.body, indent + '  ')}\n${indent}}`;
    case 'IfStmt': {
      let out = `${indent}if (__truthy(${emitExpr(stmt.condition)})) {\n${emitBlock(stmt.consequent, indent + '  ')}\n${indent}}`;
      if (stmt.alternate) {
        out += ` else {\n${emitBlock(stmt.alternate, indent + '  ')}\n${indent}}`;
      }
      return out;
    }
    case 'WhileStmt':
      return `${indent}while (__step() && __truthy(${emitExpr(stmt.condition)})) {\n${emitBlock(stmt.body, indent + '  ')}\n${indent}}`;
    case 'ForInStmt': {
      const v = safeVarName(stmt.varName);
      return `${indent}for (const ${v} of __iter(${emitExpr(stmt.iterable)})) {\n${indent}  __step();\n${emitBlock(stmt.body, indent + '  ')}\n${indent}}`;
    }
    case 'FnDecl': {
      const paramCode = stmt.params
        .map((p) =>
          p.defaultValue
            ? `${safeVarName(p.name)} = (${emitExpr(p.defaultValue)})`
            : safeVarName(p.name)
        )
        .join(', ');
      return `${indent}function ${safeVarName(stmt.name)}(${paramCode}) {\n${indent}  __enter();\n${indent}  try {\n${emitBlock(stmt.body, indent + '    ')}\n${indent}  } finally { __leave(); }\n${indent}}`;
    }
    case 'ReturnStmt':
      return `${indent}return${stmt.value ? ' ' + emitExpr(stmt.value) : ''};`;
    case 'BreakStmt':
      return `${indent}break;`;
    case 'ContinueStmt':
      return `${indent}continue;`;
    case 'StopStmt':
      return `${indent}throw __STOP;`;
    case 'ReplyStmt':
      return `${indent}ctx.reply(__str(${emitExpr(stmt.value)}));`;
    case 'SendStmt':
      return `${indent}ctx.reply(__str(${emitExpr(stmt.value)}));`;
    case 'ReactStmt':
      return `${indent}ctx.log('react:' + __str(${emitExpr(stmt.emoji)}));`;
    case 'CardStmt':
      return `${indent}__emitCard(${emitExpr(stmt.value)});`;
    case 'LogStmt':
      return `${indent}ctx.log(${emitExpr(stmt.value)});`;
    case 'OnStmt': {
      const trig = stmt.trigger;
      if (trig.kind === 'command') {
        const namesJson = JSON.stringify(trig.names);
        const bindArg = trig.argVar
          ? `${indent}  const ${safeVarName(trig.argVar)} = __cmdArgs.slice();\n`
          : '';
        return `${indent}if (__cmdName && ${namesJson}.includes(__cmdName)) {\n${bindArg}${emitBlock(stmt.body, indent + '  ')}\n${indent}}`;
      }
      if (trig.kind === 'match') {
        const patsJson = JSON.stringify(trig.patterns.map((p) => (trig.exact ? p.trim().toLowerCase() : p.toLowerCase())));
        const checkExpr = trig.exact
          ? `${patsJson}.includes(__text.trim().toLowerCase())`
          : `${patsJson}.some((__p) => __text.toLowerCase().includes(__p))`;
        return `${indent}if (${checkExpr}) {\n${emitBlock(stmt.body, indent + '  ')}\n${indent}}`;
      }
      if (trig.kind === 'regex') {
        if (!compileSafeRegex(trig.pattern)) {
          throw new SafeCompileError(`安全でない、または無効な正規表現パターンです: ${trig.pattern}`);
        }
        const varDecl = trig.captureVar ? `const ${safeVarName(trig.captureVar)} = Array.from(__rxMatch);\n${indent}  ` : '';
        return `${indent}{\n${indent}  const __rxMatch = new RegExp(${JSON.stringify(trig.pattern)}, 'i').exec(__text);\n${indent}  if (__rxMatch) {\n${indent}    ${varDecl}${emitBlock(stmt.body, indent + '    ')}\n${indent}  }\n${indent}}`;
      }
      if (trig.kind === 'event') {
        const evJson = JSON.stringify(trig.names);
        return `${indent}if (${evJson}.includes('message')) {\n${emitBlock(stmt.body, indent + '  ')}\n${indent}}`;
      }
      return `${indent}{\n${emitBlock(stmt.body, indent + '  ')}\n${indent}}`;
    }
  }
}

function buildRuntimePreamble(maxSteps: number, maxCallDepth: number): string {
  return `const __STOP = {};
let __steps = 0, __depth = 0;
function __step() { if (++__steps > ${maxSteps}) throw new Error('実行ステップ上限を超えました'); return true; }
function __enter() { __step(); if (++__depth > ${maxCallDepth}) throw new Error('再帰上限を超えました'); }
function __leave() { if (__depth > 0) __depth--; }
function __str(v) { if (v === null || v === undefined) return ''; if (typeof v === 'string') return v; if (typeof v === 'number' || typeof v === 'boolean') return String(v); try { return JSON.stringify(v); } catch (_) { return String(v); } }
function __truthy(v) { if (v === null || v === undefined || v === false) return false; if (typeof v === 'number') return v !== 0 && !Number.isNaN(v); if (typeof v === 'string') return v.length > 0; if (Array.isArray(v)) return v.length > 0; return true; }
function __add(a, b) { return (typeof a === 'string' || typeof b === 'string') ? (__str(a) + __str(b)) : (Number(a || 0) + Number(b || 0)); }
function __div(a, b) { const d = Number(b || 0); if (d === 0) throw new Error('0で割ることはできません'); return Number(a || 0) / d; }
function __mod(a, b) { const d = Number(b || 0); if (d === 0) throw new Error('0で剰余はできません'); return Number(a || 0) % d; }
function __safeKey(k) { return typeof k === 'string' && k.length <= 64 && k !== '__proto__' && k !== 'constructor' && k !== 'prototype'; }
function __iter(v) { if (Array.isArray(v)) return v; if (typeof v === 'string') return Array.from(v); if (v && typeof v === 'object') return Object.keys(v); return []; }
function __range(s, e) { const a = Math.trunc(Number(s)), b = Math.trunc(Number(e)); if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(b - a) >= 5000) return []; const out = [], step = a <= b ? 1 : -1; for (let c = a; step > 0 ? c <= b : c >= b; c += step) out.push(c); return out; }
function __getIdx(t, i) { if (Array.isArray(t) || typeof t === 'string') { const n = Math.trunc(Number(i)); return (n >= 0 && n < t.length) ? t[n] : null; } if (t && typeof t === 'object') { const k = __str(i); return __safeKey(k) && Object.prototype.hasOwnProperty.call(t, k) ? t[k] : null; } return null; }
function __setIdx(t, i, op, v) { if (Array.isArray(t)) { const n = Math.trunc(Number(i)); if (n < 0 || n >= t.length) return; t[n] = op === '=' ? v : op === '+=' ? __add(t[n], v) : op === '-=' ? Number(t[n]||0)-Number(v||0) : op === '*=' ? Number(t[n]||0)*Number(v||0) : __div(t[n], v); } else if (t && typeof t === 'object') { const k = __str(i); if (!__safeKey(k)) return; t[k] = op === '=' ? v : op === '+=' ? __add(t[k], v) : op === '-=' ? Number(t[k]||0)-Number(v||0) : op === '*=' ? Number(t[k]||0)*Number(v||0) : __div(t[k], v); } }
function __getMember(t, p) { if (!__safeKey(p) || t === null || t === undefined) return null; if (Array.isArray(t)) { if (p === 'len' || p === 'length') return t.length; if (p === 'join') return (s) => t.map(__str).join(s === undefined ? ', ' : __str(s)); if (p === 'includes') return (x) => t.includes(x); if (p === 'push') return (x) => t.push(x); if (p === 'pop') return () => t.length ? t.pop() : null; if (p === 'slice') return (a, b) => t.slice(a, b); return null; } if (typeof t === 'string') { if (p === 'len' || p === 'length') return t.length; if (p === 'trim') return () => t.trim(); if (p === 'lower') return () => t.toLowerCase(); if (p === 'upper') return () => t.toUpperCase(); if (p === 'includes') return (x) => t.includes(__str(x)); if (p === 'startsWith') return (x) => t.startsWith(__str(x)); if (p === 'split') return (x) => t.split(x === undefined ? /\\s+/ : __str(x)); return null; } if (typeof t === 'object') return Object.prototype.hasOwnProperty.call(t, p) ? t[p] : null; return null; }
function __setMember(t, p, op, v) { if (!__safeKey(p) || !t || typeof t !== 'object' || Array.isArray(t)) return; t[p] = op === '=' ? v : op === '+=' ? __add(t[p], v) : op === '-=' ? Number(t[p]||0)-Number(v||0) : op === '*=' ? Number(t[p]||0)*Number(v||0) : __div(t[p], v); }
const __text = String(msg.text || '');
const __now = Number(msg.now || Date.now());
const __platform = 'wasechat';
const __user = { id: String(msg.userId || ''), name: String(msg.userId || ''), roles: [] };
const __channel = { id: String(msg.roomId || ''), kind: msg.roomType === 'pri' ? 'group' : 'dm', name: '' };
const __trimmed = __text.trim();
let __cmdName = null, __cmdPrefix = null, __cmdArgs = [], __rawArgs = '';
if (__trimmed.startsWith('!') || __trimmed.startsWith('/')) {
  __cmdPrefix = __trimmed[0];
  const __after = __trimmed.slice(1).trim();
  const __sp = __after.search(/\\s/);
  __cmdName = (__sp === -1 ? __after : __after.slice(0, __sp)).toLowerCase() || null;
  __rawArgs = __sp === -1 ? '' : __after.slice(__sp + 1).trim();
  if (__rawArgs) __cmdArgs = __rawArgs.split(/\\s+/);
}
const __msgObj = { id: '', text: __text, command: __cmdName, prefix: __cmdPrefix, args: __cmdArgs, rawArgs: __rawArgs, now: __now };
const __event = { platform: __platform, type: 'message', actionId: null, now: __now, user: __user, channel: __channel, msg: __msgObj };
const __store = {
  get: (k, fb) => { const v = ctx.store.get(__str(k)); return v === undefined ? (fb === undefined ? null : fb) : v; },
  set: (k, v) => { ctx.store.set(__str(k), v); return true; },
  del: (k) => { ctx.store.del(__str(k)); return true; },
  has: (k) => ctx.store.get(__str(k)) !== undefined,
  inc: (k, d) => { const n = (Number(ctx.store.get(__str(k))) || 0) + (d === undefined ? 1 : Number(d)); ctx.store.set(__str(k), n); return n; },
  userKey: (k) => ('u:' + __user.id + ':' + __str(k)).slice(0, 64),
  channelKey: (k) => ('c:' + __channel.id + ':' + __str(k)).slice(0, 64),
};
function __arg(i, fb) { const n = Math.trunc(Number(i || 0)); return (n >= 0 && n < __cmdArgs.length) ? __cmdArgs[n] : (fb === undefined ? null : fb); }
function __cooldown(k, sec) { const ck = ('cd:' + __str(k)).slice(0, 64); const ms = Math.max(0, Number(sec || 0)) * 1000; const prev = Number(ctx.store.get(ck) || 0); if (prev && (__now - prev) < ms) return false; ctx.store.set(ck, __now); return true; }
function __cooldownRemaining(k, sec) { const ck = ('cd:' + __str(k)).slice(0, 64); const ms = Math.max(0, Number(sec || 0)) * 1000; const prev = Number(ctx.store.get(ck) || 0); return (!prev || (__now - prev) >= ms) ? 0 : Math.ceil((ms - (__now - prev)) / 1000); }
function __hasRole(r) { return __user.roles.some((x) => String(x).toLowerCase() === __str(r).toLowerCase()); }
function __rand(a, b) { let lo = Math.trunc(Number(a||0)), hi = Math.trunc(Number(b||1)); if (lo > hi) [lo, hi] = [hi, lo]; return Math.floor(Math.random() * (hi - lo + 1)) + lo; }
function __pick(arr) { return (Array.isArray(arr) && arr.length) ? arr[Math.floor(Math.random() * arr.length)] : null; }
function __roll(expr) { const m = /^\\s*(\\d{1,2})\\s*[dD]\\s*(\\d{1,4})\\s*$/.exec(__str(expr)); if (!m) return null; const c = Number(m[1]), s = Number(m[2]); if (c < 1 || c > 20 || s < 2 || s > 1000) return null; const rolls = []; let total = 0; for (let i = 0; i < c; i++) { const r = Math.floor(Math.random() * s) + 1; rolls.push(r); total += r; } return { total, rolls, count: c, sides: s }; }
function __rollTotal(expr) { const r = __roll(expr); return r ? r.total : null; }
function __len(v) { return (typeof v === 'string' || Array.isArray(v)) ? v.length : (v && typeof v === 'object') ? Object.keys(v).length : 0; }
function __num(v, fb) { const n = Number(v); return Number.isFinite(n) ? n : (fb !== undefined ? Number(fb) || 0 : 0); }
function __trim(s) { return __str(s).trim(); }
function __lower(s) { return __str(s).toLowerCase(); }
function __upper(s) { return __str(s).toUpperCase(); }
function __contains(h, n) { return Array.isArray(h) ? h.includes(n) : __str(h).includes(__str(n)); }
function __startsWith(s, p) { return __str(s).startsWith(__str(p)); }
function __endsWith(s, p) { return __str(s).endsWith(__str(p)); }
function __split(s, sep) { return __str(s).split(sep === undefined ? /\\s+/ : __str(sep)); }
function __join(a, sep) { return Array.isArray(a) ? a.map(__str).join(sep === undefined ? ', ' : __str(sep)) : ''; }
function __replace(s, f, t) { return __str(s).split(__str(f)).join(__str(t)); }
function __slice(v, s, e) { return (typeof v === 'string' || Array.isArray(v)) ? v.slice(Math.trunc(Number(s||0)), e === undefined ? undefined : Math.trunc(Number(e))) : null; }
function __push(a, x) { return Array.isArray(a) ? a.push(x) : 0; }
function __pop(a) { return (Array.isArray(a) && a.length) ? a.pop() : null; }
function __keys(o) { return (o && typeof o === 'object' && !Array.isArray(o)) ? Object.keys(o) : []; }
function __clamp(v, lo, hi) { return Math.min(Number(hi||1), Math.max(Number(lo||0), Number(v||0))); }
function __jsonDecode(s) { try { return JSON.parse(__str(s)); } catch (_) { return null; } }
function __formatTime(ts) { return new Date(ts === undefined ? __now : Number(ts)).toISOString(); }
function __emitCard(c) { if (!c || typeof c !== 'object') return; const ls = []; if (c.title) ls.push('【' + __str(c.title) + '】'); if (c.body) ls.push(__str(c.body)); if (Array.isArray(c.buttons) && c.buttons.length) ls.push(c.buttons.map((b) => '[' + __str(typeof b === 'string' ? b : (b && (b.label || b.id))) + ']').join(' ')); if (c.footer) ls.push(__str(c.footer)); if (ls.length) ctx.reply(ls.join('\\n')); }`;
}

export function compileBotScriptProgram(program: ProgramNode): string {
  const preamble = buildRuntimePreamble(
    DEFAULT_BOT_EXECUTION_LIMITS.maxSteps,
    DEFAULT_BOT_EXECUTION_LIMITS.maxCallDepth
  );
  const body = emitBlock(program.statements, '  ');
  return `${preamble}\ntry {\n${body}\n} catch (__err) {\n  if (__err !== __STOP) throw __err;\n}`;
}

export function compileSelfBotLangToJs(source: string): SelfBotCompileResult {
  const parsed = parseBotScript(source);
  if (!parsed.ok) {
    return { ok: false, diagnostics: 'diagnostics' in parsed ? parsed.diagnostics : [] };
  }
  try {
    return {
      ok: true,
      target: 'js',
      output: compileBotScriptProgram(parsed.program),
      diagnostics: [],
    };
  } catch (err) {
    if (err instanceof SafeCompileError) {
      return { ok: false, diagnostics: [err.diagnostic] };
    }
    return {
      ok: false,
      diagnostics: [{ line: 1, column: 1, message: err instanceof Error ? err.message : 'コンパイルエラー' }],
    };
  }
}

export const compileBotScriptToJs = compileSelfBotLangToJs;

export function createSelfBotLangCompiler(): SelfBotCompiler {
  return {
    id: 'selfbot-lang',
    label: 'selfbot-lang (Universal Bot Language)',
    compile: compileSelfBotLangToJs,
  };
}

export const createBotScriptCompiler = createSelfBotLangCompiler;
