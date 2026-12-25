import React, { useMemo, useState } from 'react';
import Icon from '../../common/Icon';

export interface PollItem {
  id: string;
  question: string;
  options: string[];
  votes: Record<string, number>;
  creator: string;
  creatorUid: string;
  isAnonymous: boolean;
  isClosed: boolean;
  isRestricted: boolean;
  roomId: string;
  participantUids: string[];
  createdAt: number;
  endsAt?: number;
}

export interface CoinGiftItem {
  id: string;
  fromUser: string;
  fromUid: string;
  toUser: string;
  recipientUids?: string[];
  amount: number;
  message: string;
  roomId: string;
  status: 'pending' | 'claimed' | 'cancelled';
  createdAt: number;
  claimedAt?: number;
  claimedByUid?: string;
}

export interface CreatePollInput {
  question: string;
  options: string[];
  durationMs: number;
  isAnonymous: boolean;
  targetRoomId: string;
}

export interface SendGiftInput {
  toUser: string;
  amount: number;
  message: string;
  targetRoomId: string;
}

export interface ModalStyles {
  bgMain: string;
  bgCard: string;
  bgCardInner: string;
  bgInput: string;
  textMuted: string;
  borderMain: string;
}

const formatRemainingLabel = (endsAt?: number, isClosed?: boolean, currentTimestamp = Date.now()): string => {
  if (isClosed) return '受付終了';
  if (!endsAt || endsAt <= 0) return '期限なし';
  const diff = endsAt - currentTimestamp;
  if (diff <= 0) return '締切済み';
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `残り${secs}秒`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) {
    const remainSecs = secs % 60;
    return `残り${mins}分${remainSecs > 0 ? ` ${remainSecs}秒` : ''}`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `残り${hours}時間`;
  const days = Math.floor(hours / 24);
  return `残り${days}日`;
};

