import React, { useEffect, useMemo, useState } from 'react';
import Icon from './Icon';
import { type ModalStyles } from './PollsGiftsModals';

export type BookmarkTargetType = 'tweet' | 'message';

export interface BookmarkListItem {
  id: string;
  ownerId: string;
  ownerUid: string;
  name: string;
  emoji: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkItem {
  id: string;
  ownerId: string;
  ownerUid: string;
  targetType: BookmarkTargetType;
  targetId: string;
  roomId?: string;
  roomName?: string;
  listIds: string[];
  authorId: string;
  isAnonymous?: boolean;
  previewText: string;
  previewImg?: string;
  isSticker?: boolean;
  sourceTime?: number;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ShareTargetRoomOption {
  id: string;
  label: string;
  category: 'dm' | 'private' | 'public';
}

export const BOOKMARK_LIST_EMOJIS = [
  '📌', '🔖', '⭐', '💡', '📸', '💬',
  '🎵', '🎮', '📚', '🗓️', '🍳', '✨',
];

export const MAX_BOOKMARK_LISTS = 20;
export const MAX_BOOKMARKS = 300;
export const MAX_LISTS_PER_BOOKMARK = 10;

export function computeBookmarkDocId(
  ownerId: string,
  targetType: BookmarkTargetType,
  targetId: string
): string {
  const input = `${ownerId}::${targetType}::${targetId}`;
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
  return `bm_${hex1}${hex2}`;
}

export function formatBookmarkShareText(
  list: BookmarkListItem,
  items: BookmarkItem[]
): string {
  const header = `${list.emoji || '📌'} まとめリスト「${list.name}」(${items.length}件)`;
  const desc = list.description?.trim() ? `\n${list.description.trim()}` : '';
  const lines: string[] = [];
  for (let i = 0; i < items.length && i < 8; i++) {
    const item = items[i];
    const who = item.isAnonymous || item.authorId === 'anon' ? '匿名' : `@${item.authorId}`;
    const body = (item.previewText || (item.previewImg ? '[画像]' : '投稿')).replace(/\s+/g, ' ').slice(0, 65);
    const notePart = item.note?.trim() ? `（メモ: ${item.note.trim().slice(0, 35)}）` : '';
    lines.push(`${i + 1}. ${who}: ${body}${notePart}`);
  }
  if (items.length > 8) {
    lines.push(`…ほか ${items.length - 8} 件`);
  }
  const full = `${header}${desc}\n\n${lines.join('\n')}`;
  return full.length > 960 ? full.slice(0, 957) + '...' : full;
}

const formatRelativeDate = (ts?: number): string => {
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

interface BookmarkPickerModalProps {
  isOpen: boolean;
  bookmark: BookmarkItem | null;
  lists: BookmarkListItem[];
  allBookmarks: BookmarkItem[];
  onClose: () => void;
  onToggleListMembership: (bookmarkId: string, listId: string) => Promise<void> | void;
  onCreateListAndAssign: (
    name: string,
    emoji: string,
    description: string,
    assignToBookmarkId?: string
  ) => Promise<boolean>;
  onUpdateNote: (bookmarkId: string, note: string) => Promise<void> | void;
  onRemoveBookmark: (bookmarkId: string) => Promise<void> | void;
  isBusy?: boolean;
  styles: ModalStyles;
  primaryStyle?: React.CSSProperties;
}

export const BookmarkPickerModal: React.FC<BookmarkPickerModalProps> = ({
  isOpen,
  bookmark,
  lists,
  allBookmarks,
  onClose,
  onToggleListMembership,
  onCreateListAndAssign,
  onUpdateNote,
  onRemoveBookmark,
  isBusy = false,
  styles,
  primaryStyle,
}) => {
  const [newListName, setNewListName] = useState('');
  const [newListEmoji, setNewListEmoji] = useState('📌');
  const [noteDraft, setNoteDraft] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isCreatingList, setIsCreatingList] = useState(false);

  useEffect(() => {
    if (isOpen && bookmark) {
      setNoteDraft(bookmark.note || '');
      setNewListName('');
      setErrorMsg('');
      setIsCreatingList(false);
    }
  }, [isOpen, bookmark?.id]);

  const listCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    allBookmarks.forEach((b) => {
      (b.listIds || []).forEach((lid) => {
        map[lid] = (map[lid] || 0) + 1;
      });
    });
    return map;
  }, [allBookmarks]);

