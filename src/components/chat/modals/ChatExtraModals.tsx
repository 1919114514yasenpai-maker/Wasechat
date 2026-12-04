import React from 'react';
import Icon from '../../common/Icon';

export interface ChatActionSheetTarget {
  roomId: string;
  name: string;
  isHidden: boolean;
  isPrivate: boolean;
  isPrivateAdmin: boolean;
}

export const ChatActionSheetModal: React.FC<{
  target: ChatActionSheetTarget;
  theme: string;
  onClose: () => void;
  onHideRoom: (roomId: string, name: string) => void;
  onUnhideRoom: (roomId: string, name: string) => void;
  onRequestDeleteLocal: (target: { roomId: string; name: string }) => void;
  onLeavePrivateRoom: (roomId: string) => void;
  onRequestDeletePrivatePermanent: (target: { roomId: string; name: string }) => void;
}> = ({
  target,
  theme,
  onClose,
  onHideRoom,
  onUnhideRoom,
  onRequestDeleteLocal,
  onLeavePrivateRoom,
  onRequestDeletePrivatePermanent,
}) => (
  <div
    className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 animate-fadeIn"
    onClick={onClose}
  >
    <div
      className={`w-full max-w-sm rounded-3xl border shadow-2xl overflow-hidden ${
        theme === 'dark'
          ? 'bg-slate-900 border-slate-700 text-white'
          : 'bg-white border-slate-200 text-slate-900'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className={`px-5 py-3.5 border-b ${theme === 'dark' ? 'border-slate-800' : 'border-slate-100'}`}>
        <div className="text-xs font-black truncate">{target.name}</div>
        <div className="text-[10px] font-bold text-slate-400 mt-0.5">自分側の表示設定（相手側には影響しません）</div>
      </div>
      <div className="p-3 space-y-1.5">
        <button
          type="button"
          onClick={() => {
            onClose();
            if (target.isHidden) {
              onUnhideRoom(target.roomId, target.name);
            } else {
              onHideRoom(target.roomId, target.name);
            }
          }}
          className={`w-full py-3 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border-0 cursor-pointer transition text-left ${
            theme === 'dark'
              ? 'bg-slate-800/80 hover:bg-slate-800 text-white'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-800'
          }`}
        >
          <Icon name={target.isHidden ? 'Eye' : 'EyeOff'} size={16} className="text-purple-500 shrink-0" />
          <div>
            <div>{target.isHidden ? 'トークを再表示する' : 'トークを非表示にする'}</div>
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">
              {target.isHidden ? 'トーク一覧に戻します' : '履歴を残したまま一覧から隠します'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onRequestDeleteLocal({ roomId: target.roomId, name: target.name });
          }}
          className="w-full py-3 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border-0 cursor-pointer transition text-left bg-rose-500/10 hover:bg-rose-500/20 text-rose-500"
        >
          <Icon name="Trash2" size={16} className="shrink-0" />
          <div>
            <div>トークを削除する（自分のみ）</div>
            <div className="text-[10px] font-bold opacity-80 mt-0.5">自分の画面の履歴を消去して一覧から消します</div>
          </div>
        </button>

        {target.isPrivate && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onLeavePrivateRoom(target.roomId);
            }}
            className="w-full py-2.5 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border-0 cursor-pointer transition text-left bg-transparent hover:bg-rose-500/10 text-rose-500"
          >
            <Icon name="LogOut" size={15} className="shrink-0" />
            <span>プライベートルームから退出する</span>
          </button>
        )}

        {target.isPrivate && target.isPrivateAdmin && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onRequestDeletePrivatePermanent({ roomId: target.roomId, name: target.name });
            }}
            className="w-full py-3 px-4 rounded-2xl text-xs font-black flex items-center gap-3 border border-rose-500/30 cursor-pointer transition text-left bg-rose-600/15 hover:bg-rose-600/25 text-rose-600 dark:text-rose-400"
          >
            <Icon name="Trash2" size={16} className="shrink-0" />
            <div>
              <div>グループを完全削除（管理者）</div>
              <div className="text-[10px] font-bold opacity-80 mt-0.5">ルームと全履歴をFirestoreから完全消去</div>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className={`w-full py-2.5 rounded-2xl text-xs font-black border-0 cursor-pointer transition mt-1 ${
            theme === 'dark'
              ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
          }`}
        >
          キャンセル
        </button>
      </div>
    </div>
  </div>
);

export const ChatDeleteConfirmModal: React.FC<{
  target: { roomId: string; name: string };
  theme: string;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ target, theme, onClose, onConfirm }) => (
  <div
    className="fixed inset-0 z-[125] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
    onClick={onClose}
  >
    <div
      className={`w-full max-w-xs rounded-3xl border shadow-2xl p-5 space-y-4 ${
        theme === 'dark'
          ? 'bg-slate-900 border-slate-700 text-white'
          : 'bg-white border-slate-200 text-slate-900'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="space-y-1.5 text-center">
        <div className="w-11 h-11 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
          <Icon name="Trash2" size={20} />
        </div>
        <h4 className="text-sm font-black">トークを削除しますか？</h4>
        <p className="text-[11px] font-bold text-slate-400 leading-relaxed">
          「{target.name}」のトーク履歴を自分の画面から削除し、一覧から消します。相手側の画面からは消えません。
        </p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onClose}
          className={`flex-1 py-2.5 rounded-xl text-xs font-black border-0 cursor-pointer transition ${
            theme === 'dark'
              ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          キャンセル
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black border-0 cursor-pointer transition"
        >
          削除する
        </button>
      </div>
    </div>
  </div>
);

export const PrivateRoomDeleteConfirmModal: React.FC<{
  target: { roomId: string; name: string };
  theme: string;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}> = ({ target, theme, isDeleting, onClose, onConfirm }) => (
  <div
    className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
    onClick={() => !isDeleting && onClose()}
  >
    <div
      className={`w-full max-w-xs rounded-3xl border shadow-2xl p-5 space-y-4 ${
        theme === 'dark'
          ? 'bg-slate-900 border-rose-500/40 text-white'
          : 'bg-white border-rose-200 text-slate-900'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="space-y-1.5 text-center">
        <div className="w-11 h-11 rounded-2xl bg-rose-600/15 text-rose-500 flex items-center justify-center mx-auto">
          <Icon name="Trash2" size={20} />
        </div>
        <h4 className="text-sm font-black">グループを完全削除しますか？</h4>
        <p className="text-[11px] font-bold text-slate-400 leading-relaxed">
          「{target.name}」と全メッセージをFirestoreから完全削除します。全メンバーから見られなくなり、元に戻せません。
        </p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={isDeleting}
          onClick={onClose}
          className={`flex-1 py-2.5 rounded-xl text-xs font-black border-0 cursor-pointer transition ${
            theme === 'dark'
              ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
          }`}
        >
          キャンセル
        </button>
        <button
          type="button"
          disabled={isDeleting}
          onClick={onConfirm}
          className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-black border-0 cursor-pointer transition"
        >
          {isDeleting ? '削除中...' : '完全削除する'}
        </button>
      </div>
    </div>
  </div>
);

export const ManageRolesModal: React.FC<{
  targetUserId: string;
  tempRoles: any[];
  setTempRoles: (roles: any[]) => void;
  styles: any;
  customCardStyle: React.CSSProperties;
  onClose: () => void;
  onSave: () => Promise<void>;
}> = ({
  targetUserId,
  tempRoles,
  setTempRoles,
  styles,
  customCardStyle,
  onClose,
  onSave,
}) => (
  <div className="fixed inset-0 bg-black/85 flex flex-col items-center justify-center z-[300] p-4 animate-fadeIn">
    <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl flex flex-col max-h-[90dvh] border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
      <div className={`flex justify-between items-center border-b pb-3 mb-4 shrink-0 ${styles.borderMain}`}>
        <h3 className="font-extrabold text-base flex items-center gap-2"><Icon name="Users" /> ロール管理: @{targetUserId}</h3>
        <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
      </div>
      <div className="flex-1 overflow-y-auto space-y-3 pr-2 min-h-0">
        {tempRoles.map((r, i) => (
          <div key={i} className="flex gap-2 items-center">
            <input
              value={r.name}
              onChange={(e) => {
                const nt = tempRoles.map((item, idx) => (idx === i ? { ...item, name: e.target.value } : item));
                setTempRoles(nt);
              }}
              className={`flex-1 p-2 min-w-0 ${styles.bgInput} border ${styles.borderMain} rounded-lg text-xs font-bold focus:outline-none focus:border-purple-500`}
              placeholder="ロール名"
            />
            <input
              type="color"
              value={r.color || '#7c3aed'}
              onChange={(e) => {
                const nt = tempRoles.map((item, idx) => (idx === i ? { ...item, color: e.target.value } : item));
                setTempRoles(nt);
              }}
              className="w-10 h-8 p-0 border-0 cursor-pointer rounded shrink-0 bg-transparent"
            />
            <button onClick={() => setTempRoles(tempRoles.filter((_, idx) => idx !== i))} className="p-2 text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="Trash2" size={16} /></button>
          </div>
        ))}
        {tempRoles.length === 0 && <p className="text-xs text-slate-400 text-center py-4">ロールがありません。</p>}
      </div>
      <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <button onClick={() => setTempRoles([...tempRoles, { name: '', color: '#7c3aed' }])} className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-black transition flex items-center justify-center gap-1 border-0">
          <Icon name="Plus" size={14} /> ロールを追加
        </button>
        <button
          onClick={onSave}
          className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-sm font-black transition cursor-pointer border-0"
        >
          保存する
        </button>
      </div>
    </div>
  </div>
);

export const AvatarResetModal: React.FC<{
  targetUserId: string;
  reasonInput: string;
  setReasonInput: (v: string) => void;
  isPending: boolean;
  styles: any;
  customCardStyle: React.CSSProperties;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
  onClose: () => void;
  onConfirm: () => void;
}> = ({
  targetUserId,
  reasonInput,
  setReasonInput,
  isPending,
  styles,
  customCardStyle,
  renderAvatarBox,
  onClose,
  onConfirm,
}) => (
  <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[520] p-4 animate-fadeIn">
    <div className={`w-full max-w-md p-6 rounded-3xl border shadow-2xl space-y-4 ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
      <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
        <h3 className="font-black text-sm flex items-center gap-2 text-amber-500">
          <Icon name="RefreshCw" size={16} /> プロフィール画像を初期版に戻す
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"
        >
          <Icon name="X" size={18} />
        </button>
      </div>

      <div className={`flex items-center gap-3 p-3 rounded-2xl border ${styles.borderMain} ${styles.bgCardInner}`}>
        {renderAvatarBox(targetUserId, false, 'w-12 h-12 text-base font-black')}
        <div className="min-w-0">
          <div className="font-black text-sm truncate">@{targetUserId}</div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-[10px] font-black uppercase text-slate-400">理由を選択または入力（対象ユーザーに表示されます）</div>
        <div className="flex flex-wrap gap-1.5">
          {[
            '不適切な画像・ガイドライン違反のため',
            '著作権・プライバシー配慮のため',
            'なりすまし・誤認防止のため',
            '管理者確認による初期化',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setReasonInput(preset)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition ${
                reasonInput === preset
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-500'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
        <textarea
          value={reasonInput}
          onChange={(e) => setReasonInput(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="リセット理由を入力（例：不適切な画像のため／空欄でも実行可）"
          className={`w-full p-3 rounded-xl text-xs font-bold outline-none border focus:border-amber-500 resize-none ${styles.bgInput}`}
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-0 cursor-pointer"
        >
          キャンセル
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isPending}
          className="px-5 py-2 rounded-xl text-xs font-black bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white border-0 cursor-pointer shadow-md flex items-center gap-1.5"
        >
          <Icon name="RefreshCw" size={13} /> {isPending ? '処理中...' : '初期版に戻す'}
        </button>
      </div>
    </div>
  </div>
);

export const PrivateRoomsLegacyModal: React.FC<{
  joinedPrivateRooms: string[];
  allRoomsList: any[];
  styles: any;
  customCardStyle: React.CSSProperties;
  isPending: boolean;
  joinPrivateId: string;
  setJoinPrivateId: (v: string) => void;
  joinPrivatePass: string;
  setJoinPrivatePass: (v: string) => void;
  newPrivateName: string;
  setNewPrivateName: (v: string) => void;
  newPrivatePass: string;
  setNewPrivatePass: (v: string) => void;
  getUnreadCount: (roomId: string) => number;
  renderUnreadBadge: (count: number, className?: string) => React.ReactNode;
  onOpenTalksPrivateTab: () => void;
  onEnterRoom: (roomId: string, name: string) => void;
  onLeaveRoom: (roomId: string) => void;
  onJoinPrivateRoom: () => void;
  onCreatePrivateRoom: () => void;
  onClose: () => void;
}> = ({
  joinedPrivateRooms,
  allRoomsList,
  styles,
  customCardStyle,
  isPending,
  joinPrivateId,
  setJoinPrivateId,
  joinPrivatePass,
  setJoinPrivatePass,
  newPrivateName,
  setNewPrivateName,
  newPrivatePass,
  setNewPrivatePass,
  getUnreadCount,
  renderUnreadBadge,
  onOpenTalksPrivateTab,
  onEnterRoom,
  onLeaveRoom,
  onJoinPrivateRoom,
  onCreatePrivateRoom,
  onClose,
}) => (
  <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[150] p-4 animate-fadeIn">
    <div className={`p-6 rounded-3xl w-full max-w-lg shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
      <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
        <h3 className="font-black text-sm flex items-center gap-2 text-purple-600 dark:text-purple-400"><Icon name="Lock" size={18} /> プライベートルーム</h3>
        <div className="flex items-center gap-2">
          <button onClick={onOpenTalksPrivateTab} className="text-xs bg-purple-600/10 hover:bg-purple-600/20 text-purple-600 dark:text-purple-300 font-extrabold px-3 py-1 rounded-xl transition border border-purple-500/20 cursor-pointer">
            トーク画面（プライベート）で開く
          </button>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-1"><Icon name="X" size={18} /></button>
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-[10px] font-black text-slate-400 uppercase block select-none">加入済みの秘密部屋</span>
        {joinedPrivateRooms.length === 0 ? (
          <div className="text-center py-4 text-xs text-slate-400 italic">登録済みの部屋はありません。</div>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
            {joinedPrivateRooms.map((roomId) => {
              const roomData = allRoomsList.find((r) => r.id === roomId);
              const rName = roomData?.name || roomId;
              const unread = getUnreadCount(roomId);
              return (
                <div key={roomId} className="flex justify-between items-center p-2.5 rounded-xl bg-purple-500/5 border border-purple-500/10 hover:border-purple-500/30 transition">
                  <button onClick={() => onEnterRoom(roomId, rName)} className="font-bold text-xs truncate flex-1 text-left hover:text-purple-400 bg-transparent border-0 cursor-pointer flex items-center gap-2 mr-2">
                    <Icon name="Lock" size={14} className="shrink-0 text-purple-500" />
                    <span className="truncate">{rName}</span>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    {renderUnreadBadge(unread)}
                    <button onClick={() => onLeaveRoom(roomId)} className="text-slate-400 hover:text-rose-500 bg-transparent border-0 cursor-pointer p-1 transition" title="非表示・退出"><Icon name="LogOut" size={14} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 dark:border-slate-800 pt-3 flex flex-col md:flex-row gap-3">
        <div className="flex-1 space-y-1.5 select-none">
          <span className="text-[10px] font-black text-purple-400 uppercase block">🔑 IDで入室</span>
          <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-purple-500`} placeholder="部屋のIDまたは名前" value={joinPrivateId} onChange={(e) => setJoinPrivateId(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onJoinPrivateRoom(); }} />
          <input type="password" className={`w-full p-2 ${styles.bgInput} rounded-xl text-[11px] font-bold outline-none border focus:border-purple-500`} placeholder="合い言葉（設定時のみ）" value={joinPrivatePass} onChange={(e) => setJoinPrivatePass(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onJoinPrivateRoom(); }} />
          <button onClick={onJoinPrivateRoom} disabled={isPending} className="w-full py-2 bg-purple-600 hover:bg-purple-750 text-white rounded-xl text-xs font-black shadow-sm flex items-center justify-center gap-1 cursor-pointer border-0"><Icon name="LogIn" size={14} /> 入室</button>
        </div>

        <div className="flex-1 space-y-1.5 select-none">
          <span className="text-[10px] font-black text-teal-400 uppercase block">＋ 新規部屋作成</span>
          <input className={`w-full p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-teal-500`} placeholder="新規部屋の名前" value={newPrivateName} onChange={(e) => setNewPrivateName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onCreatePrivateRoom(); }} />
          <input type="password" className={`w-full p-2 ${styles.bgInput} rounded-xl text-[11px] font-bold outline-none border focus:border-teal-500`} placeholder="合い言葉（任意）" value={newPrivatePass} onChange={(e) => setNewPrivatePass(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onCreatePrivateRoom(); }} />
          <button onClick={onCreatePrivateRoom} disabled={isPending} className="w-full py-2 bg-teal-600 hover:bg-teal-750 text-white rounded-xl text-xs font-black shadow-sm flex items-center justify-center gap-1 cursor-pointer border-0"><Icon name="Plus" size={14} /> 作成</button>
        </div>
      </div>
    </div>
  </div>
);
