import React, { useMemo, useState } from 'react';
import Icon from '../../common/Icon';
import OfficialBadge from '../../common/OfficialBadge';
import { type ModalStyles } from './PollsGiftsModals';

export type InboxNotificationType =
  | 'mention_tweet'
  | 'mention_reply'
  | 'mention_message'
  | 'reply_tweet'
  | 'like_tweet'
  | 'cheer_tweet'
  | 'cheer_blog'
  | 'sticker_react'
  | 'qa_reply';

export interface InboxNotificationItem {
  id: string;
  recipientId: string;
  recipientUid: string;
  senderId: string;
  senderUid: string;
  type: InboxNotificationType;
  sourceId: string;
  parentId?: string;
  roomId?: string;
  roomName?: string;
  excerpt: string;
  isAnonymous?: boolean;
  isRead: boolean;
  createdAt: number;
}

export interface LocalSessionNotification {
  id: string;
  type: 'tweet' | 'message';
  u: string;
  t?: string;
  time: number;
  room?: string;
  label?: string;
}

export interface MentionCandidate {
  id: string;
  name?: string;
  avatarUrl?: string;
  isOfficial?: boolean;
  isVerified?: boolean;
  isFriend?: boolean;
  isRoomMember?: boolean;
}

export const MAX_MENTIONS_PER_POST = 5;
export const MAX_INBOX_NOTIFICATIONS = 100;

