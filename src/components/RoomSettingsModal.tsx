import React from 'react';
import Icon from './Icon';

export type MutedRoomsMap = Record<string, number>;

export interface MuteDurationOption {
  id: string;
  label: string;
  durationMs: number; // -1 means indefinite
}

export const MUTE_DURATION_OPTIONS: MuteDurationOption[] = [
  { id: '15m', label: '15分', durationMs: 15 * 60 * 1000 },
  { id: '1h', label: '1時間', durationMs: 60 * 60 * 1000 },
  { id: '3h', label: '3時間', durationMs: 3 * 60 * 60 * 1000 },
  { id: '8h', label: '8時間', durationMs: 8 * 60 * 60 * 1000 },
  { id: '24h', label: '24時間', durationMs: 24 * 60 * 60 * 1000 },
  { id: 'forever', label: '解除するまで', durationMs: -1 },
];

export function isRoomMutedForUser(
  mutedRooms: Record<string, any> | undefined | null,
  roomId: string | undefined | null,
  now: number = Date.now()
): boolean {
  if (!mutedRooms || typeof mutedRooms !== 'object' || !roomId) return false;
  const until = mutedRooms[roomId];
  if (until === -1) return true;
  if (typeof until === 'number' && Number.isFinite(until) && until > now) return true;
  return false;
}

export function pruneExpiredMutedRooms(
  mutedRooms: Record<string, any> | undefined | null,
  now: number = Date.now()
): MutedRoomsMap {
  const result: MutedRoomsMap = {};
  if (!mutedRooms || typeof mutedRooms !== 'object') return result;
  const entries = Object.entries(mutedRooms);
  for (const [rId, until] of entries) {
    if (!rId || rId.length > 128) continue;
    if (until === -1) {
      result[rId] = -1;
    } else if (typeof until === 'number' && Number.isFinite(until) && until > now) {
      result[rId] = until;
    }
    if (Object.keys(result).length >= 200) break;
  }
  return result;
}

