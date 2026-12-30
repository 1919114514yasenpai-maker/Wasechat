import type { BotCard, BotCardButton } from './ast.js';

export const FORBIDDEN_PROPERTIES = new Set<string>(['__proto__', 'constructor', 'prototype']);

export function isSafeKey(key: string): boolean {
  return typeof key === 'string' && key.length <= 64 && !FORBIDDEN_PROPERTIES.has(key);
}

/**
 * Validates regex patterns to prevent ReDoS (nested quantifiers / excessive length).
 */
export function compileSafeRegex(pattern: string): RegExp | null {
  if (typeof pattern !== 'string' || pattern.length === 0 || pattern.length > 120) {
    return null;
  }
  if (/([+*?])\1/.test(pattern)) {
    return null;
  }
  // Linear-time group scan to reject nested quantifiers or alternation inside quantified groups.
  const stack: Array<{ hasRiskyInner: boolean }> = [];
  let inCharClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '[' && !inCharClass) {
      inCharClass = true;
      continue;
    }
    if (ch === ']' && inCharClass) {
      inCharClass = false;
      continue;
    }
    if (inCharClass) continue;
    if (ch === '(') {
      stack.push({ hasRiskyInner: false });
    } else if (ch === '|' || ch === '+' || ch === '*' || ch === '?' || ch === '{') {
      const top = stack[stack.length - 1];
      if (top) {
        top.hasRiskyInner = true;
      }
    } else if (ch === ')') {
      const group = stack.pop();
      if (!group) continue;
      const next = pattern[i + 1];
      const quantified = next === '+' || next === '*' || next === '{';
      if (quantified && group.hasRiskyInner) {
        return null;
      }
      const parent = stack[stack.length - 1];
      if (parent && (group.hasRiskyInner || quantified)) {
        parent.hasRiskyInner = true;
      }
    }
  }
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return null;
  }
}

export interface ParsedBotCommand {
  prefix: string;
  name: string;
  args: string[];
  rawArgs: string;
}

export function parseBotCommand(text: string, prefixes: readonly string[] = ['!', '/']): ParsedBotCommand | null {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return null;

  const sortedPrefixes = [...prefixes]
    .filter((p) => typeof p === 'string' && p.length > 0)
    .sort((a, b) => b.length - a.length);

  for (const prefix of sortedPrefixes) {
    if (!trimmed.startsWith(prefix)) continue;
    const after = trimmed.slice(prefix.length).trim();
    if (!after) return null;

    const firstSpace = after.search(/\s/);
    const rawName = firstSpace === -1 ? after : after.slice(0, firstSpace);
    const rawArgs = firstSpace === -1 ? '' : after.slice(firstSpace + 1).trim();
    const args = tokenizeCommandArgs(rawArgs);
    return {
      prefix,
      name: rawName.toLowerCase(),
      args,
      rawArgs,
    };
  }
  return null;
}

export function tokenizeCommandArgs(rawArgs: string): string[] {
  const input = String(rawArgs ?? '').trim();
  if (!input) return [];
  const args: string[] = [];
  let i = 0;
  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i] ?? '')) i++;
    if (i >= input.length) break;
    const ch = input[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let buf = '';
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          i++;
          buf += input[i] ?? '';
        } else {
          buf += input[i] ?? '';
        }
        i++;
      }
      if (i < input.length && input[i] === quote) i++;
      args.push(buf);
    } else {
      let buf = '';
      while (i < input.length && !/\s/.test(input[i] ?? '')) {
        buf += input[i] ?? '';
        i++;
      }
      args.push(buf);
    }
  }
  return args;
}

export interface DiceRollResult {
  total: number;
  rolls: number[];
  count: number;
  sides: number;
}

export function rollDiceExpr(expr: string, rng: () => number = Math.random): DiceRollResult | null {
  const m = /^\s*(\d{1,2})\s*[dD]\s*(\d{1,4})\s*$/.exec(String(expr ?? ''));
  if (!m) return null;
  const count = Number(m[1]);
  const sides = Number(m[2]);
  if (!Number.isInteger(count) || !Number.isInteger(sides) || count < 1 || count > 20 || sides < 2 || sides > 1000) {
    return null;
  }
  const rolls: number[] = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    const val = Math.floor(rng() * sides) + 1;
    rolls.push(val);
    total += val;
  }
  return { total, rolls, count, sides };
}

export function parseStoreObject(raw: string | undefined): Record<string, unknown> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (isSafeKey(k)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function botValueToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export function isBotTruthy(val: unknown): boolean {
  if (val === null || val === undefined || val === false) return false;
  if (typeof val === 'number') return val !== 0 && !Number.isNaN(val);
  if (typeof val === 'string') return val.length > 0;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

export function normalizeBotCard(raw: unknown): BotCard | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const title = botValueToString(rec.title).trim().slice(0, 120);
  const body = botValueToString(rec.body).trim().slice(0, 800);
  const footer = rec.footer !== undefined ? botValueToString(rec.footer).trim().slice(0, 120) : undefined;
  const buttons: BotCardButton[] = [];
  if (Array.isArray(rec.buttons)) {
    for (const b of rec.buttons.slice(0, 5)) {
      if (typeof b === 'string' && b.trim()) {
        const label = b.trim().slice(0, 40);
        buttons.push({ id: label, label });
      } else if (b && typeof b === 'object' && !Array.isArray(b)) {
        const br = b as Record<string, unknown>;
        const label = botValueToString(br.label ?? br.id).trim().slice(0, 40);
        const id = botValueToString(br.id ?? label).trim().slice(0, 40);
        if (label) buttons.push({ id, label });
      }
    }
  }
  if (!title && !body) return null;
  const lines: string[] = [];
  if (title) lines.push(`【${title}】`);
  if (body) lines.push(body);
  if (buttons.length > 0) lines.push(buttons.map((b) => `[${b.label}]`).join(' '));
  if (footer) lines.push(footer);
  return {
    title,
    body,
    ...(footer ? { footer } : {}),
    ...(buttons.length > 0 ? { buttons } : {}),
    fallbackText: lines.join('\n').slice(0, 800),
  };
}
