import React, { useMemo, useState } from 'react';
import Icon from '../common/Icon';
import {
  formatDateTimeLocalInput,
  formatRemainingUntil,
  parseDateTimeLocalInput,
  type ScheduledPostItem,
} from '../../lib/social/draftsAndSchedule';

export interface ScheduledPostsModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: ScheduledPostItem[];
  onSendNow: (id: string) => void;
  onReschedule: (id: string, nextScheduledAt: number) => void;
  onCancel: (id: string) => void;
  styles: any;
  theme: string;
  customCardStyle?: React.CSSProperties;
}

const ScheduledPostsModal: React.FC<ScheduledPostsModalProps> = ({
  isOpen,
  onClose,
  items,
  onSendNow,
  onReschedule,
  onCancel,
  styles,
  theme,
  customCardStyle,
}) => {
  const [filterKind, setFilterKind] = useState<'all' | 'message' | 'tweet' | 'blog'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDateStr, setEditDateStr] = useState('');

  const filtered = useMemo(() => {
    const list = filterKind === 'all' ? items : items.filter((it) => it.kind === filterKind);
    return [...list].sort((a, b) => a.scheduledAt - b.scheduledAt);
  }, [items, filterKind]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[180] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-lg max-h-[85dvh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${styles.bgCard} ${styles.borderMain}`}
        style={customCardStyle}
      >
        <div className={`px-5 py-4 border-b ${styles.borderMain} flex items-center justify-between gap-2 shrink-0`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-2 rounded-xl bg-sky-500/15 text-sky-500 shrink-0">
              <Icon name="Clock" size={18} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">予約送信・予約投稿一覧</h3>
              <p className="text-[10px] font-bold text-slate-400">
                設定時刻になると端末から自動で暗号化送信・投稿されます
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className={`px-4 pt-3 pb-2 border-b ${styles.borderMain} shrink-0`}>
          <div className={`grid grid-cols-4 gap-1 p-1 rounded-xl ${styles.bgInput}`}>
            {[
              { id: 'all', label: `すべて (${items.length})` },
              { id: 'message', label: `DM・部屋 (${items.filter((i) => i.kind === 'message').length})` },
              { id: 'tweet', label: `投稿 (${items.filter((i) => i.kind === 'tweet').length})` },
              { id: 'blog', label: `ブログ (${items.filter((i) => i.kind === 'blog').length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterKind(t.id as any)}
                className={`py-1.5 px-1 rounded-lg text-[10px] font-black border-0 cursor-pointer transition truncate ${
                  filterKind === t.id
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'bg-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filtered.length === 0 ? (
            <div className="py-14 text-center space-y-2 text-slate-400">
              <Icon name="Clock" size={28} className="mx-auto opacity-40" />
              <p className="text-xs font-bold">予約されている投稿・メッセージはありません</p>
            </div>
          ) : (
            filtered.map((item) => {
              const kindBadge =
                item.kind === 'message'
                  ? { label: item.roomLabel || item.roomId, cls: 'bg-purple-500/15 text-purple-500' }
                  : item.kind === 'blog'
                  ? { label: 'ブログ', cls: 'bg-emerald-500/15 text-emerald-500' }
                  : { label: 'タイムライン', cls: 'bg-sky-500/15 text-sky-500' };

              const isEditing = editingId === item.id;
              const isSending = item.status === 'sending';
              const isFailed = item.status === 'failed';

              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-2xl border space-y-2.5 ${
                    isFailed
                      ? 'border-rose-500/40 bg-rose-500/5'
                      : `${styles.borderMain} ${theme === 'dark' ? 'bg-slate-900/50' : 'bg-slate-50'}`
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full truncate max-w-[180px] ${kindBadge.cls}`}>
                        {kindBadge.label}
                      </span>
                      {item.kind !== 'blog' && item.isAnonymous && (
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-400">
                          匿名
                        </span>
                      )}
                      {isSending && (
                        <span className="text-[10px] font-black text-sky-500 animate-pulse">送信中...</span>
                      )}
                      {isFailed && (
                        <span className="text-[10px] font-black text-rose-500">失敗</span>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-black text-sky-600 dark:text-sky-400 font-mono">
                        {new Date(item.scheduledAt).toLocaleString('ja-JP', {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                      <div className="text-[9px] font-bold text-slate-400">
                        {formatRemainingUntil(item.scheduledAt)}
                      </div>
                    </div>
                  </div>

                  {item.kind === 'blog' ? (
                    <div className="space-y-1">
                      <div className="text-xs font-black truncate">{item.title}</div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 whitespace-pre-wrap">
                        {item.content}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-xs font-medium line-clamp-3 whitespace-pre-wrap break-words">
                        {item.text || '（画像のみ）'}
                      </p>
                      {item.img && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-500">
                          <Icon name={typeof item.img === 'string' && item.img.startsWith('/api/video-proxy?') ? 'Play' : 'Image'} size={11} />
                          {typeof item.img === 'string' && item.img.startsWith('/api/video-proxy?') ? '動画添付あり' : '画像添付あり'}
                        </span>
                      )}
                    </div>
                  )}

                  {isFailed && item.errorMsg && (
                    <div className="text-[10px] font-bold text-rose-500">{item.errorMsg}</div>
                  )}

                  {isEditing ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="datetime-local"
                        value={editDateStr}
                        min={formatDateTimeLocalInput(Date.now() + 60000)}
                        onChange={(e) => setEditDateStr(e.target.value)}
                        className={`flex-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border outline-none ${styles.bgInput}`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const ts = parseDateTimeLocalInput(editDateStr);
                          if (ts && ts > Date.now() + 15000) {
                            onReschedule(item.id, ts);
                            setEditingId(null);
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-[11px] font-black border-0 cursor-pointer"
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1.5 rounded-xl bg-transparent text-slate-400 text-[11px] font-bold border-0 cursor-pointer"
                      >
                        戻る
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => {
                          setEditingId(item.id);
                          setEditDateStr(formatDateTimeLocalInput(Math.max(item.scheduledAt, Date.now() + 10 * 60000)));
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black border ${styles.borderMain} bg-transparent hover:border-sky-500 cursor-pointer transition`}
                      >
                        日時変更
                      </button>
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => onSendNow(item.id)}
                        className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-black border-0 cursor-pointer transition flex items-center gap-1 disabled:opacity-50"
                      >
                        <Icon name="Send" size={11} />
                        今すぐ送信
                      </button>
                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => onCancel(item.id)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 bg-transparent border-0 cursor-pointer transition"
                        title="予約をキャンセル"
                      >
                        <Icon name="Trash2" size={14} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default ScheduledPostsModal;