export function formatMuteRemainingLabel(
  muteUntil: number | undefined | null,
  now: number = Date.now()
): string {
  if (muteUntil === -1) return '解除するまで';
  if (typeof muteUntil !== 'number' || !Number.isFinite(muteUntil) || muteUntil <= now) {
    return '';
  }
  const diffMs = muteUntil - now;
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));
  if (totalMinutes < 60) {
    return `あと${totalMinutes}分`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) {
    return mins > 0 ? `あと${hours}時間${mins}分` : `あと${hours}時間`;
  }
  const d = new Date(muteUntil);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi} まで`;
}

interface RoomSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  roomName: string;
  isDark: boolean;
  muteUntil: number | undefined;
  nowTick: number;
  isSaving: boolean;
  onSetMuteDuration: (durationMs: number) => void;
  onUnmute: () => void;
  isPrivateRoom: boolean;
  onInviteFriend?: () => void;
  onLeavePrivateRoom?: () => void;
  e2eeActive?: boolean;
  e2eeStatusText?: string;
  e2eeSafetyNumber?: string;
  privateRoomE2eeKey?: string;
  onSavePrivateRoomE2eeKey?: (key: string | null) => void;
  onGenerateRandomE2eeKey?: () => string;
  onCopyText?: (text: string, label: string) => void;
}

export const RoomSettingsModal: React.FC<RoomSettingsModalProps> = ({
  isOpen,
  onClose,
  roomId,
  roomName,
  isDark,
  muteUntil,
  nowTick,
  isSaving,
  onSetMuteDuration,
  onUnmute,
  isPrivateRoom,
  onInviteFriend,
  onLeavePrivateRoom,
  e2eeActive = false,
  e2eeStatusText = '',
  e2eeSafetyNumber = '',
  privateRoomE2eeKey = '',
  onSavePrivateRoomE2eeKey,
  onGenerateRandomE2eeKey,
  onCopyText,
}) => {
  const [roomKeyDraft, setRoomKeyDraft] = React.useState(privateRoomE2eeKey);

  React.useEffect(() => {
    if (isOpen) {
      setRoomKeyDraft(privateRoomE2eeKey || '');
    }
  }, [isOpen, privateRoomE2eeKey, roomId]);

  if (!isOpen) return null;

  const isDmRoom = roomId.startsWith('dm_');
  const isMuted = isRoomMutedForUser({ [roomId]: muteUntil }, roomId, nowTick);
  const remainingLabel = isMuted ? formatMuteRemainingLabel(muteUntil, nowTick) : '';
  const roomTypeLabel = isDmRoom
    ? 'DM'
    : isPrivateRoom
    ? 'プライベートルーム'
    : 'トークルーム';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md max-h-[88dvh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700/80 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-100 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                isMuted
                  ? 'bg-rose-500/15 text-rose-500'
                  : 'bg-purple-500/15 text-purple-500'
              }`}
            >
              <Icon name={isMuted ? 'BellOff' : 'Settings'} size={18} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black truncate">ルーム設定</div>
              <div className="text-[11px] font-bold text-slate-400 truncate">
                {roomTypeLabel}・{roomName}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white bg-transparent border-0 cursor-pointer transition"
            aria-label="閉じる"
          >
            <Icon name="X" size={18} />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* E2EE（エンドツーエンド暗号化）設定 */}
          {(isDmRoom || isPrivateRoom) && (
            <div
              className={`rounded-2xl border p-3.5 space-y-3 ${
                e2eeActive
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : isDark
                  ? 'bg-slate-800/50 border-slate-700/80'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon
                    name={e2eeActive ? 'ShieldCheck' : 'Shield'}
                    size={16}
                    className={e2eeActive ? 'text-emerald-500' : 'text-slate-400'}
                  />
                  <span className="text-xs font-black">エンドツーエンド暗号化 (E2EE)</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${
                    e2eeActive
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                      : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {e2eeActive ? '保護中' : '待機中'}
                </span>
              </div>

              {e2eeStatusText && (
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-300 leading-relaxed">
                  {e2eeStatusText}
                </div>
              )}

              {isDmRoom && e2eeActive && e2eeSafetyNumber && (
                <div
                  className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 ${
                    isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-white border-emerald-200'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-black text-slate-400">安全番号（鍵指紋）</div>
                    <div className="text-sm font-mono font-black tracking-widest text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {e2eeSafetyNumber}
                    </div>
                  </div>
                  {onCopyText && (
                    <button
                      type="button"
                      onClick={() => onCopyText(e2eeSafetyNumber, '安全番号')}
                      className="p-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 border-0 cursor-pointer transition shrink-0"
                      title="安全番号をコピー"
                    >
                      <Icon name="Copy" size={14} />
                    </button>
                  )}
                </div>
              )}

              {isPrivateRoom && onSavePrivateRoomE2eeKey && (
                <div className="space-y-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={roomKeyDraft}
                      onChange={(e) => setRoomKeyDraft(e.target.value)}
                      placeholder="ルーム暗号化鍵（合言葉）を入力..."
                      className={`flex-1 min-w-0 px-3 py-2 rounded-xl text-xs font-mono border outline-none focus:ring-1 focus:ring-emerald-500 ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white'
                          : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                    {onGenerateRandomE2eeKey && (
                      <button
                        type="button"
                        onClick={() => setRoomKeyDraft(onGenerateRandomE2eeKey())}
                        className="px-2.5 py-2 rounded-xl bg-slate-500/15 hover:bg-slate-500/25 text-[11px] font-black border-0 cursor-pointer shrink-0 transition"
                        title="安全な鍵を自動生成"
                      >
                        生成
                      </button>
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSavePrivateRoomE2eeKey(roomKeyDraft.trim() || null)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black border-0 cursor-pointer transition"
                    >
                      {roomKeyDraft.trim() ? 'この鍵でE2EEを有効化' : 'E2EEを解除'}
                    </button>
                    {privateRoomE2eeKey && onCopyText && (
                      <button
                        type="button"
                        onClick={() => onCopyText(privateRoomE2eeKey, 'ルーム暗号化鍵')}
                        className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-xs font-black border-0 cursor-pointer transition flex items-center gap-1 shrink-0"
                      >
                        <Icon name="Copy" size={13} />
                        コピー
                      </button>
                    )}
                    {privateRoomE2eeKey && (
                      <button
                        type="button"
                        onClick={() => {
                          setRoomKeyDraft('');
                          onSavePrivateRoomE2eeKey(null);
                        }}
                        className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-black border-0 cursor-pointer transition shrink-0"
                      >
                        解除
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 通知ミュート設定 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon
                  name={isMuted ? 'BellOff' : 'Bell'}
                  size={16}
                  className={isMuted ? 'text-rose-500' : 'text-purple-500'}
                />
                <span className="text-xs font-black">通知ミュート</span>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black ${
                  isMuted
                    ? 'bg-rose-500/15 text-rose-500'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {isMuted ? `ミュート中（${remainingLabel}）` : '通知オン'}
              </span>
            </div>

            {isMuted && (
              <button
                type="button"
                disabled={isSaving}
                onClick={onUnmute}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-2 border-0 cursor-pointer transition shadow-sm"
              >
                <Icon name="Bell" size={15} />
                ミュートを解除する
              </button>
            )}

            <div className="grid grid-cols-3 gap-2">
              {MUTE_DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isSaving}
                  onClick={() => onSetMuteDuration(opt.durationMs)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-black border cursor-pointer transition flex items-center justify-center gap-1 disabled:opacity-50 ${
                    opt.durationMs === -1 && muteUntil === -1
                      ? 'bg-rose-500 text-white border-rose-500 shadow-sm'
                      : isDark
                      ? 'bg-slate-800/80 hover:bg-slate-800 border-slate-700 text-slate-200'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  <Icon name={opt.durationMs === -1 ? 'BellOff' : 'Clock'} size={13} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {isPrivateRoom && (onInviteFriend || onLeavePrivateRoom) && (
            <div
              className={`pt-4 border-t space-y-2 ${
                isDark ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <div className="text-[11px] font-black text-slate-400">プライベートルーム操作</div>
              <div className="flex flex-wrap gap-2">
                {onInviteFriend && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onInviteFriend();
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-purple-600/15 hover:bg-purple-600/25 text-purple-600 dark:text-purple-300 text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="UserPlus" size={14} />
                    友達を招待
                  </button>
                )}
                {onLeavePrivateRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLeavePrivateRoom();
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-black border-0 cursor-pointer transition flex items-center justify-center gap-1.5"
                  >
                    <Icon name="LogOut" size={14} />
                    退出・非表示
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RoomSettingsModal;
