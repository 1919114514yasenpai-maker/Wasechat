export const MAX_BOT_CODE_LENGTH = 8000;
export const MAX_BOT_STATE_LENGTH = 4096;
export const MAX_BOT_REPLIES = 3;
export const MAX_BOT_REPLY_LENGTH = 800;
export const MAX_BOT_LOGS = 5;
export const MAX_BOT_LOG_LENGTH = 200;
export const MAX_BOT_MSG_TEXT_LENGTH = 2000;
export const MAX_BOT_STORE_KEY_LENGTH = 64;
export const DEFAULT_BOT_TIMEOUT_MS = 800;

export const FORBIDDEN_STORE_KEYS = ['__proto__', 'constructor', 'prototype'] as const;

export type BotRoomType = 'dm' | 'pri';

export type BotRoomScope = 'all_private' | 'dm' | 'pri' | 'selected';

/**
 * Capability keys reserved for v2 self-bots.
 * v1 self-bots execute with no external capabilities enabled.
 */
export type SelfBotCapability =
  | 'storage:large'
  | 'net:http'
  | 'chat:send'
  | 'chat:poll'
  | 'notify:local'
  | 'privacy:external_text';

export interface SelfBotMsg {
  readonly roomId: string;
  readonly roomType: BotRoomType;
  readonly text: string;
  readonly userId: string;
  readonly now: number;
}

export interface SelfBotStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  del(key: string): void;
}

export interface SelfBotCtx {
  reply(text: unknown): void;
  log(value: unknown): void;
  store: SelfBotStore;
}

export interface SelfBotExecutionResult {
  ok: boolean;
  replies: string[];
  logs: string[];
  stateJson: string;
  error?: string;
  timedOut?: boolean;
}

export interface SelfBotDiagnostic {
  line: number;
  column: number;
  message: string;
}

export type SelfBotCompileResult =
  | {
      ok: true;
      target: 'js' | 'wasm';
      output: string | Uint8Array;
      diagnostics?: SelfBotDiagnostic[];
    }
  | {
      ok: false;
      diagnostics: SelfBotDiagnostic[];
    };

export interface SelfBotCompiler {
  id: string;
  label: string;
  compile(source: string): SelfBotCompileResult;
}

export interface SelfBotTemplate {
  id: string;
  name: string;
  icon: string;
  code: string;
}