const formatDateShort = (ts?: number): string => {
  if (!ts) return '';
  return new Date(ts).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export interface PollEmbedCardProps {
  poll: PollItem;
  currentUid: string | null | undefined;
  currentUserId: string | null | undefined;
  isAdmin?: boolean;
  onVote: (poll: PollItem, optionIndex: number) => Promise<void> | void;
  onClosePoll?: (poll: PollItem) => Promise<void> | void;
  onOpenUserProfile?: (userId: string) => void;
  isBusy?: boolean;
  styles: ModalStyles;
  primaryStyle?: React.CSSProperties;
}

export const PollEmbedCard: React.FC<PollEmbedCardProps> = ({
  poll,
  currentUid,
  currentUserId,
  isAdmin = false,
  onVote,
  onClosePoll,
  onOpenUserProfile,
  isBusy = false,
  styles,
  primaryStyle,
}) => {
  const [now, setNow] = React.useState<number>(Date.now());

  React.useEffect(() => {
    if (!poll.endsAt || poll.endsAt <= 0 || poll.isClosed) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [poll.endsAt, poll.isClosed]);

  const votesMap = poll.votes && typeof poll.votes === 'object' ? poll.votes : {};
  const myVoteIndex = currentUid && typeof votesMap[currentUid] === 'number' ? votesMap[currentUid] : null;
  const isExpired = Boolean(poll.endsAt && poll.endsAt > 0 && now > poll.endsAt);
  const isEnded = Boolean(poll.isClosed || isExpired);
  const canClose = Boolean(
    !poll.isClosed &&
      onClosePoll &&
      ((currentUid && poll.creatorUid === currentUid) ||
        (currentUserId && poll.creator === currentUserId) ||
        isAdmin)
  );

  const optionCounts = useMemo(() => {
    const counts = new Array(poll.options.length).fill(0);
    Object.values(votesMap).forEach((idx) => {
      if (typeof idx === 'number' && idx >= 0 && idx < counts.length) {
        counts[idx] += 1;
      }
    });
    return counts;
  }, [poll.options.length, votesMap]);

  const totalVotes = optionCounts.reduce((sum, n) => sum + n, 0);
  const showResults = myVoteIndex !== null || isEnded;
  const maxCount = Math.max(0, ...optionCounts);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`${styles.bgCard} border ${styles.borderMain} rounded-2xl p-3.5 text-slate-800 dark:text-slate-100 space-y-3 transition-colors`}
    >
      <div className="min-w-0 space-y-1">
        <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold ${styles.textMuted}`}>
          <span className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-400 font-bold">
            <Icon name="BarChart3" size={13} />
            投票
          </span>
          <span>·</span>
          {poll.isAnonymous ? (
            <span>作成者名非表示</span>
          ) : (
            <button
              type="button"
              onClick={() => onOpenUserProfile?.(poll.creator)}
              className="hover:underline text-left font-bold text-slate-600 dark:text-slate-300 bg-transparent border-0 p-0 cursor-pointer"
            >
              @{poll.creator}
            </button>
          )}
          <span>·</span>
          <span className={isEnded ? 'text-rose-500 font-bold' : 'text-emerald-600 dark:text-emerald-400 font-bold'}>
            {formatRemainingLabel(poll.endsAt, poll.isClosed, now)}
          </span>
        </div>
        <h4 className="font-extrabold text-sm leading-snug break-words">{poll.question}</h4>
      </div>

      <div className="space-y-2">
        {poll.options.map((label, idx) => {
          const count = optionCounts[idx] || 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const isSelected = myVoteIndex === idx;
          const isLeading = showResults && totalVotes > 0 && count === maxCount && count > 0;

          return (
            <button
              key={idx}
              type="button"
              disabled={isEnded || isBusy}
              onClick={() => onVote(poll, idx)}
              className={`relative w-full min-h-[44px] rounded-xl border text-left overflow-hidden transition-all cursor-pointer disabled:cursor-default ${
                isSelected
                  ? 'border-purple-500 ring-1 ring-purple-500/40'
                  : `${styles.borderMain} hover:border-purple-400/70`
              } ${styles.bgCardInner}`}
            >
              {showResults && (
                <div
                  className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                    isSelected
                      ? 'bg-purple-600/20 dark:bg-purple-500/25'
                      : isLeading
                        ? 'bg-emerald-500/15 dark:bg-emerald-400/15'
                        : 'bg-slate-400/15 dark:bg-slate-600/20'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              )}
              <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-bold">
                <span className="flex items-center gap-2 min-w-0 flex-1 break-words">
                  {isSelected && (
                    <span
                      className="w-5 h-5 rounded-full bg-purple-600 text-white flex items-center justify-center shrink-0"
                      style={primaryStyle}
                    >
                      <Icon name="Check" size={12} />
                    </span>
                  )}
                  <span className="break-words">{label}</span>
                </span>
                {showResults && (
                  <span className="shrink-0 tabular-nums text-xs font-extrabold flex items-center gap-1.5">
                    <span className={styles.textMuted}>{count}票</span>
                    <span className={isSelected ? 'text-purple-600 dark:text-purple-300' : ''}>{pct}%</span>
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] font-semibold ${styles.textMuted}`}>
        <div className="flex items-center gap-1.5 tabular-nums">
          <span>総投票 {totalVotes}票</span>
          <span>·</span>
          <span>{formatDateShort(poll.createdAt)}</span>
        </div>

        {canClose && (
          <button
            type="button"
            onClick={() => onClosePoll?.(poll)}
            disabled={isBusy}
            className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 font-bold whitespace-nowrap cursor-pointer border-0 transition"
          >
            締切る
          </button>
        )}
      </div>
    </div>
  );
};

export interface GiftEmbedCardProps {
  gift: CoinGiftItem;
  currentUserId: string | null | undefined;
  onClaim: (gift: CoinGiftItem) => Promise<void> | void;
  onCancel: (gift: CoinGiftItem) => Promise<void> | void;
  onOpenUserProfile?: (userId: string) => void;
  isBusy?: boolean;
  styles: ModalStyles;
}