  if (!isOpen || !bookmark) return null;

  const liveBookmark = allBookmarks.find((b) => b.id === bookmark.id) || bookmark;
  const assignedSet = new Set(liveBookmark.listIds || []);
  const displayAuthor =
    liveBookmark.isAnonymous || liveBookmark.authorId === 'anon'
      ? '匿名'
      : `@${liveBookmark.authorId}`;

  const handleQuickCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) {
      setErrorMsg('リスト名を入力してください');
      return;
    }
    if (trimmed.length > 32) {
      setErrorMsg('リスト名は32文字以内で入力してください');
      return;
    }
    if (lists.length >= MAX_BOOKMARK_LISTS) {
      setErrorMsg(`まとめリストは最大${MAX_BOOKMARK_LISTS}件まで作成できます`);
      return;
    }
    setErrorMsg('');
    setIsCreatingList(true);
    try {
      const ok = await onCreateListAndAssign(trimmed, newListEmoji, '', liveBookmark.id);
      if (ok) {
        setNewListName('');
      }
    } finally {
      setIsCreatingList(false);
    }
  };

  const handleSaveNote = async () => {
    if (noteDraft.trim().length > 140) {
      setErrorMsg('メモは140文字以内で入力してください');
      return;
    }
    setErrorMsg('');
    await onUpdateNote(liveBookmark.id, noteDraft.trim());
  };

  return (
    <div
      className="fixed inset-0 z-[10400] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />

        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="Bookmark" size={18} className="text-purple-500 shrink-0" />
            <h3 className="font-black text-sm truncate">ブックマーク・まとめ整理</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-transparent border-0 cursor-pointer"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 対象プレビュー */}
          <div className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3 flex gap-3 items-start`}>
            {liveBookmark.previewImg && (
              <img
                src={liveBookmark.previewImg}
                alt=""
                className="w-12 h-12 rounded-xl object-cover shrink-0 border border-black/10"
                referrerPolicy="no-referrer"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className={`text-[11px] font-bold ${styles.textMuted} flex items-center gap-1.5 truncate`}>
                <span>{displayAuthor}</span>
                <span>·</span>
                <span>
                  {liveBookmark.targetType === 'tweet'
                    ? 'タイムライン投稿'
                    : liveBookmark.roomName || 'トークメッセージ'}
                </span>
              </div>
              <p className="text-xs font-semibold mt-1 line-clamp-2 break-all leading-relaxed">
                {liveBookmark.previewText || (liveBookmark.previewImg ? '画像メッセージ' : '保存アイテム')}
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* まとめリストへの追加・解除 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black">まとめリストに追加</span>
              <span className={`text-[11px] font-medium ${styles.textMuted}`}>
                {assignedSet.size}/{MAX_LISTS_PER_BOOKMARK}件選択中
              </span>
            </div>

            {lists.length === 0 ? (
              <div className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-4 text-center text-xs ${styles.textMuted}`}>
                まだまとめリストがありません。下の欄から最初のリストを作れます。
              </div>
            ) : (
              <div className={`border ${styles.borderMain} rounded-2xl divide-y divide-slate-200/60 dark:divide-slate-800 overflow-hidden`}>
                {lists.map((list) => {
                  const checked = assignedSet.has(list.id);
                  const count = listCountMap[list.id] || 0;
                  return (
                    <button
                      key={list.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => onToggleListMembership(liveBookmark.id, list.id)}
                      className={`w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors border-0 cursor-pointer ${
                        checked
                          ? 'bg-purple-500/10 dark:bg-purple-500/15'
                          : 'bg-transparent hover:bg-slate-500/5'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-lg shrink-0 select-none">{list.emoji || '📌'}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{list.name}</div>
                          <div className={`text-[11px] ${styles.textMuted}`}>
                            {count}件 · {formatRelativeDate(list.updatedAt)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                          checked
                            ? 'bg-purple-600 border-purple-600 text-white'
                            : `${styles.borderMain} text-transparent`
                        }`}
                        style={checked ? primaryStyle : undefined}
                      >
                        <Icon name="Check" size={14} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* その場で新しいまとめリスト作成 */}
          <form onSubmit={handleQuickCreateList} className="space-y-2">
            <label className="text-xs font-black block">新しいまとめリストを作成して追加</label>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {BOOKMARK_LIST_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setNewListEmoji(em)}
                  className={`min-h-[36px] min-w-[36px] rounded-xl text-base flex items-center justify-center border cursor-pointer transition-transform ${
                    newListEmoji === em
                      ? 'border-purple-500 bg-purple-500/15 scale-105'
                      : `${styles.borderMain} bg-transparent opacity-70 hover:opacity-100`
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={32}
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="例: あとで読む / お気に入り"
                className={`flex-1 min-h-[44px] px-3 rounded-xl text-xs font-bold border outline-none focus:border-purple-500 ${styles.bgInput}`}
              />
              <button
                type="submit"
                disabled={isCreatingList || isBusy}
                className="min-h-[44px] px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer shrink-0 disabled:opacity-50"
                style={primaryStyle}
              >
                {isCreatingList ? '作成中...' : '作成'}
              </button>
            </div>
          </form>

          {/* 自分用メモ */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black">自分用メモ（任意）</label>
              <span className={`text-[10px] ${styles.textMuted}`}>{noteDraft.length}/140</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={140}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="あとで見返すときのメモを残せます"
                className={`flex-1 min-h-[44px] px-3 rounded-xl text-xs border outline-none focus:border-purple-500 ${styles.bgInput}`}
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSaveNote}
                className={`min-h-[44px] px-3.5 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} hover:border-purple-500 text-xs font-bold cursor-pointer shrink-0`}
              >
                保存
              </button>
            </div>
          </div>
        </div>

        <div className={`px-5 py-3 border-t ${styles.borderMain} flex items-center justify-between gap-3 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]`}>
          <button
            type="button"
            disabled={isBusy}
            onClick={async () => {
              await onRemoveBookmark(liveBookmark.id);
              onClose();
            }}
            className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold text-rose-500 hover:bg-rose-500/10 bg-transparent border-0 cursor-pointer flex items-center gap-1.5"
          >
            <Icon name="Trash2" size={14} />
            ブックマークを解除
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer"
            style={primaryStyle}
          >
            完了
          </button>
        </div>
      </div>
    </div>
  );
};

interface BookmarkListEditModalProps {
  isOpen: boolean;
  editingList: BookmarkListItem | null;
  listCount: number;
  onClose: () => void;
  onSave: (data: { id?: string; name: string; emoji: string; description: string }) => Promise<boolean>;
  onDelete?: (listId: string) => Promise<void>;
  styles: ModalStyles;
  primaryStyle?: React.CSSProperties;
}

export const BookmarkListEditModal: React.FC<BookmarkListEditModalProps> = ({
  isOpen,
  editingList,
  listCount,
  onClose,
  onSave,
  onDelete,
  styles,
  primaryStyle,
}) => {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('📌');
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(editingList?.name || '');
      setEmoji(editingList?.emoji || '📌');
      setDescription(editingList?.description || '');
      setErrorMsg('');
      setConfirmDelete(false);
    }
  }, [isOpen, editingList]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    if (!trimmedName) {
      setErrorMsg('リスト名を入力してください');
      return;
    }
    if (trimmedName.length > 32) {
      setErrorMsg('リスト名は32文字以内で入力してください');
      return;
    }
    if (trimmedDesc.length > 120) {
      setErrorMsg('説明文は120文字以内で入力してください');
      return;
    }
    if (!editingList && listCount >= MAX_BOOKMARK_LISTS) {
      setErrorMsg(`まとめリストは最大${MAX_BOOKMARK_LISTS}件まで作成できます`);
      return;
    }
    setErrorMsg('');
    setIsSaving(true);
    try {
      const ok = await onSave({
        id: editingList?.id,
        name: trimmedName,
        emoji: emoji || '📌',
        description: trimmedDesc,
      });
      if (ok) onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10450] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between`}>
          <div className="flex items-center gap-2">
            <Icon name="FolderPlus" size={18} className="text-purple-500" />
            <h3 className="font-black text-sm">
              {editingList ? 'まとめリストを編集' : '新しいまとめリスト'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="text-xs font-black block mb-2">アイコン絵文字</label>
            <div className="grid grid-cols-6 gap-2">
              {BOOKMARK_LIST_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setEmoji(em)}
                  className={`min-h-[44px] rounded-xl text-lg flex items-center justify-center border cursor-pointer transition-transform ${
                    emoji === em
                      ? 'border-purple-500 bg-purple-500/15 scale-105'
                      : `${styles.borderMain} bg-transparent hover:bg-slate-500/5`
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <label className="text-xs font-black">リスト名</label>
              <span className={`text-[10px] ${styles.textMuted}`}>{name.length}/32</span>
            </div>
            <input
              type="text"
              maxLength={32}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例: 大事な連絡、あとで見る画像"
              className={`w-full min-h-[44px] px-3.5 rounded-xl text-xs font-bold border outline-none focus:border-purple-500 ${styles.bgInput}`}
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <label className="text-xs font-black">メモ・説明（任意）</label>
              <span className={`text-[10px] ${styles.textMuted}`}>{description.length}/120</span>
            </div>
            <textarea
              rows={2}
              maxLength={120}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="このリストの用途やテーマなど"
              className={`w-full p-3 rounded-xl text-xs border outline-none focus:border-purple-500 resize-none ${styles.bgInput}`}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingList && onDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={async () => {
                      setIsSaving(true);
                      try {
                        await onDelete(editingList.id);
                        onClose();
                      } finally {
                        setIsSaving(false);
                      }
                    }}
                    className="min-h-[44px] px-3 rounded-xl bg-rose-600 text-white text-xs font-black border-0 cursor-pointer"
                  >
                    本当に削除する
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold bg-transparent border ${styles.borderMain} cursor-pointer`}
                  >
                    やめる
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[44px] px-3 rounded-xl text-rose-500 hover:bg-rose-500/10 text-xs font-bold bg-transparent border-0 cursor-pointer flex items-center gap-1"
                >
                  <Icon name="Trash2" size={14} /> リスト削除
                </button>
              )
            ) : (
              <span className={`text-[11px] ${styles.textMuted}`}>コイン消費なし・無料</span>
            )}

            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer disabled:opacity-50"
              style={primaryStyle}
            >
              {isSaving ? '保存中...' : editingList ? '更新する' : '作成する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RoomBookmarksDrawerProps {
  isOpen: boolean;
  activeRoomId: string;
  activeRoomName: string;
  bookmarks: BookmarkItem[];
  lists: BookmarkListItem[];
  onClose: () => void;
  onOpenPicker: (bookmark: BookmarkItem) => void;
  onOpenCreateList: () => void;
  onCopyText: (text: string) => void;
  onInsertQuote: (text: string) => void;
  onRemoveBookmark: (bookmarkId: string) => Promise<void> | void;
  onShareListToCurrentRoom: (list: BookmarkListItem, items: BookmarkItem[]) => Promise<void>;
  styles: ModalStyles;
  primaryStyle?: React.CSSProperties;
}