export function extractMentionUserIds(
  text: string,
  maxCount: number = MAX_MENTIONS_PER_POST
): string[] {
  if (!text) return [];
  const matches = text.matchAll(/(?:^|[\s\n(（、「。!！?？])@([a-zA-Z0-9_\-]{1,48})/g);
  const result: string[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    const uid = m[1];
    if (uid && !seen.has(uid)) {
      seen.add(uid);
      result.push(uid);
      if (result.length >= maxCount) break;
    }
  }
  return result;
}

export function textMentionsUser(text: string | undefined | null, userId?: string | null): boolean {
  if (!text || !userId) return false;
  return extractMentionUserIds(text, 20).includes(userId);
}

export function getActiveMentionQuery(
  text: string,
  caretPos?: number | null
): { query: string; startIndex: number; endIndex: number } | null {
  if (typeof text !== 'string') return null;
  const cursor = typeof caretPos === 'number' && caretPos >= 0 ? Math.min(caretPos, text.length) : text.length;
  const before = text.slice(0, cursor);
  const match = before.match(/(?:^|[\s\n(（、「。!！?？])@([a-zA-Z0-9_\-]{0,32})$/);
  if (!match) return null;
  const query = match[1] || '';
  const atPos = before.lastIndexOf('@' + query);
  if (atPos < 0) return null;
  return {
    query,
    startIndex: atPos,
    endIndex: cursor,
  };
}

export function insertMentionToken(
  text: string,
  userId: string,
  caretPos?: number | null
): { nextText: string; nextCaret: number } {
  const active = getActiveMentionQuery(text, caretPos);
  if (!active) {
    const spacer = text && !text.endsWith(' ') && !text.endsWith('\n') ? ' ' : '';
    const nextText = `${text}${spacer}@${userId} `;
    return { nextText, nextCaret: nextText.length };
  }
  const inserted = `@${userId} `;
  const nextText = text.slice(0, active.startIndex) + inserted + text.slice(active.endIndex);
  const nextCaret = active.startIndex + inserted.length;
  return { nextText, nextCaret };
}

export function computeDeterministicNotifId(parts: string[]): string {
  const input = parts.join('::');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `notif_${hex1}${hex2}`;
}

const formatRelativeTime = (ts?: number): string => {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'たった今';
  if (mins < 60) return `${mins}分前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}時間前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}日前`;
  return new Date(ts).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' });
};

interface MentionSuggestOverlayProps {
  query: string | null;
  candidates: MentionCandidate[];
  onSelect: (userId: string) => void;
  renderAvatar: (userId: string, sizeClass?: string) => React.ReactNode;
  styles: ModalStyles;
  placement?: 'top' | 'bottom';
}

export const MentionSuggestOverlay: React.FC<MentionSuggestOverlayProps> = ({
  query,
  candidates,
  onSelect,
  renderAvatar,
  styles,
  placement = 'top',
}) => {
  const filtered = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return candidates
      .filter((c) => {
        if (!q) return true;
        return (
          c.id.toLowerCase().includes(q) ||
          (c.name && c.name.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const scoreA = (a.isFriend ? 4 : 0) + (a.isRoomMember ? 2 : 0) + (a.isOfficial ? 1 : 0);
        const scoreB = (b.isFriend ? 4 : 0) + (b.isRoomMember ? 2 : 0) + (b.isOfficial ? 1 : 0);
        if (scoreA !== scoreB) return scoreB - scoreA;
        return a.id.localeCompare(b.id);
      })
      .slice(0, 6);
  }, [query, candidates]);

  if (query === null || filtered.length === 0) return null;

  const positionClass =
    placement === 'bottom'
      ? 'top-full mt-1.5 left-0 right-0'
      : 'bottom-full mb-2 left-0 right-0';

  return (
    <div
      className={`absolute ${positionClass} z-[80] ${styles.bgCard} border ${styles.borderMain} rounded-2xl shadow-2xl overflow-hidden animate-fadeIn`}
    >
      <div className={`px-3 py-1.5 border-b ${styles.borderMain} flex items-center justify-between text-[10px] font-bold ${styles.textMuted}`}>
        <span className="flex items-center gap-1">
          <Icon name="AtSign" size={11} className="text-purple-500" />
          メンション候補（タップで挿入）
        </span>
        <span className="tabular-nums">{filtered.length}件</span>
      </div>
      <div className="max-h-52 overflow-y-auto divide-y divide-slate-200/50 dark:divide-slate-800/70">
        {filtered.map((c) => (
          <button
            key={c.id}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={(e) => {
              e.preventDefault();
              onSelect(c.id);
            }}
            className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2.5 text-left bg-transparent hover:bg-purple-500/10 border-0 cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {renderAvatar(c.id, 'w-7 h-7 text-[10px]')}
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-xs font-bold truncate">
                  <span className="truncate">{c.name || c.id}</span>
                  {c.isOfficial && (
                    <OfficialBadge verified={Boolean(c.isVerified)} size={13} />
                  )}
                </div>
                <div className={`text-[11px] font-mono ${styles.textMuted} truncate`}>
                  @{c.id}
                </div>
              </div>
            </div>
            {(c.isFriend || c.isRoomMember) && (
              <span className={`text-[10px] font-bold ${styles.textMuted} shrink-0`}>
                {c.isFriend ? '友達' : 'トーク参加者'}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
};

interface NotificationInboxModalProps {
  isOpen: boolean;
  inboxItems: InboxNotificationItem[];
  sessionItems: LocalSessionNotification[];
  onClose: () => void;
  onMarkOneRead: (notifId: string) => Promise<void> | void;
  onMarkAllRead: () => Promise<void> | void;
  onClearAll: () => Promise<void> | void;
  onNavigateInboxItem: (item: InboxNotificationItem) => void;
  onNavigateSessionItem: (item: LocalSessionNotification) => void;
  renderUserAvatar: (userId: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  renderUserBadge?: (userId: string) => React.ReactNode;
  styles: ModalStyles;
  primaryStyle?: React.CSSProperties;
}

type UnifiedNotifEntry =
  | {
      kind: 'inbox';
      id: string;
      createdAt: number;
      isRead: boolean;
      category: 'mentions' | 'activity';
      item: InboxNotificationItem;
    }
  | {
      kind: 'session';
      id: string;
      createdAt: number;
      isRead: boolean;
      category: 'mentions' | 'activity';
      item: LocalSessionNotification;
    };

export const NotificationInboxModal: React.FC<NotificationInboxModalProps> = ({
  isOpen,
  inboxItems,
  sessionItems,
  onClose,
  onMarkOneRead,
  onMarkAllRead,
  onClearAll,
  onNavigateInboxItem,
  onNavigateSessionItem,
  renderUserAvatar,
  renderUserBadge,
  styles,
  primaryStyle,
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'mentions' | 'activity' | 'unread'>('all');

  const unifiedEntries = useMemo<UnifiedNotifEntry[]>(() => {
    const inboxSourceIds = new Set(inboxItems.map((n) => n.sourceId));
    const list: UnifiedNotifEntry[] = inboxItems.map((n) => ({
      kind: 'inbox',
      id: n.id,
      createdAt: n.createdAt || 0,
      isRead: Boolean(n.isRead),
      category:
        n.type === 'mention_tweet' || n.type === 'mention_reply' || n.type === 'mention_message'
          ? 'mentions'
          : 'activity',
      item: n,
    }));

    sessionItems.forEach((s) => {
      const rawSource = s.id.replace(/^(msg_|tweet_)/, '');
      if (inboxSourceIds.has(rawSource)) return;
      const isMentionLabel = s.label === 'メンション';
      list.push({
        kind: 'session',
        id: s.id,
        createdAt: s.time || 0,
        isRead: false,
        category: isMentionLabel ? 'mentions' : 'activity',
        item: s,
      });
    });

    return list.sort((a, b) => b.createdAt - a.createdAt);
  }, [inboxItems, sessionItems]);

  const counts = useMemo(() => {
    let mentions = 0;
    let activity = 0;
    let unread = 0;
    unifiedEntries.forEach((e) => {
      if (e.category === 'mentions') mentions++;
      else activity++;
      if (!e.isRead) unread++;
    });
    return { all: unifiedEntries.length, mentions, activity, unread };
  }, [unifiedEntries]);

  const filteredEntries = useMemo(() => {
    return unifiedEntries.filter((e) => {
      if (activeTab === 'mentions') return e.category === 'mentions';
      if (activeTab === 'activity') return e.category === 'activity';
      if (activeTab === 'unread') return !e.isRead;
      return true;
    });
  }, [unifiedEntries, activeTab]);

  if (!isOpen) return null;

  const describeInboxAction = (item: InboxNotificationItem): { label: string; icon: string; iconColor: string } => {
    switch (item.type) {
      case 'mention_tweet':
        return { label: 'がタイムラインであなたをメンションしました', icon: 'AtSign', iconColor: 'text-purple-500' };
      case 'mention_reply':
        return { label: 'が返信であなたをメンションしました', icon: 'AtSign', iconColor: 'text-purple-500' };
      case 'mention_message':
        return {
          label: `が${item.roomName ? `「${item.roomName}」で` : 'トークで'}あなたをメンションしました`,
          icon: 'AtSign',
          iconColor: 'text-purple-500',
        };
      case 'reply_tweet':
        return { label: 'があなたの投稿に返信しました', icon: 'MessageSquare', iconColor: 'text-cyan-500' };
      case 'like_tweet':
        return { label: 'があなたの投稿にいいねしました', icon: 'Heart', iconColor: 'text-pink-500' };
      case 'cheer_tweet':
        return { label: 'があなたの投稿にコインエールを送りました', icon: 'Coins', iconColor: 'text-amber-500' };
      case 'cheer_blog':
        return { label: 'があなたのブログにコインエールを送りました', icon: 'Coins', iconColor: 'text-amber-500' };
      case 'sticker_react':
        return { label: 'がスタンプリアクションしました', icon: 'Smile', iconColor: 'text-purple-500' };
      case 'qa_reply':
        return { label: '（運営）があなたの質問に返答しました', icon: 'MessageSquare', iconColor: 'text-emerald-500' };
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10400] bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />

        {/* Header */}
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="Bell" size={18} className="text-purple-500 shrink-0" />
            <h3 className="font-black text-sm truncate">専用通知ボックス</h3>
            {counts.unread > 0 && (
              <span className="text-[11px] font-bold text-purple-600 dark:text-purple-300 tabular-nums">
                · 未読 {counts.unread}件
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {counts.unread > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold text-purple-600 dark:text-purple-300 hover:bg-purple-500/10 bg-transparent border-0 cursor-pointer flex items-center gap-1"
              >
                <Icon name="CheckCheck" size={14} /> すべて既読
              </button>
            )}
            {counts.all > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold ${styles.textMuted} hover:text-rose-500 bg-transparent border-0 cursor-pointer`}
              >
                クリア
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
              aria-label="閉じる"
            >
              <Icon name="X" size={18} />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className={`px-4 py-2.5 border-b ${styles.borderMain} flex gap-1.5 overflow-x-auto no-scrollbar shrink-0`}>
          {[
            { id: 'all' as const, label: `すべて (${counts.all})` },
            { id: 'mentions' as const, label: `@メンション (${counts.mentions})` },
            { id: 'activity' as const, label: `返信・いいね (${counts.activity})` },
            { id: 'unread' as const, label: `未読 (${counts.unread})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold shrink-0 border cursor-pointer tabular-nums transition-colors ${
                activeTab === tab.id
                  ? 'bg-purple-600 border-purple-600 text-white'
                  : `${styles.bgCardInner} ${styles.borderMain} ${styles.textMuted} hover:border-purple-500`
              }`}
              style={activeTab === tab.id ? primaryStyle : undefined}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {filteredEntries.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-purple-500/10 text-purple-500 flex items-center justify-center mx-auto">
                <Icon name="Bell" size={22} />
              </div>
              <div className="text-xs font-black">
                {activeTab === 'unread'
                  ? '未読の通知はありません'
                  : activeTab === 'mentions'
                  ? '@メンションの通知はまだありません'
                  : '通知はまだありません'}
              </div>
            </div>
          ) : (
            filteredEntries.map((entry) => {
              if (entry.kind === 'inbox') {
                const item = entry.item;
                const isAnon = Boolean(item.isAnonymous);
                const meta = describeInboxAction(item);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={async () => {
                      if (!item.isRead) {
                        await onMarkOneRead(item.id);
                      }
                      onNavigateInboxItem(item);
                    }}
                    className={`w-full min-h-[60px] p-3.5 rounded-2xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                      item.isRead
                        ? `${styles.bgCardInner} ${styles.borderMain} opacity-85 hover:opacity-100`
                        : `${styles.bgCardInner} border-purple-500/50 bg-purple-500/5 hover:border-purple-500`
                    }`}
                  >
                    <div className="relative shrink-0">
                      {renderUserAvatar(item.senderId, isAnon, 'w-10 h-10 text-xs')}
                      <span className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full ${styles.bgCard} border ${styles.borderMain} flex items-center justify-center ${meta.iconColor}`}>
                        <Icon name={meta.icon} size={11} />
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs leading-snug">
                          <span className="font-black text-purple-600 dark:text-purple-400 inline-flex items-center gap-1 align-middle">
                            {isAnon ? '匿名ユーザー' : `@${item.senderId}`}
                            {!isAnon && renderUserBadge?.(item.senderId)}
                          </span>
                          <span>{meta.label}</span>
                        </p>
                        {!item.isRead && (
                          <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0 mt-1.5" />
                        )}
                      </div>
                      {item.excerpt && (
                        <p className={`text-[11px] ${styles.textMuted} mt-1 line-clamp-2 break-all`}>
                          {item.excerpt}
                        </p>
                      )}
                      <div className={`text-[10px] ${styles.textMuted} mt-1 tabular-nums`}>
                        {item.roomName || (item.type === 'mention_message' ? 'トーク' : 'タイムライン')}
                        {' · '}
                        {formatRelativeTime(item.createdAt)}
                      </div>
                    </div>
                  </button>
                );
              }

              const s = entry.item;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onNavigateSessionItem(s)}
                  className={`w-full min-h-[60px] p-3.5 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-400 text-left flex items-start gap-3 transition-colors cursor-pointer`}
                >
                  <div className="relative shrink-0">
                    {renderUserAvatar(s.u, false, 'w-10 h-10 text-xs')}
                    <span className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full ${styles.bgCard} border ${styles.borderMain} flex items-center justify-center text-emerald-500`}>
                      <Icon name={s.type === 'tweet' ? 'Sparkles' : 'MessageCircle'} size={11} />
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs leading-snug">
                      <span className="font-black text-purple-600 dark:text-purple-400 inline-flex items-center gap-1 align-middle">
                        @{s.u}
                        {renderUserBadge?.(s.u)}
                      </span>
                      {s.type === 'tweet' ? ' が新しく投稿しました。' : ` から${s.label || 'メッセージ'}が届きました。`}
                    </div>
                    {s.t && (
                      <p className={`text-[11px] ${styles.textMuted} mt-1 line-clamp-2 break-all`}>
                        {s.t}
                      </p>
                    )}
                    <div className={`text-[10px] ${styles.textMuted} mt-1 tabular-nums`}>
                      {s.type === 'tweet' ? 'タイムライン' : s.label || 'トーク'}
                      {' · '}
                      {formatRelativeTime(s.time)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