export const GiftEmbedCard: React.FC<GiftEmbedCardProps> = ({
  gift,
  currentUserId,
  onClaim,
  onCancel,
  onOpenUserProfile,
  isBusy = false,
  styles,
}) => {
  const isSender = Boolean(currentUserId && gift.fromUser === currentUserId);
  const isRecipient = Boolean(currentUserId && gift.toUser === currentUserId);

  const statusMeta =
    gift.status === 'claimed'
      ? { label: '受取済み', color: 'text-emerald-600 dark:text-emerald-400' }
      : gift.status === 'cancelled'
        ? { label: '返金・キャンセル', color: 'text-slate-400' }
        : { label: '受取待ち', color: 'text-amber-600 dark:text-amber-400' };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`${styles.bgCard} border ${
        gift.status === 'pending' && isRecipient
          ? 'border-amber-500/60 ring-1 ring-amber-400/20'
          : styles.borderMain
      } rounded-2xl p-3.5 text-slate-800 dark:text-slate-100 space-y-2.5`}
    >
      <div className="min-w-0 space-y-1">
        <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold ${styles.textMuted}`}>
          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
            <Icon name="Gift" size={13} />
            コインギフト
          </span>
          <span>·</span>
          <span className={`font-extrabold ${statusMeta.color}`}>{statusMeta.label}</span>
          <span>·</span>
          <span>{formatDateShort(gift.createdAt)}</span>
        </div>

        <div className="text-lg font-black text-amber-500 tabular-nums">
          🪙 {Number(gift.amount || 0).toLocaleString()} コイン
        </div>

        <div className="text-xs font-bold flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenUserProfile?.(gift.fromUser)}
            className="hover:underline bg-transparent border-0 p-0 cursor-pointer font-bold text-slate-700 dark:text-slate-200"
          >
            @{gift.fromUser}
          </button>
          <span className={styles.textMuted}>→</span>
          <button
            type="button"
            onClick={() => onOpenUserProfile?.(gift.toUser)}
            className="hover:underline bg-transparent border-0 p-0 cursor-pointer font-bold text-slate-700 dark:text-slate-200"
          >
            @{gift.toUser}
          </button>
        </div>
      </div>

      {gift.message && (
        <p className={`text-xs sm:text-sm leading-relaxed break-words ${styles.bgCardInner} border ${styles.borderMain} rounded-xl px-3 py-2`}>
          {gift.message}
        </p>
      )}

      {gift.status === 'pending' && (isRecipient || isSender) && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {isRecipient && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onClaim(gift)}
              className="flex-1 min-h-[44px] px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow-sm transition cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {isBusy ? '処理中...' : `🪙 ${gift.amount.toLocaleString()} コインを受け取る`}
            </button>
          )}
          {isSender && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onCancel(gift)}
              className="min-h-[44px] px-4 py-2.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 font-bold text-xs rounded-xl transition cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {isBusy ? '処理中...' : '取り消して返金'}
            </button>
          )}
        </div>
      )}

      {gift.status === 'claimed' && gift.claimedAt && (
        <div className={`text-[11px] font-semibold ${styles.textMuted}`}>
          受取日時: {formatDateShort(gift.claimedAt)}
        </div>
      )}
    </div>
  );
};

export interface PollModalProps {
  isOpen: boolean;
  roomId: string;
  roomLabel: string;
  onClose: () => void;
  onSubmit: (input: CreatePollInput) => Promise<boolean>;
  isBusy: boolean;
  styles: ModalStyles;
  primaryStyle?: React.CSSProperties;
}

export const PollComposerModal: React.FC<PollModalProps> = ({
  isOpen,
  roomId,
  roomLabel,
  onClose,
  onSubmit,
  isBusy,
  styles,
  primaryStyle,
}) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [durationMs, setDurationMs] = useState<number>(24 * 60 * 60 * 1000);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const durations = [
    { label: '15分', ms: 15 * 60 * 1000 },
    { label: '1時間', ms: 60 * 60 * 1000 },
    { label: '24時間', ms: 24 * 60 * 60 * 1000 },
    { label: '期限なし', ms: 0 },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmedQ = question.trim();
    const cleanedOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!trimmedQ) {
      setErrorMsg('質問文を入力してください。');
      return;
    }
    if (trimmedQ.length > 120) {
      setErrorMsg('質問文は120文字以内で入力してください。');
      return;
    }
    if (cleanedOpts.length < 2) {
      setErrorMsg('有効な選択肢を2つ以上入力してください。');
      return;
    }
    if (cleanedOpts.some((o) => o.length > 60)) {
      setErrorMsg('各選択肢は60文字以内で入力してください。');
      return;
    }

    const ok = await onSubmit({
      question: trimmedQ,
      options: cleanedOpts,
      durationMs,
      isAnonymous,
      targetRoomId: roomId,
    });
    if (ok) {
      setQuestion('');
      setOptions(['', '']);
      setErrorMsg('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 z-[150] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`${styles.bgCard} w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-6 shadow-2xl border ${styles.borderMain} space-y-4 animate-fadeIn`}
      >
        <div className={`flex items-center justify-between border-b pb-3 ${styles.borderMain}`}>
          <div className="min-w-0">
            <h3 className="font-black text-base flex items-center gap-2">
              <Icon name="BarChart3" size={18} className="text-purple-500" />
              投票を作成
            </h3>
            <p className={`text-[11px] font-semibold ${styles.textMuted} truncate mt-0.5`}>
              送信先: {roomLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full ${styles.bgInput} ${styles.textMuted} hover:text-rose-500 cursor-pointer border-0`}
            aria-label="閉じる"
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <label>質問・テーマ</label>
              <span className={`tabular-nums ${question.length > 120 ? 'text-rose-500' : styles.textMuted}`}>
                {question.length}/120
              </span>
            </div>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={120}
              placeholder="例: 今週末の予定どれにする？"
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-sm font-bold outline-none focus:border-purple-500 ${styles.bgInput}`}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <label>選択肢 (2〜6個)</label>
              {options.length < 6 && (
                <button
                  type="button"
                  onClick={() => setOptions((prev) => [...prev, ''])}
                  className="text-purple-600 dark:text-purple-400 hover:underline font-extrabold bg-transparent border-0 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                >
                  <Icon name="Plus" size={14} /> 選択肢を追加
                </button>
              )}
            </div>
            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((o, i) => (i === idx ? e.target.value : o)))
                    }
                    maxLength={60}
                    placeholder={`選択肢 ${idx + 1}`}
                    className={`flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-semibold outline-none focus:border-purple-500 ${styles.bgInput}`}
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                      className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300/40 dark:border-slate-700/60 text-slate-400 hover:text-rose-500 flex items-center justify-center bg-transparent cursor-pointer shrink-0"
                      aria-label="選択肢を削除"
                    >
                      <Icon name="X" size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold">投票期限</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {durations.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setDurationMs(d.ms)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer whitespace-nowrap ${
                    durationMs === d.ms
                      ? 'bg-purple-600 text-white border-purple-600'
                      : `${styles.bgCardInner} ${styles.borderMain} hover:border-purple-500/50`
                  }`}
                  style={durationMs === d.ms ? primaryStyle : undefined}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer text-xs font-bold select-none py-1">
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="w-4 h-4 accent-purple-600 rounded"
            />
            <span>作成者名を非表示にする（投票UIDは重複防止のため記録）</span>
          </label>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full min-h-[46px] py-3 px-4 bg-purple-600 hover:bg-purple-700 text-white font-black text-sm rounded-xl shadow-md transition cursor-pointer whitespace-nowrap disabled:opacity-50"
            style={primaryStyle}
          >
            {isBusy ? '作成中...' : 'このトークに投票を送る'}
          </button>
        </form>
      </div>
    </div>
  );
};

