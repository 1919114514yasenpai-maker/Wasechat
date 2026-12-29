import React from 'react';
import Icon from '../../common/Icon';

export interface RoomPickerModalProps {
  mode: 'public' | 'thread';
  styles: any;
  customCardStyle?: React.CSSProperties;
  room: string;
  roomsMap: Record<string, string>;
  roomSearchQuery: string;
  setRoomSearchQuery: (v: string) => void;
  newRoomNameInput: string;
  setNewRoomNameInput: (v: string) => void;
  getUnreadCount: (roomId: string) => number;
  renderUnreadBadge: (count: number, className?: string) => React.ReactNode;
  onSelectRoom: (roomId: string, name: string) => void;
  onCreateRoom: (name: string, isThread: boolean) => Promise<void>;
  onClose: () => void;
}

export const RoomPickerModal: React.FC<RoomPickerModalProps> = ({
  mode,
  styles,
  customCardStyle,
  room,
  roomsMap,
  roomSearchQuery,
  setRoomSearchQuery,
  newRoomNameInput,
  setNewRoomNameInput,
  getUnreadCount,
  renderUnreadBadge,
  onSelectRoom,
  onCreateRoom,
  onClose,
}) => {
  const isThread = mode === 'thread';
  const mainRoomId = isThread ? 'public_24h' : 'public';
  const keys = Object.keys(roomsMap).filter((k) =>
    (roomsMap[k] || '').toLowerCase().includes(roomSearchQuery.toLowerCase())
  );

  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[150] p-4 animate-fadeIn">
      <div className={`p-6 rounded-3xl w-full max-w-lg shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        <div className={`flex justify-between items-center border-b pb-3 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-2 text-purple-600 dark:text-purple-400">
            <Icon name={isThread ? 'Flame' : 'Globe'} size={18} />
            {isThread ? '公開スレッド' : '公開チャット部屋'}
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onSelectRoom(mainRoomId, roomsMap[mainRoomId] || mainRoomId)}
              className="text-xs bg-purple-600/10 hover:bg-purple-600/20 text-purple-600 dark:text-purple-300 font-extrabold px-3 py-1 rounded-xl transition border border-purple-500/20 cursor-pointer"
            >
              {isThread ? 'メインスレッドを開く' : 'メインチャットを開く'}
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-1">
              <Icon name="X" size={18} />
            </button>
          </div>
        </div>

        <div className="relative flex items-center select-none">
          <span className="absolute left-3.5 text-slate-400"><Icon name="Search" size={14} /></span>
          <input
            value={roomSearchQuery}
            onChange={(e) => setRoomSearchQuery(e.target.value)}
            placeholder={isThread ? 'スレッドの名前で検索...' : '部屋の名前で検索...'}
            className={`w-full pl-9 pr-8 py-2.5 text-xs font-bold rounded-xl outline-none border transition-all ${styles.bgInput} focus:border-purple-500`}
          />
          {roomSearchQuery && (
            <button onClick={() => setRoomSearchQuery('')} className="absolute right-2.5 text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer p-1">
              <Icon name="X" size={12} />
            </button>
          )}
        </div>

        <div className="space-y-2">
          <span className="text-[10px] font-black text-slate-400 uppercase block select-none">
            {isThread ? '利用可能な公開スレッド' : '利用可能な公開チャット'}
          </span>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {keys.map((key) => {
              const isCurrent = room === key;
              const unread = getUnreadCount(key);
              return (
                <div
                  key={key}
                  className={`flex justify-between items-center p-2.5 rounded-xl border transition ${
                    isCurrent
                      ? 'bg-purple-600/15 border-purple-500/50 text-purple-400'
                      : 'bg-purple-500/5 border-purple-500/10 hover:border-purple-500/30'
                  }`}
                >
                  <button
                    onClick={() => onSelectRoom(key, roomsMap[key])}
                    className="font-bold text-xs truncate flex-1 text-left hover:text-purple-400 bg-transparent border-0 cursor-pointer flex items-center gap-2.5 mr-2"
                  >
                    <Icon name={isThread ? 'Hash' : 'MessageSquare'} size={15} className={`shrink-0 ${isCurrent ? 'text-purple-500' : 'text-slate-400'}`} />
                    <span className="truncate">{roomsMap[key]}</span>
                    {key === mainRoomId && (
                      <span className={`text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded-md font-black shrink-0 ${isThread ? 'bg-amber-500/20 text-amber-300' : 'bg-purple-500/20 text-purple-300'}`}>
                        Main
                      </span>
                    )}
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    {renderUnreadBadge(unread)}
                    <button
                      onClick={() => onSelectRoom(key, roomsMap[key])}
                      className={`px-3 py-1 rounded-xl text-xs font-black transition border-0 cursor-pointer ${
                        isCurrent
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'bg-slate-200 dark:bg-slate-800 hover:bg-purple-600 hover:text-white text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {isCurrent ? '選択中' : '入室'}
                    </button>
                  </div>
                </div>
              );
            })}
            {keys.length === 0 && (
              <div className="text-center py-6 text-xs text-slate-400 italic">
                {isThread ? '該当するスレッドがありません。' : '該当する部屋がありません。'}
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-3 select-none">
          <span className="text-[10px] font-black text-teal-400 uppercase block mb-1.5">
            {isThread ? '＋ 新しいスレッドを作成' : '＋ 新しい公開チャットを作成'}
          </span>
          <div className="flex gap-2">
            <input
              className={`flex-1 p-2.5 ${styles.bgInput} rounded-xl text-xs font-bold outline-none border focus:border-teal-500`}
              placeholder={isThread ? '新規スレッドの名前を入力...' : '新規部屋の名前を入力...'}
              value={newRoomNameInput}
              onChange={(e) => setNewRoomNameInput(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  await onCreateRoom(newRoomNameInput, isThread);
                }
              }}
            />
            <button
              onClick={() => onCreateRoom(newRoomNameInput, isThread)}
              className="px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-black shadow-sm flex items-center justify-center gap-1 cursor-pointer border-0 shrink-0"
            >
              <Icon name="Plus" size={14} /> 作成
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface BroadcastModalProps {
  styles: any;
  isPending: boolean;
  onBroadcast: (text: string) => Promise<void>;
  onClose: () => void;
}

export const BroadcastModal: React.FC<BroadcastModalProps> = ({ styles, isPending, onBroadcast, onClose }) => {
  const [text, setText] = React.useState('');
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`${styles.bgCard} w-full max-w-sm rounded-3xl p-6 shadow-2xl relative border ${styles.borderMain} animate-fade-in`}>
        <button onClick={onClose} className={`absolute top-4 right-4 p-2 rounded-full ${styles.bgInput} ${styles.textMuted} hover:text-rose-500 transition`}><Icon name="X" /></button>
        <h3 className="font-extrabold mb-4 text-center text-lg flex items-center justify-center gap-2 text-blue-500">
          <Icon name="Send" /> 一斉DM送信
        </h3>
        <div className="space-y-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="メッセージ内容を入力..."
            className={`w-full p-4 rounded-2xl text-sm font-bold min-h-[120px] resize-none outline-none border focus:border-blue-500 transition ${styles.bgInput}`}
          />
          <button
            disabled={isPending || !text.trim()}
            onClick={() => onBroadcast(text.trim())}
            className="w-full p-3 rounded-xl font-black text-white bg-blue-500 hover:bg-blue-600 transition shadow-md disabled:opacity-50"
          >
            {isPending ? '送信中...' : '一斉送信する'}
          </button>
        </div>
      </div>
    </div>
  );
};

export interface InviteFriendModalProps {
  styles: any;
  customCardStyle?: React.CSSProperties;
  loginUser: any;
  allFriends: any[];
  dbUsers: Record<string, any>;
  onInviteFriend: (friendId: string) => Promise<void>;
  onClose: () => void;
  renderAvatarBox: (uid: string, isAnon: boolean, sizeClass?: string) => React.ReactNode;
}

export const InviteFriendModal: React.FC<InviteFriendModalProps> = ({
  styles,
  customCardStyle,
  loginUser,
  allFriends,
  dbUsers,
  onInviteFriend,
  onClose,
  renderAvatarBox,
}) => {
  const myFriendsSet = new Set<string>();
  allFriends.forEach((f) => {
    if (f.user === loginUser?.id) myFriendsSet.add(f.friend);
    if (f.friend === loginUser?.id) myFriendsSet.add(f.user);
  });
  const friendsArr = Array.from(myFriendsSet).filter((fId) => {
    const friendUser = dbUsers[fId];
    return friendUser && !friendUser.isOfficial;
  });

  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[150] p-4 animate-fadeIn">
      <div className={`p-6 rounded-3xl w-full max-w-sm shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        <div className={`flex justify-between items-center border-b pb-2 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-1.5"><Icon name="UserPlus" /> 友達を招待する</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
        </div>
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {friendsArr.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-400">招待できる友達がいません</div>
          ) : (
            friendsArr.map((fId) => (
              <button
                key={fId}
                onClick={() => onInviteFriend(fId)}
                className={`w-full p-3 rounded-2xl border text-left text-xs font-bold transition flex items-center gap-3 hover:border-purple-500 ${styles.bgInput}`}
              >
                {renderAvatarBox(fId, false, 'w-8 h-8 text-[10px]')}
                <span className="truncate flex-1">@{fId} に招待を送信</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export interface BugReportModalProps {
  styles: any;
  customCardStyle?: React.CSSProperties;
  isPending: boolean;
  bugReportText: string;
  setBugReportText: (v: string) => void;
  bugReportImage: string | null;
  setBugReportImage: (v: string | null) => void;
  onSubmit: () => Promise<void>;
  onClose: () => void;
}

export const BugReportModal: React.FC<BugReportModalProps> = ({
  styles,
  customCardStyle,
  isPending,
  bugReportText,
  setBugReportText,
  bugReportImage,
  setBugReportImage,
  onSubmit,
  onClose,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      if (base64) {
        try {
          const { compressImage } = await import('../../../lib/media/imageCompress');
          const compressed = await compressImage(base64);
          setBugReportImage(compressed);
        } catch {
          try {
            const { stripImageMetadata } = await import('../../../lib/media/exifStrip');
            setBugReportImage(stripImageMetadata(base64).dataUrl);
          } catch {
            setBugReportImage('');
          }
        }
      }
    };
    reader.readAsDataURL(file);
    if (e.target) e.target.value = '';
  };

  return (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[300] p-4 animate-fadeIn">
      <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
        <div className={`flex justify-between items-center border-b pb-2 ${styles.borderMain}`}>
          <h3 className="font-black text-sm flex items-center gap-1.5 text-rose-500"><Icon name="Bug" /> バグを報告する</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
        </div>
        <textarea
          maxLength={2000}
          className={`w-full p-3 rounded-xl min-h-[100px] text-xs font-bold outline-none border focus:border-rose-500 ${styles.bgInput}`}
          placeholder="・〇〇の画面でエラーが出る&#10;・〇〇のボタンが押せない&#10;・〇〇するとアプリが落ちる など"
          value={bugReportText}
          onChange={(e) => setBugReportText(e.target.value)}
        />

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${styles.bgInput}`}
            >
              <Icon name="Camera" size={15} className="text-rose-500" />
              {bugReportImage ? '画像を変更・撮り直す' : 'スクリーンショットを添付'}
            </button>
            {bugReportImage && (
              <button
                type="button"
                onClick={() => setBugReportImage(null)}
                className="px-2 py-1 text-xs text-rose-500 hover:underline bg-transparent border-0 cursor-pointer font-bold"
              >
                画像を削除
              </button>
            )}
          </div>
          {bugReportImage && (
            <div className="relative w-24 h-24 rounded-xl overflow-hidden border border-rose-500/30 group">
              <img src={bugReportImage} alt="Bug screenshot" className="w-full h-full object-cover" />
            </div>
          )}
        </div>

        <button
          onClick={onSubmit}
          disabled={isPending || !bugReportText.trim()}
          className="w-full py-3 bg-rose-500 hover:bg-rose-600 text-white font-extrabold rounded-xl shadow-md cursor-pointer border-0 disabled:opacity-50"
        >
          {isPending ? '送信中...' : '送信する'}
        </button>
      </div>
    </div>
  );
};

export interface ReportModalProps {
  styles: any;
  customCardStyle?: React.CSSProperties;
  isPending: boolean;
  reportTarget: any;
  reportReason: string;
  setReportReason: (v: string) => void;
  onSubmit: () => Promise<void>;
  onClose: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  styles,
  customCardStyle,
  isPending,
  reportTarget,
  reportReason,
  setReportReason,
  onSubmit,
  onClose,
}) => (
  <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[300] p-4 animate-fadeIn">
    <div className={`p-6 rounded-3xl w-full max-w-md shadow-2xl space-y-4 border ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
      <div className={`flex justify-between items-center border-b pb-2 ${styles.borderMain}`}>
        <h3 className="font-black text-sm flex items-center gap-1.5 text-rose-500"><Icon name="Flag" /> 通報する</h3>
        <button onClick={onClose} className="text-slate-400 hover:text-red-500 bg-transparent border-0 cursor-pointer"><Icon name="X" /></button>
      </div>
      <div className="text-[10px] text-slate-500 font-bold mb-2 p-3 bg-slate-100 dark:bg-slate-800 rounded-xl line-clamp-3">
        対象ユーザー: @{reportTarget.u}<br />
        内容: {reportTarget.type === 'tweet' ? reportTarget.t : (reportTarget.t || 'メディア/スタンプ')}
      </div>
      <textarea
        className={`w-full p-3 rounded-xl min-h-[100px] text-xs font-bold outline-none border focus:border-rose-500 ${styles.bgInput}`}
        placeholder="・スパム/荒らし&#10;・誹謗中傷&#10;・不適切なコンテンツ など"
        value={reportReason}
        onChange={(e) => setReportReason(e.target.value)}
      />
      <button
        onClick={onSubmit}
        disabled={isPending || !reportReason.trim()}
        className="w-full py-3 bg-rose-500 hover:bg-rose-600 text-white font-extrabold rounded-xl shadow-md cursor-pointer border-0 disabled:opacity-50"
      >
        通報を送信する
      </button>
    </div>
  </div>
);

export interface MandatoryE2eeModalProps {
  loginUser: any;
  styles: any;
  theme: string;
  customCardStyle?: React.CSSProperties;
  e2eeVaultBusy: boolean;
  e2eeVaultPassphrase: string;
  setE2eeVaultPassphrase: (v: string) => void;
  showE2eeVaultPass: boolean;
  setShowE2eeVaultPass: React.Dispatch<React.SetStateAction<boolean>>;
  onGeneratePassphrase: () => void;
  onBackupVault: () => void;
  onSkip: () => void;
}

export const MandatoryE2eeModal: React.FC<MandatoryE2eeModalProps> = ({
  loginUser,
  styles,
  theme,
  customCardStyle,
  e2eeVaultBusy,
  e2eeVaultPassphrase,
  setE2eeVaultPassphrase,
  showE2eeVaultPass,
  setShowE2eeVaultPass,
  onGeneratePassphrase,
  onBackupVault,
  onSkip,
}) => (
  <div className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
    <div className={`w-full max-w-md rounded-3xl border shadow-2xl p-6 space-y-4 ${styles.bgCard} ${styles.borderMain}`} style={customCardStyle}>
      <div className="flex items-center gap-3 border-b pb-3 border-emerald-500/25">
        <div className="p-2.5 rounded-2xl bg-emerald-500/15 text-emerald-500 shrink-0">
          <Icon name="ShieldCheck" size={24} />
        </div>
        <div>
          <h3 className="text-sm font-black text-emerald-700 dark:text-emerald-300">
            E2EEゼロ知識暗号化・秘密鍵の初期設定
          </h3>
          <p className="text-[10px] font-bold text-slate-400 mt-0.5">
            @{loginUser.id} のセキュリティ保護（必須）
          </p>
        </div>
      </div>

      <div className="space-y-3 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
        <p>
          Wasechatでは、あなたの大切なDMやプライベートメッセージをエンドツーエンド暗号化（E2EE）で完全保護しています。
        </p>
        <p>
          ブラウザデータの削除や機種変更時にもメッセージを読めるよう、<strong>あなた専用の復元パスフレーズ（8文字以上）</strong>を設定してクラウドにゼロ知識バックアップを行ってください。（サーバーやソースコードからは一切解読できません）
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onBackupVault();
        }}
        className="space-y-3 pt-1"
      >
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={`wasechat-e2ee:${loginUser.id}`}
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="hidden"
        />
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
            復元パスフレーズ（8文字以上）
          </label>
          <button
            type="button"
            onClick={onGeneratePassphrase}
            className="text-[10.5px] font-black text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 p-0 cursor-pointer"
          >
            ランダム生成＆コピー
          </button>
        </div>
        <div className="flex gap-1.5">
          <input
            type={showE2eeVaultPass ? 'text' : 'password'}
            name="e2ee-vault-passphrase"
            autoComplete="new-password"
            value={e2eeVaultPassphrase}
            onChange={(e) => setE2eeVaultPassphrase(e.target.value)}
            placeholder="8文字以上のパスフレーズを入力..."
            className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-xl text-xs font-mono border outline-none ${
              theme === 'dark' ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowE2eeVaultPass((v) => !v)}
            className={`px-3 py-2.5 rounded-xl text-xs font-bold border cursor-pointer shrink-0 ${
              theme === 'dark' ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            {showE2eeVaultPass ? '隠す' : '表示'}
          </button>
        </div>

        <div className="pt-2 space-y-2">
          <button
            type="submit"
            disabled={e2eeVaultBusy || e2eeVaultPassphrase.trim().length < 8}
            className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-black border-0 cursor-pointer transition shadow-md flex items-center justify-center gap-2"
          >
            <Icon name="ShieldCheck" size={16} />
            {e2eeVaultBusy ? '暗号化して保存中...' : 'このパスフレーズで暗号化して開始'}
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="w-full py-2 px-3 rounded-xl bg-transparent hover:bg-slate-500/10 text-slate-500 dark:text-slate-400 text-[11px] font-bold border-0 cursor-pointer transition"
          >
            今回はこの端末内のみで開始（スキップ）
          </button>
        </div>
      </form>
    </div>
  </div>
);