export const RoomBookmarksDrawer: React.FC<RoomBookmarksDrawerProps> = ({
  isOpen,
  activeRoomId,
  activeRoomName,
  bookmarks,
  lists,
  onClose,
  onOpenPicker,
  onOpenCreateList,
  onCopyText,
  onInsertQuote,
  onRemoveBookmark,
  onShareListToCurrentRoom,
  styles,
  primaryStyle,
}) => {
  const [scope, setScope] = useState<'room' | 'all' | 'share'>('room');
  const [selectedListId, setSelectedListId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [isSharing, setIsSharing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setSelectedListId('all');
    }
  }, [isOpen, activeRoomId]);

  const roomBookmarks = useMemo(
    () =>
      bookmarks
        .filter((b) => b.roomId === activeRoomId)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [bookmarks, activeRoomId]
  );

  const visibleBookmarks = useMemo(() => {
    const base = scope === 'room' ? roomBookmarks : bookmarks;
    return base
      .filter((b) => {
        if (selectedListId !== 'all' && !(b.listIds || []).includes(selectedListId)) return false;
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          (b.previewText || '').toLowerCase().includes(q) ||
          (b.authorId || '').toLowerCase().includes(q) ||
          (b.note || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [scope, roomBookmarks, bookmarks, selectedListId, search]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[10350] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-lg ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[86dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />

        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Icon name="Bookmark" size={18} className="text-purple-500 shrink-0" />
              <h3 className="font-black text-sm truncate">保存済み・まとめ</h3>
            </div>
            <p className={`text-[11px] ${styles.textMuted} truncate mt-0.5`}>
              {activeRoomName} · このトーク {roomBookmarks.length}件 / 全体 {bookmarks.length}件
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        {/* スコープ切替 */}
        <div className={`px-4 pt-3 pb-2 border-b ${styles.borderMain} space-y-2.5 shrink-0`}>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setScope('room')}
              className={`min-h-[40px] px-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition-colors ${
                scope === 'room'
                  ? 'bg-purple-600 text-white'
                  : `${styles.bgCardInner} ${styles.textMuted}`
              }`}
              style={scope === 'room' ? primaryStyle : undefined}
            >
              このトーク ({roomBookmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`min-h-[40px] px-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition-colors ${
                scope === 'all'
                  ? 'bg-purple-600 text-white'
                  : `${styles.bgCardInner} ${styles.textMuted}`
              }`}
              style={scope === 'all' ? primaryStyle : undefined}
            >
              すべて ({bookmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('share')}
              className={`min-h-[40px] px-2 rounded-xl text-xs font-bold border-0 cursor-pointer transition-colors flex items-center justify-center gap-1 ${
                scope === 'share'
                  ? 'bg-purple-600 text-white'
                  : `${styles.bgCardInner} ${styles.textMuted}`
              }`}
              style={scope === 'share' ? primaryStyle : undefined}
            >
              <Icon name="Share2" size={13} /> まとめ共有
            </button>
          </div>

          {scope !== 'share' && (
            <>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                  <Icon name="Search" size={14} />
                </span>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="本文・ユーザーID・メモで検索..."
                  className={`w-full min-h-[40px] pl-9 pr-3 rounded-xl text-xs border outline-none focus:border-purple-500 ${styles.bgInput}`}
                />
              </div>

              {lists.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedListId('all')}
                    className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold shrink-0 border cursor-pointer ${
                      selectedListId === 'all'
                        ? 'border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300'
                        : `${styles.borderMain} bg-transparent ${styles.textMuted}`
                    }`}
                  >
                    すべて
                  </button>
                  {lists.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setSelectedListId(l.id)}
                      className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold shrink-0 border cursor-pointer flex items-center gap-1 ${
                        selectedListId === l.id
                          ? 'border-purple-500 bg-purple-500/15 text-purple-600 dark:text-purple-300'
                          : `${styles.borderMain} bg-transparent ${styles.textMuted}`
                      }`}
                    >
                      <span>{l.emoji || '📌'}</span>
                      <span>{l.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {scope === 'share' ? (
            lists.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className={`text-xs ${styles.textMuted}`}>
                  トークに共有できる「まとめリスト」がまだありません。
                </p>
                <button
                  type="button"
                  onClick={onOpenCreateList}
                  className="min-h-[44px] px-4 rounded-xl bg-purple-600 text-white text-xs font-black border-0 cursor-pointer"
                  style={primaryStyle}
                >
                  新しいまとめリストを作成
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className={`text-[11px] ${styles.textMuted} leading-relaxed`}>
                  自分のまとめリストの内容を、現在開いている「{activeRoomName}」に読みやすいテキストとして共有できます。
                </p>
                {lists.map((l) => {
                  const listItems = bookmarks
                    .filter((b) => (b.listIds || []).includes(l.id))
                    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                  return (
                    <div
                      key={l.id}
                      className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3.5 flex items-center justify-between gap-3`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 font-bold text-xs">
                          <span className="text-base">{l.emoji || '📌'}</span>
                          <span className="truncate">{l.name}</span>
                        </div>
                        <div className={`text-[11px] ${styles.textMuted} mt-1`}>
                          {listItems.length}件 · {l.description ? l.description : `更新 ${formatRelativeDate(l.updatedAt)}`}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSharing || listItems.length === 0}
                        onClick={async () => {
                          setIsSharing(true);
                          try {
                            await onShareListToCurrentRoom(l, listItems);
                            onClose();
                          } finally {
                            setIsSharing(false);
                          }
                        }}
                        className="min-h-[44px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer shrink-0 disabled:opacity-40"
                        style={primaryStyle}
                      >
                        送信
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : visibleBookmarks.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="text-2xl opacity-70">🔖</div>
              <p className={`text-xs font-bold ${styles.textMuted}`}>
                {scope === 'room'
                  ? 'このトークで保存されたメッセージはまだありません。'
                  : '条件に一致するブックマークがありません。'}
              </p>
              <p className={`text-[11px] ${styles.textMuted}`}>
                トークの吹き出しをタップして「ブックマークに保存」から追加できます。
              </p>
            </div>
          ) : (
            visibleBookmarks.map((b) => {
              const displayWho =
                b.isAnonymous || b.authorId === 'anon' ? '匿名' : `@${b.authorId}`;
              const listLabels = lists
                .filter((l) => (b.listIds || []).includes(l.id))
                .map((l) => `${l.emoji || '📌'}${l.name}`);

              return (
                <div
                  key={b.id}
                  className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3.5 space-y-2`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className={`text-[11px] font-bold ${styles.textMuted} min-w-0 truncate`}>
                      <span>{displayWho}</span>
                      <span> · </span>
                      <span>{b.targetType === 'tweet' ? 'タイムライン' : b.roomName || 'トーク'}</span>
                      <span> · </span>
                      <span>{formatRelativeDate(b.sourceTime || b.createdAt)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenPicker(b)}
                      className={`text-[11px] font-bold text-purple-500 hover:underline bg-transparent border-0 cursor-pointer shrink-0 px-1.5 py-0.5`}
                    >
                      整理
                    </button>
                  </div>

                  <div className="flex gap-3 items-start">
                    {b.previewImg && (
                      <img
                        src={b.previewImg}
                        alt=""
                        className="w-14 h-14 rounded-xl object-cover shrink-0 border border-black/10"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <p className="text-xs leading-relaxed whitespace-pre-wrap break-all flex-1">
                      {b.previewText || (b.previewImg ? '[画像]' : '')}
                    </p>
                  </div>

                  {b.note && (
                    <div className={`text-[11px] ${styles.textMuted} pl-2.5 border-l-2 border-purple-500/50`}>
                      メモ: {b.note}
                    </div>
                  )}

                  {listLabels.length > 0 && (
                    <div className={`text-[11px] ${styles.textMuted}`}>
                      リスト: {listLabels.join(' · ')}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const txt = b.previewText || b.previewImg || '';
                        if (txt) onCopyText(txt);
                      }}
                      className={`min-h-[38px] px-2.5 rounded-lg border ${styles.borderMain} bg-transparent text-[11px] font-bold cursor-pointer flex items-center gap-1`}
                    >
                      <Icon name="Copy" size={12} /> コピー
                    </button>
                    {b.previewText && (
                      <button
                        type="button"
                        onClick={() => {
                          const who = b.isAnonymous || b.authorId === 'anon' ? '匿名' : `@${b.authorId}`;
                          onInsertQuote(`> ${who}: ${b.previewText.slice(0, 120)}\n`);
                          onClose();
                        }}
                        className={`min-h-[38px] px-2.5 rounded-lg border ${styles.borderMain} bg-transparent text-[11px] font-bold cursor-pointer flex items-center gap-1`}
                      >
                        <Icon name="CornerUpLeft" size={12} /> 引用入力
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(b.id)}
                      className="min-h-[38px] px-2.5 rounded-lg text-rose-500 hover:bg-rose-500/10 bg-transparent border-0 text-[11px] font-bold cursor-pointer ml-auto"
                    >
                      解除
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

interface ShareBookmarkListModalProps {
  isOpen: boolean;
  list: BookmarkListItem | null;
  items: BookmarkItem[];
  roomOptions: ShareTargetRoomOption[];
  onClose: () => void;
  onConfirmShare: (targetRoomId: string, list: BookmarkListItem, items: BookmarkItem[]) => Promise<void>;
  styles: ModalStyles;
  primaryStyle?: React.CSSProperties;
}

export const ShareBookmarkListModal: React.FC<ShareBookmarkListModalProps> = ({
  isOpen,
  list,
  items,
  roomOptions,
  onClose,
  onConfirmShare,
  styles,
  primaryStyle,
}) => {
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (isOpen && roomOptions.length > 0) {
      setSelectedRoomId((prev) =>
        roomOptions.some((r) => r.id === prev) ? prev : roomOptions[0].id
      );
    }
  }, [isOpen, roomOptions]);

  if (!isOpen || !list) return null;

  const previewMessage = formatBookmarkShareText(list, items);

  return (
    <div
      className="fixed inset-0 z-[10450] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md ${styles.bgCard} border ${styles.borderMain} rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh] animate-scaleUp`}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-2.5 mb-0.5 shrink-0" />
        <div className={`px-5 py-3.5 border-b ${styles.borderMain} flex items-center justify-between`}>
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="Share2" size={18} className="text-purple-500 shrink-0" />
            <h3 className="font-black text-sm truncate">まとめリストをトークに共有</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          <div>
            <label className="text-xs font-black block mb-1.5">送信先のトーク / DM</label>
            {roomOptions.length === 0 ? (
              <p className={`text-xs ${styles.textMuted}`}>送信できるトークルームがありません。</p>
            ) : (
              <select
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className={`w-full min-h-[44px] px-3 rounded-xl text-xs font-bold border outline-none focus:border-purple-500 ${styles.bgInput}`}
              >
                {roomOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <div className="text-xs font-black mb-1.5">送信内容のプレビュー</div>
            <pre
              className={`${styles.bgCardInner} border ${styles.borderMain} rounded-2xl p-3 text-[11px] whitespace-pre-wrap break-all font-sans leading-relaxed max-h-48 overflow-y-auto`}
            >
              {previewMessage}
            </pre>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`min-h-[44px] px-4 rounded-xl border ${styles.borderMain} bg-transparent text-xs font-bold cursor-pointer`}
            >
              キャンセル
            </button>
            <button
              type="button"
              disabled={isSending || !selectedRoomId || items.length === 0}
              onClick={async () => {
                setIsSending(true);
                try {
                  await onConfirmShare(selectedRoomId, list, items);
                  onClose();
                } finally {
                  setIsSending(false);
                }
              }}
              className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black border-0 cursor-pointer disabled:opacity-40"
              style={primaryStyle}
            >
              {isSending ? '送信中...' : 'このトークに送信'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