export interface CoinGiftModalProps {
  isOpen: boolean;
  roomId: string;
  roomLabel: string;
  currentUserId: string;
  currentCoins: number;
  defaultRecipientId: string;
  roomMemberIds: string[];
  friendIds: string[];
  allUsersDict: Record<string, any>;
  roomGifts: CoinGiftItem[];
  onClose: () => void;
  onSendGift: (input: SendGiftInput) => Promise<boolean>;
  onClaimGift: (gift: CoinGiftItem) => Promise<void>;
  onCancelGift: (gift: CoinGiftItem) => Promise<void>;
  onOpenUserProfile: (userId: string) => void;
  isBusy: boolean;
  styles: ModalStyles;
}

export const CoinGiftModal: React.FC<CoinGiftModalProps> = ({
  isOpen,
  roomId,
  roomLabel,
  currentUserId,
  currentCoins,
  defaultRecipientId,
  roomMemberIds,
  friendIds,
  allUsersDict,
  roomGifts,
  onClose,
  onSendGift,
  onClaimGift,
  onCancelGift,
  onOpenUserProfile,
  isBusy,
  styles,
}) => {
  const [tab, setTab] = useState<'send' | 'history'>('send');
  const [selectedRecipient, setSelectedRecipient] = useState('');
  const [amountInput, setAmountInput] = useState('50');
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const pendingIncomingInRoom = useMemo(
    () => roomGifts.filter((g) => g.toUser === currentUserId && g.status === 'pending'),
    [roomGifts, currentUserId]
  );

  const candidateMembers = useMemo(() => {
    const base = roomMemberIds.length > 0 ? roomMemberIds : friendIds;
    return Array.from(new Set(base)).filter((id) => id && id !== currentUserId && allUsersDict?.[id]);
  }, [roomMemberIds, friendIds, currentUserId, allUsersDict]);

  if (!isOpen) return null;

  const isDm = roomId.startsWith('dm_') && Boolean(defaultRecipientId);
  const effectiveToUser = isDm ? defaultRecipientId : selectedRecipient || candidateMembers[0] || '';
  const parsedAmount = Math.floor(Number(amountInput) || 0);
  const presets = [10, 50, 100, 300];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!effectiveToUser) {
      setErrorMsg('送る相手を選択してください。');
      return;
    }
    if (effectiveToUser === currentUserId) {
      setErrorMsg('自分自身にはコインギフトを送れません。');
      return;
    }
    if (!Number.isInteger(parsedAmount) || parsedAmount < 1 || parsedAmount > 5000) {
      setErrorMsg('送金額は 1〜5,000 コインの整数で指定してください。');
      return;
    }
    if (parsedAmount > currentCoins) {
      setErrorMsg(`所持コイン（${currentCoins.toLocaleString()}枚）が不足しています。`);
      return;
    }
    if (message.trim().length > 200) {
      setErrorMsg('メッセージは200文字以内で入力してください。');
      return;
    }

    const ok = await onSendGift({
      toUser: effectiveToUser,
      amount: parsedAmount,
      message: message.trim(),
      targetRoomId: roomId,
    });
    if (ok) {
      setMessage('');
      setAmountInput('50');
      setErrorMsg('');
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 z-[150] flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`${styles.bgCard} w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-6 shadow-2xl border ${styles.borderMain} space-y-4 animate-fadeIn`}
      >
        <div className={`flex items-center justify-between border-b pb-3 ${styles.borderMain}`}>
          <div className="min-w-0">
            <h3 className="font-black text-base flex items-center gap-2">
              <Icon name="Gift" size={18} className="text-amber-500" />
              コインギフト
            </h3>
            <p className={`text-[11px] font-semibold ${styles.textMuted} truncate mt-0.5`}>
              {roomLabel} · 所持 <span className="text-amber-500 font-black tabular-nums">🪙 {currentCoins.toLocaleString()}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full ${styles.bgInput} ${styles.textMuted} hover:text-rose-500 cursor-pointer border-0`}
            aria-label="閉じる"
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        <div className={`grid grid-cols-2 p-1 rounded-xl border ${styles.borderMain} ${styles.bgCardInner}`}>
          <button
            type="button"
            onClick={() => setTab('send')}
            className={`min-h-[40px] rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap ${
              tab === 'send' ? 'bg-amber-500 text-slate-950 shadow-sm' : styles.textMuted
            }`}
          >
            ギフトを送る
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`min-h-[40px] rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              tab === 'history' ? 'bg-amber-500 text-slate-950 shadow-sm' : styles.textMuted
            }`}
          >
            <span>受取・履歴</span>
            {pendingIncomingInRoom.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-black tabular-nums">
                {pendingIncomingInRoom.length}
              </span>
            )}
          </button>
        </div>

        {tab === 'send' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold">
                {errorMsg}
              </div>
            )}

            {isDm ? (
              <div className={`px-3.5 py-2.5 rounded-xl border ${styles.borderMain} ${styles.bgCardInner} flex items-center justify-between`}>
                <span className={`text-xs font-bold ${styles.textMuted}`}>送る相手</span>
                <span className="text-sm font-black">@{defaultRecipientId}</span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold">送る相手（メンバーから選択）</label>
                {candidateMembers.length === 0 ? (
                  <p className={`text-xs font-semibold ${styles.textMuted}`}>
                    選択できる相手がいません。
                  </p>
                ) : (
                  <select
                    value={effectiveToUser}
                    onChange={(e) => setSelectedRecipient(e.target.value)}
                    className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold outline-none ${styles.bgInput}`}
                  >
                    {candidateMembers.map((uid) => {
                      const name = allUsersDict?.[uid]?.name;
                      return (
                        <option key={uid} value={uid}>
                          @{uid}
                          {name ? ` (${name})` : ''}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-bold">コイン枚数 (1〜5,000)</label>
              <div className="grid grid-cols-4 gap-2">
                {presets.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setAmountInput(String(amt))}
                    className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-extrabold border tabular-nums transition cursor-pointer whitespace-nowrap ${
                      parsedAmount === amt
                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                        : `${styles.bgCardInner} ${styles.borderMain}`
                    }`}
                  >
                    🪙 {amt}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={5000}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-black tabular-nums outline-none focus:border-amber-500 ${styles.bgInput}`}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <label>メッセージ (任意)</label>
                <span className={`tabular-nums ${message.length > 200 ? 'text-rose-500' : styles.textMuted}`}>
                  {message.length}/200
                </span>
              </div>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={200}
                rows={2}
                placeholder="いつもありがとう！"
                className={`w-full p-3 rounded-xl border text-sm font-semibold resize-none outline-none focus:border-amber-500 ${styles.bgInput}`}
              />
            </div>

            <button
              type="submit"
              disabled={isBusy || !effectiveToUser || parsedAmount < 1 || parsedAmount > currentCoins}
              className="w-full min-h-[46px] py-3 px-4 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-sm rounded-xl shadow-md transition cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {isBusy ? '送信処理中...' : `🪙 ${parsedAmount.toLocaleString()} コインギフトを送る`}
            </button>
          </form>
        ) : (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-0.5">
            {roomGifts.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Icon name="Gift" size={26} className="mx-auto text-slate-400" />
                <p className={`text-xs font-bold ${styles.textMuted}`}>
                  このトークのコインギフト履歴はありません
                </p>
              </div>
            ) : (
              roomGifts.map((gift) => (
                <GiftEmbedCard
                  key={gift.id}
                  gift={gift}
                  currentUserId={currentUserId}
                  onClaim={onClaimGift}
                  onCancel={onCancelGift}
                  onOpenUserProfile={onOpenUserProfile}
                  isBusy={isBusy}
                  styles={styles}
                />
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
