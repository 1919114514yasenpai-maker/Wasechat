import type { BotChannelKind, BotEvent, BotScriptResult, BotScriptRunOptions } from './ast.js';
import { runBotScript } from './interpreter.js';

export interface WaseChatContextLike {
  roomId: string;
  roomType?: 'dm' | 'pri';
  text: string;
  userId: string;
  now?: Date | number;
}

export function fromWaseChatContext(ctx: WaseChatContextLike): BotEvent {
  const channelKind: BotChannelKind =
    ctx.roomType === 'pri' || ctx.roomId.startsWith('pri_') ? 'group' : 'dm';
  const now =
    ctx.now instanceof Date
      ? ctx.now.getTime()
      : typeof ctx.now === 'number'
        ? ctx.now
        : Date.now();
  return {
    platform: 'wasechat',
    eventType: 'message',
    channel: {
      id: String(ctx.roomId || ''),
      kind: channelKind,
    },
    user: {
      id: String(ctx.userId || ''),
      name: String(ctx.userId || ''),
      roles: [],
    },
    text: String(ctx.text || ''),
    prefixes: ['!', '/'],
    now,
  };
}

export interface GenericWebhookPayload {
  platform?: string;
  eventType?: string;
  channelId: string;
  channelKind?: BotChannelKind;
  channelName?: string;
  userId: string;
  userName?: string;
  roles?: string[];
  text?: string;
  prefixes?: string[];
  messageId?: string;
  actionId?: string;
  timestamp?: number;
}

export function fromGenericWebhook(payload: GenericWebhookPayload): BotEvent {
  return {
    platform: String(payload.platform || 'webhook'),
    eventType: String(payload.eventType || 'message'),
    channel: {
      id: String(payload.channelId || ''),
      kind: payload.channelKind ?? 'public',
      ...(payload.channelName ? { name: String(payload.channelName) } : {}),
    },
    user: {
      id: String(payload.userId || ''),
      name: String(payload.userName || payload.userId || ''),
      roles: Array.isArray(payload.roles) ? payload.roles.map(String) : [],
    },
    text: String(payload.text || ''),
    ...(payload.prefixes ? { prefixes: payload.prefixes } : {}),
    ...(payload.messageId ? { messageId: payload.messageId } : {}),
    ...(payload.actionId ? { actionId: payload.actionId } : {}),
    now: typeof payload.timestamp === 'number' ? payload.timestamp : Date.now(),
  };
}

export interface DiscordMessageLike {
  id?: string;
  content: string;
  channelId: string;
  guildId?: string | null;
  createdTimestamp?: number;
  author: {
    id: string;
    username?: string;
    globalName?: string | null;
    bot?: boolean;
  };
  member?: {
    roles?: { cache?: { map?: (fn: (r: { name: string }) => string) => string[] } } | string[];
  } | null;
}

export function fromDiscordMessageLike(msg: DiscordMessageLike): BotEvent {
  let roles: string[] = [];
  if (Array.isArray(msg.member?.roles)) {
    roles = msg.member.roles.map(String);
  } else if (msg.member?.roles && 'cache' in msg.member.roles && typeof msg.member.roles.cache?.map === 'function') {
    roles = msg.member.roles.cache.map((r) => String(r.name));
  }
  return {
    platform: 'discord',
    eventType: 'message',
    channel: {
      id: String(msg.channelId || ''),
      kind: msg.guildId ? 'public' : 'dm',
    },
    user: {
      id: String(msg.author.id || ''),
      name: String(msg.author.globalName || msg.author.username || msg.author.id || ''),
      roles,
    },
    text: String(msg.content || ''),
    prefixes: ['!', '/'],
    ...(msg.id ? { messageId: msg.id } : {}),
    now: typeof msg.createdTimestamp === 'number' ? msg.createdTimestamp : Date.now(),
  };
}

export interface SlackEventLike {
  type?: string;
  text?: string;
  user?: string;
  channel?: string;
  channel_type?: string;
  ts?: string;
}

export function fromSlackEventLike(ev: SlackEventLike): BotEvent {
  const kind: BotChannelKind =
    ev.channel_type === 'im' ? 'dm' : ev.channel_type === 'mpim' || ev.channel_type === 'group' ? 'group' : 'public';
  const parsedTs = ev.ts ? Math.round(Number(ev.ts) * 1000) : Date.now();
  return {
    platform: 'slack',
    eventType: String(ev.type || 'message'),
    channel: {
      id: String(ev.channel || ''),
      kind,
    },
    user: {
      id: String(ev.user || ''),
      name: String(ev.user || ''),
      roles: [],
    },
    text: String(ev.text || ''),
    prefixes: ['!', '/'],
    ...(ev.ts ? { messageId: ev.ts } : {}),
    now: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
  };
}

export interface LineWebhookEventLike {
  type?: string;
  timestamp?: number;
  source?: {
    type?: string;
    userId?: string;
    groupId?: string;
    roomId?: string;
  };
  message?: {
    id?: string;
    type?: string;
    text?: string;
  };
}

export function fromLineWebhookEvent(ev: LineWebhookEventLike): BotEvent {
  const srcType = ev.source?.type;
  const channelKind: BotChannelKind = srcType === 'user' ? 'dm' : 'group';
  const channelId = ev.source?.groupId || ev.source?.roomId || ev.source?.userId || '';
  return {
    platform: 'line',
    eventType: String(ev.type || 'message'),
    channel: {
      id: String(channelId),
      kind: channelKind,
    },
    user: {
      id: String(ev.source?.userId || ''),
      name: String(ev.source?.userId || ''),
      roles: [],
    },
    text: String(ev.message?.text || ''),
    prefixes: ['!', '/'],
    ...(ev.message?.id ? { messageId: ev.message.id } : {}),
    now: typeof ev.timestamp === 'number' ? ev.timestamp : Date.now(),
  };
}

export interface BotRunner {
  run(event: BotEvent, overrides?: BotScriptRunOptions): BotScriptResult;
  runWaseChat(ctx: WaseChatContextLike, overrides?: BotScriptRunOptions): BotScriptResult;
  runWebhook(payload: GenericWebhookPayload, overrides?: BotScriptRunOptions): BotScriptResult;
}

export function createBotRunner(source: string, defaultOptions: BotScriptRunOptions = {}): BotRunner {
  let currentState = defaultOptions.stateJson ?? '{}';

  const execute = (event: BotEvent, overrides: BotScriptRunOptions = {}): BotScriptResult => {
    const res = runBotScript(source, event, {
      ...defaultOptions,
      ...overrides,
      stateJson: overrides.stateJson ?? currentState,
    });
    if (res.ok && overrides.stateJson === undefined) {
      currentState = res.stateJson;
    }
    return res;
  };

  return {
    run: execute,
    runWaseChat: (ctx, overrides) => execute(fromWaseChatContext(ctx), overrides),
    runWebhook: (payload, overrides) => execute(fromGenericWebhook(payload), overrides),
  };
}
