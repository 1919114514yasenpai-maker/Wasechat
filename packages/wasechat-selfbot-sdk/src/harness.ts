import {
  FORBIDDEN_STORE_KEYS,
  MAX_BOT_CODE_LENGTH,
  MAX_BOT_LOG_LENGTH,
  MAX_BOT_LOGS,
  MAX_BOT_MSG_TEXT_LENGTH,
  MAX_BOT_REPLIES,
  MAX_BOT_REPLY_LENGTH,
  MAX_BOT_STATE_LENGTH,
  MAX_BOT_STORE_KEY_LENGTH,
  type BotRoomType,
  type SelfBotCtx,
  type SelfBotExecutionResult,
  type SelfBotMsg,
} from './types.js';

const FORBIDDEN_KEY_SET = new Set<string>(FORBIDDEN_STORE_KEYS);

function safeStringify(value: unknown, maxLen: number): string {
  try {
    if (typeof value === 'string') return value.slice(0, maxLen);
    if (value === undefined || value === null) return '';
    return JSON.stringify(value).slice(0, maxLen);
  } catch {
    return String(value).slice(0, maxLen);
  }
}

export function isBotEligibleRoom(roomId: string | null | undefined): boolean {
  if (!roomId || typeof roomId !== 'string') return false;
  if (roomId.startsWith('dm_')) return true;
  if (roomId.startsWith('pri_') && roomId !== 'private_rooms') return true;
  return false;
}

export function getBotRoomType(roomId: string): BotRoomType | null {
  if (roomId.startsWith('dm_')) return 'dm';
  if (roomId.startsWith('pri_') && roomId !== 'private_rooms') return 'pri';
  return null;
}

export function parseStoreJson(raw: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (!FORBIDDEN_KEY_SET.has(k) && k.length <= MAX_BOT_STORE_KEY_LENGTH) {
          clean[k] = v;
        }
      }
      return clean;
    }
    return {};
  } catch {
    return {};
  }
}

export function validateSelfBotCode(code: string): { ok: true } | { ok: false; error: string } {
  if (typeof code !== 'string') {
    return { ok: false, error: 'コードは文字列である必要があります' };
  }
  if (code.length > MAX_BOT_CODE_LENGTH) {
    return { ok: false, error: `コードが長すぎます（最大 ${MAX_BOT_CODE_LENGTH} 文字）` };
  }
  return { ok: true };
}

export function validateSelfBotStateJson(
  raw: string
): { ok: true; state: Record<string, unknown>; serialized: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'stateJson は文字列である必要があります' };
  }
  if (raw.length > MAX_BOT_STATE_LENGTH) {
    return { ok: false, error: `stateJson が長すぎます（最大 ${MAX_BOT_STATE_LENGTH} 文字）` };
  }
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'stateJson は JSON オブジェクトである必要があります' };
    }
    const clean = parseStoreJson(raw || '{}');
    const serialized = JSON.stringify(clean);
    if (serialized.length > MAX_BOT_STATE_LENGTH) {
      return { ok: false, error: `stateJson が長すぎます（最大 ${MAX_BOT_STATE_LENGTH} 文字）` };
    }
    return { ok: true, state: clean, serialized };
  } catch {
    return { ok: false, error: 'stateJson の JSON 構文が不正です' };
  }
}

export interface MockSelfBotContextOptions {
  roomId?: string;
  roomType?: BotRoomType;
  text?: string;
  userId?: string;
  now?: number;
  stateJson?: string;
}

export interface MockSelfBotHarness {
  msg: SelfBotMsg;
  ctx: SelfBotCtx;
  getResult(ok?: boolean, error?: string): SelfBotExecutionResult;
}

/**
 * Creates a frozen `msg` and sandbox-equivalent `ctx` enforcing the exact v1
 * limits (reply count/length, log count/length, store key rules, and state size cap).
 */
export function createMockSelfBotContext(options: MockSelfBotContextOptions = {}): MockSelfBotHarness {
  const initialStateObj = parseStoreJson(options.stateJson ?? '{}');
  const safeInitialState = JSON.stringify(initialStateObj);
  const storeObj: Record<string, unknown> = { ...initialStateObj };
  const replies: string[] = [];
  const logs: string[] = [];

  const roomId = String(options.roomId ?? 'dm_test');
  const inferredType = getBotRoomType(roomId);
  const roomType: BotRoomType = options.roomType ?? inferredType ?? 'dm';

  const msg: SelfBotMsg = Object.freeze({
    roomId,
    roomType,
    text: String(options.text ?? '').slice(0, MAX_BOT_MSG_TEXT_LENGTH),
    userId: String(options.userId ?? 'test_user'),
    now: typeof options.now === 'number' && Number.isFinite(options.now) ? options.now : Date.now(),
  });

  const ctx: SelfBotCtx = {
    reply(text: unknown) {
      if (replies.length >= MAX_BOT_REPLIES) return;
      const body = safeStringify(text, MAX_BOT_REPLY_LENGTH).trim();
      if (body) replies.push(body);
    },
    log(value: unknown) {
      if (logs.length >= MAX_BOT_LOGS) return;
      logs.push(safeStringify(value, MAX_BOT_LOG_LENGTH));
    },
    store: {
      get(key: string) {
        if (typeof key !== 'string') return undefined;
        return Object.prototype.hasOwnProperty.call(storeObj, key) ? storeObj[key] : undefined;
      },
      set(key: string, value: unknown) {
        if (typeof key !== 'string' || key.length > MAX_BOT_STORE_KEY_LENGTH) return;
        if (FORBIDDEN_KEY_SET.has(key)) return;
        storeObj[key] = value;
      },
      del(key: string) {
        if (typeof key !== 'string') return;
        delete storeObj[key];
      },
    },
  };

  const getResult = (ok = true, error?: string): SelfBotExecutionResult => {
    let nextState = safeInitialState;
    if (ok) {
      try {
        const serialized = JSON.stringify(storeObj);
        if (serialized.length <= MAX_BOT_STATE_LENGTH) {
          nextState = serialized;
        }
      } catch {
        nextState = safeInitialState;
      }
    }
    return {
      ok,
      replies: [...replies],
      logs: [...logs],
      stateJson: nextState,
      ...(error !== undefined ? { error: String(error).slice(0, 240) } : {}),
    };
  };

  return { msg, ctx, getResult };
}

/**
 * Runs a typed self-bot handler function directly against the v1 mock harness
 * for fast unit testing in Node.js (never executes arbitrary code strings).
 */
export function runSelfBotHandler(
  handler: (msg: SelfBotMsg, ctx: SelfBotCtx) => void,
  options: MockSelfBotContextOptions = {}
): SelfBotExecutionResult {
  const harness = createMockSelfBotContext(options);
  try {
    handler(harness.msg, harness.ctx);
    return harness.getResult(true);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Execution error';
    return harness.getResult(false, message);
  }
}
