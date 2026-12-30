import {
  MAX_BOT_CODE_LENGTH,
  MAX_BOT_REPLY_LENGTH,
  MAX_BOT_STATE_LENGTH,
  type BotMessageContext,
} from './botEngine';

export interface SandboxExecutionResult {
  ok: boolean;
  replies: string[];
  stateJson: string;
  logs: string[];
  error?: string;
  timedOut?: boolean;
}

const MAX_REPLIES = 3;
const MAX_LOGS = 5;
const DEFAULT_TIMEOUT_MS = 800;

function parseStoreJson(raw: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function buildSandboxSrcDoc(): string {
  // Strictly isolated: no network, no storage, no same-origin, no external scripts.
  // Only inline bootstrap executes, receiving user code and message payload via postMessage.
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline';" />
</head>
<body>
<script>
(function () {
  var MAX_REPLIES = ${MAX_REPLIES};
  var MAX_LOGS = ${MAX_LOGS};
  var MAX_REPLY_LEN = ${MAX_BOT_REPLY_LENGTH};
  var MAX_STATE_LEN = ${MAX_BOT_STATE_LENGTH};

  function safeStr(v, maxLen) {
    try {
      if (typeof v === 'string') return v.slice(0, maxLen);
      if (v === undefined || v === null) return '';
      return JSON.stringify(v).slice(0, maxLen);
    } catch (_) {
      return String(v).slice(0, maxLen);
    }
  }

  window.addEventListener('message', function (ev) {
    var data = ev.data;
    if (!data || data.type !== 'WASE_BOT_RUN' || typeof data.nonce !== 'string') return;
    var nonce = data.nonce;
    var replies = [];
    var logs = [];
    var storeObj = {};
    try {
      var parsed = JSON.parse(data.stateJson || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        storeObj = parsed;
      }
    } catch (_) {
      storeObj = {};
    }

    var ctx = {
      reply: function (text) {
        if (replies.length >= MAX_REPLIES) return;
        var s = safeStr(text, MAX_REPLY_LEN).trim();
        if (s) replies.push(s);
      },
      log: function (val) {
        if (logs.length >= MAX_LOGS) return;
        logs.push(safeStr(val, 200));
      },
      store: {
        get: function (key) {
          if (typeof key !== 'string') return undefined;
          return Object.prototype.hasOwnProperty.call(storeObj, key) ? storeObj[key] : undefined;
        },
        set: function (key, value) {
          if (typeof key !== 'string' || key.length > 64) return;
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
          storeObj[key] = value;
        },
        del: function (key) {
          if (typeof key !== 'string') return;
          delete storeObj[key];
        }
      }
    };

    var msg = Object.freeze({
      roomId: String(data.msg && data.msg.roomId || ''),
      roomType: String(data.msg && data.msg.roomType || 'dm'),
      text: String(data.msg && data.msg.text || ''),
      userId: String(data.msg && data.msg.userId || ''),
      now: Number(data.msg && data.msg.now || Date.now())
    });

    try {
      var fn = new Function('msg', 'ctx', '"use strict";\\n' + String(data.code || ''));
      fn(msg, ctx);
      var nextState = '{}';
      try {
        var serialized = JSON.stringify(storeObj);
        if (serialized.length <= MAX_STATE_LEN) {
          nextState = serialized;
        } else {
          nextState = String(data.stateJson || '{}');
        }
      } catch (_) {
        nextState = String(data.stateJson || '{}');
      }
      parent.postMessage({
        type: 'WASE_BOT_RESULT',
        nonce: nonce,
        ok: true,
        replies: replies,
        logs: logs,
        stateJson: nextState
      }, '*');
    } catch (err) {
      parent.postMessage({
        type: 'WASE_BOT_RESULT',
        nonce: nonce,
        ok: false,
        replies: replies,
        logs: logs,
        stateJson: String(data.stateJson || '{}'),
        error: err && err.message ? String(err.message).slice(0, 240) : 'Execution error'
      }, '*');
    }
  });
})();
</script>
</body>
</html>`;
}

function createNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return `nonce_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  throw new Error('Secure random generator is unavailable');
}

/**
 * Executes user-authored JavaScript self-bot code inside a hidden, strictly
 * sandboxed iframe (`sandbox="allow-scripts"`, NO `allow-same-origin`, CSP `default-src 'none'`).
 * Enforces a hard timeout by destroying the iframe if execution does not finish in time.
 */
export function executeSelfBotInSandbox(params: {
  code: string;
  ctx: BotMessageContext;
  stateJson: string;
  timeoutMs?: number;
  maxCodeLength?: number;
}): Promise<SandboxExecutionResult> {
  const {
    code,
    ctx,
    stateJson,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxCodeLength = MAX_BOT_CODE_LENGTH,
  } = params;
  const effectiveMaxLength = Math.min(Math.max(1, Math.trunc(maxCodeLength)), 64_000);
  const safeInitialState = JSON.stringify(parseStoreJson(stateJson));

  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return Promise.resolve({
      ok: false,
      replies: [],
      logs: [],
      stateJson: safeInitialState,
      error: 'ブラウザ環境でのみ実行できます',
    });
  }

  if (!code || !code.trim()) {
    return Promise.resolve({
      ok: true,
      replies: [],
      logs: [],
      stateJson: safeInitialState,
    });
  }

  if (code.length > effectiveMaxLength) {
    return Promise.resolve({
      ok: false,
      replies: [],
      logs: [],
      stateJson: safeInitialState,
      error: `コードが長すぎます（最大 ${effectiveMaxLength} 文字）`,
    });
  }

  return new Promise<SandboxExecutionResult>((resolve) => {
    const nonce = createNonce();
    const iframe = document.createElement('iframe');
    // Explicitly omit allow-same-origin, allow-forms, allow-popups, allow-top-navigation.
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    iframe.style.display = 'none';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';

    let settled = false;
    let timerId: number | null = null;

    const cleanup = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      window.removeEventListener('message', handleMessage);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const finish = (result: SandboxExecutionResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const handleMessage = (ev: MessageEvent) => {
      if (ev.source !== iframe.contentWindow) return;
      const data = ev.data;
      if (!data || data.type !== 'WASE_BOT_RESULT' || data.nonce !== nonce) return;

      const replies = Array.isArray(data.replies)
        ? data.replies
            .filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
            .slice(0, MAX_REPLIES)
            .map((s: string) => s.slice(0, MAX_BOT_REPLY_LENGTH))
        : [];
      const logs = Array.isArray(data.logs)
        ? data.logs
            .filter((x: unknown): x is string => typeof x === 'string')
            .slice(0, MAX_LOGS)
            .map((s: string) => s.slice(0, 200))
        : [];
      const nextState =
        typeof data.stateJson === 'string' && data.stateJson.length <= MAX_BOT_STATE_LENGTH
          ? JSON.stringify(parseStoreJson(data.stateJson))
          : safeInitialState;

      finish({
        ok: Boolean(data.ok),
        replies,
        logs,
        stateJson: nextState,
        error: typeof data.error === 'string' ? data.error.slice(0, 240) : undefined,
      });
    };

    window.addEventListener('message', handleMessage);

    timerId = window.setTimeout(() => {
      finish({
        ok: false,
        replies: [],
        logs: [],
        stateJson: safeInitialState,
        timedOut: true,
        error: `タイムアウトしました（${timeoutMs}ms 以内に終了させてください）`,
      });
    }, timeoutMs);

    iframe.addEventListener('load', () => {
      if (settled) return;
      try {
        iframe.contentWindow?.postMessage(
          {
            type: 'WASE_BOT_RUN',
            nonce,
            code,
            stateJson: safeInitialState,
            msg: {
              roomId: ctx.roomId,
              roomType: ctx.roomType,
              text: ctx.text.slice(0, 2000),
              userId: ctx.userId,
              now: (ctx.now ?? new Date()).getTime(),
            },
          },
          '*'
        );
      } catch (err) {
        finish({
          ok: false,
          replies: [],
          logs: [],
          stateJson: safeInitialState,
          error: err instanceof Error ? err.message : 'サンドボックス起動エラー',
        });
      }
    });

    iframe.srcdoc = buildSandboxSrcDoc();
    document.body.appendChild(iframe);
  });
}
