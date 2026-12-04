import React, { useEffect, useMemo, useState } from 'react';
import Icon from '../common/Icon';
import {
  QA_QUESTION_CATEGORIES,
  buildPrefilledQuestionFormUrl,
  getQaStatusLabel,
  isAllowedGoogleFormUrl,
  type QaQuestionRow,
  type QaWorkspaceConfig,
} from '../../lib/workspace/googleWorkspaceQa';

export type FaqCategory = 'all' | 'security' | 'privacy' | 'guidelines';

export interface SafetyFaqItem {
  id: string;
  category: Exclude<FaqCategory, 'all'>;
  categoryLabel: string;
  icon: string;
  accentClass: string;
  question: string;
  summary: string;
  answer: string[];
  tips?: string[];
  tags: string[];
}

export interface SafetyFaqSectionProps {
  theme: string;
  styles: any;
  onOpenPolicyDoc?: (doc: 'terms' | 'privacy') => void;
  onOpenBugReport?: () => void;
  onBackToGeneral?: () => void;
  qaWorkspaceConfig?: QaWorkspaceConfig | null;
  myQaQuestions?: QaQuestionRow[];
  loginUserId?: string;
  registeredEmail?: string;
  onCopyText?: (text: string, label: string) => void;
  onSubmitQaQuestion?: (payload: {
    email: string;
    category: string;
    questionBody: string;
  }) => Promise<boolean>;
}

const FAQ_CATEGORIES: { id: FaqCategory; label: string; icon: string }[] = [
  { id: 'all', label: 'すべて', icon: 'BookOpen' },
  { id: 'security', label: '暗号化・認証', icon: 'ShieldCheck' },
  { id: 'privacy', label: '公開範囲・権限', icon: 'Lock' },
  { id: 'guidelines', label: 'ガイドライン・通報', icon: 'Flag' },
];

const SAFETY_FAQ_ITEMS: SafetyFaqItem[] = [
  {
    id: 'e2ee-overview',
    category: 'security',
    categoryLabel: 'E2EE暗号化',
    icon: 'ShieldCheck',
    accentClass: 'text-emerald-500',
    question: 'DMやプライベートルームの暗号化（E2EE）はどのように保護されていますか？',
    summary: '送信前に端末上で暗号化され、サーバーやデータベースには平文が保存されません。',
    answer: [
      '1対1のDMでは ECDH（P-256）と AES-256-GCM を組み合わせたエンドツーエンド暗号化（E2EE）が自動的に適用され、メッセージや画像は送信者の端末内で暗号化されてから保存されます。',
      'プライベートルームではルーム設定から「ルーム暗号化鍵（合言葉）」を設定することで、同じ鍵を共有するメンバー間でのみ復号できるグループ E2EE（AES-256-GCM）が有効になります。',
      '1対1のDMルーム設定に表示される「安全番号（12桁の鍵指紋）」を相手と照合することで、通信相手の鍵がすり替わっていないかを確認できます。',
    ],
    tips: [
      '公開ルーム・スレッドルームは誰でも参加できるオープンな場であるため E2EE 対象外です。機密性の高いやり取りは DM または暗号化済みのプライベートルームをご利用ください。',
    ],
    tags: ['E2EE', '暗号化', 'DM', 'プライベートルーム', 'AES-256-GCM', 'ECDH', '安全番号'],
  },
  {
    id: 'e2ee-zero-knowledge-backup',
    category: 'security',
    categoryLabel: '鍵管理',
    icon: 'Key',
    accentClass: 'text-emerald-500',
    question: '機種変更や別端末でログインしたときに暗号化メッセージを復元するには？',
    summary: '初期設定では端末内のみ保管。引き継ぐ場合は「ゼロ知識パスフレーズ」または手動鍵コードを使います。',
    answer: [
      'Wasechat の E2EE 秘密鍵はゼロ知識設計のため、サーバー側が勝手に復号できる形で保存されることはありません。初期状態では現在お使いの端末内のみに保管されています。',
      '複数端末で履歴を引き継ぐ場合は、「基本・セキュリティ」タブの「E2EE秘密鍵・ゼロ知識保護管理」から8文字以上の復元パスフレーズを設定して保存するか、「オフライン手動鍵コード」を安全な場所へ控えてください。',
      '復元パスフレーズは PBKDF2（21万回反復）+ AES-256-GCM で端末上で暗号化されてから保存されるため、パスフレーズ自体がサーバーへ送信・保存されることはありません。',
    ],
    tips: [
      '復元パスフレーズや手動鍵コードを紛失すると、運営側でも過去の暗号化データ（DM・暗号化投稿等）を復旧することはできません。端末のパスワードマネージャーへの保存を推奨します。',
    ],
    tags: ['機種変更', 'バックアップ', 'ゼロ知識', 'パスフレーズ', '秘密鍵', '復元'],
  },
  {
    id: 'passkey-pqc',
    category: 'security',
    categoryLabel: '耐量子認証',
    icon: 'Key',
    accentClass: 'text-indigo-500',
    question: 'パスキー（FIDO2 + 耐量子暗号 ML-DSA-65）とは何ですか？',
    summary: 'パスワード不要で生体認証ログインができ、耐量子デジタル署名による二重検証に対応しています。',
    answer: [
      'パスキーを登録すると、指紋・顔認証や端末ロック（PIN）を使ってフィッシング耐性の高いログインが可能になります。',
      'Wasechat では標準的な WebAuthn（FIDO2）認証に加え、NIST FIPS 204 準拠の耐量子デジタル署名（ML-DSA-65）を端末内で組み合わせたハイブリッド署名検証に対応しています。',
      'パスキーの保存先方式は「保存先を選ぶ（標準）」「スマホ/外部セキュリティキー」「この端末のみ」から選択でき、紛失した端末のパスキーは設定画面からいつでも削除できます。',
    ],
    tips: [
      '端末故障やブラウザデータ消去に備えて、パスキーに加えて「メールアドレス連携 / Google連携」や「秘密の質問」も設定しておくと安全にアカウントを復旧できます。',
    ],
    tags: ['パスキー', 'FIDO2', 'WebAuthn', 'ML-DSA-65', '耐量子', '生体認証', 'ログイン'],
  },
  {
    id: 'onetime-qr-and-video',
    category: 'security',
    categoryLabel: '不正防止',
    icon: 'QrCode',
    accentClass: 'text-purple-500',
    question: 'ワンタイム友達QRコードやプライベート動画はどのように保護されていますか？',
    summary: 'QRコードは1回使い切り・期限付きで自動更新され、限定動画は署名付きチケットで配信されます。',
    answer: [
      '友達追加に使う QR コードは「1回使い切り・有効期限付きトークン」を採用しています。一度読み取られるか期限が切れると自動的に新しいトークンへ切り替わるため、過去のスクリーンショットを無断転載されても悪用されません。',
      'DM やプライベートルームにアップロードされた限定動画は、公開URLを直接公開せず、ログイン中の認証状態とアクセス権を検証したうえで短期署名付きチケット（HMAC-SHA-256）を発行する専用プロキシ経由でストリーミング配信されます。',
    ],
    tags: ['QR', 'ワンタイム', '動画', 'プロキシ', 'スクリーンショット', '友達追加'],
  },
  {
    id: 'timeline-visibility',
    category: 'privacy',
    categoryLabel: '公開範囲',
    icon: 'Lock',
    accentClass: 'text-amber-500',
    question: 'タイムラインを鍵垢（限定公開）にするにはどうすればよいですか？',
    summary: '全体公開・相互フォローのみ・フォロワーのみ・フォロー中のみの4段階で制御できます。',
    answer: [
      '「基本・セキュリティ」タブの「鍵垢・タイムライン公開範囲」から、アカウント全体の公開範囲を「全体公開」「相互フォローだけ（鍵垢）」「フォロワーだけ（鍵垢）」「フォロー中だけ（鍵垢）」の4種類からいつでも切り替えられます。',
      'さらに個別の投稿ごとに公開範囲を変更することも可能で、タイムライン上には鍵アイコンや限定公開バッジが表示されます。',
    ],
    tips: [
      '公開範囲を「鍵垢」に変更しても、匿名投稿（匿名モードでのつぶやき）は仕様上タイムラインの公開投稿として扱われるためご注意ください。',
    ],
    tags: ['鍵垢', 'タイムライン', '公開範囲', 'フォロワー', '相互フォロー', 'プライバシー'],
  },
  {
    id: 'private-room-roles',
    category: 'privacy',
    categoryLabel: 'ルーム管理',
    icon: 'Users',
    accentClass: 'text-sky-500',
    question: 'プライベートルームの権限（管理者・共同管理者・モデレーター等）の仕組みは？',
    summary: 'ルームごとに段階的なロールとカスタムロールを設定し、管理負担や誤操作を防げます。',
    answer: [
      'プライベートルームでは、上から「管理者」「共同管理者」「モデレーター」「メンバー」の基本階層に加え、ルームごとに独自の「カスタムロール」を複数作成・割り当てできます。',
      '例えばモデレーターには荒らし対策の BAN・メッセージ削除権限のみを付与し、ルーム名や暗号化鍵・ロール定義の変更は管理者・共同管理者のみに限定するなど、コミュニティの規模に合わせた安全な運用が可能です。',
    ],
    tags: ['プライベートルーム', '権限', 'ロール', '管理者', '共同管理者', 'モデレーター', 'カスタム'],
  },
  {
    id: 'reporting-and-moderation',
    category: 'guidelines',
    categoryLabel: '通報・安全対策',
    icon: 'Flag',
    accentClass: 'text-rose-500',
    question: '不適切な投稿や迷惑行為を見つけた場合はどうすればよいですか？',
    summary: '投稿・メッセージのメニューから「通報する」を送信でき、運営とルーム管理者が対処します。',
    answer: [
      '不適切な画像、誹謗中傷、スパム、なりすましなどを発見した場合は、対象メッセージや投稿の「通報する（旗アイコン）」ボタンから理由を添えて報告してください。',
      '報告された内容は運営チームに送信され、利用規約に基づき投稿削除、アカウントの一時停止・BAN などの措置を行います。プライベートルーム内のトラブルは、ルームの管理者・モデレーターによるメンバー除外・BAN も併用できます。',
      'アプリ自体の不具合やセキュリティ上の懸念を見つけた場合は、設定画面の「バグ・不具合を報告する」からご連絡ください。',
    ],
    tags: ['通報', 'BAN', '荒らし', '迷惑行為', 'ブロック', 'スパム', '不具合'],
  },
  {
    id: 'usage-guidelines',
    category: 'guidelines',
    categoryLabel: '利用ガイドライン',
    icon: 'AlertTriangle',
    accentClass: 'text-rose-500',
    question: 'Wasechat を安全に利用するための禁止事項・ガイドラインは何ですか？',
    summary: '誹謗中傷・なりすまし・不正アクセス・無断転載・アカウント譲渡などは禁止されています。',
    answer: [
      '1. 法令・公序良俗に反する行為、およびそれらを助長する投稿・メッセージの送信。',
      '2. 他のユーザーへの誹謗中傷、嫌がらせ、脅迫、ストーカー行為、および個人情報・秘密の無断公開（晒し行為）。',
      '3. 虚偽の情報発信、他者や運営へのなりすまし行為。',
      '4. 不正アクセス、プログラムやクライアント通信の改ざん、コインの不正取得、許可されていない自動化ボットの使用。',
      '5. 他者の著作権・プライバシーを侵害する画像・動画・スクリーンショットの無断転載や再配布。',
      '6. アカウントおよびパスワード・パスキー・暗号化鍵の第三者への譲渡・貸与・売買。',
    ],
    tips: [
      '規約違反が確認された場合、事前の通知なくアカウント停止（BAN）または関連データの削除が行われることがあります。詳細は「利用規約」「プライバシーポリシー」もご確認ください。',
    ],
    tags: ['ガイドライン', '利用規約', '禁止事項', 'ルール', '著作権', 'アカウント', 'マナー'],
  },
];

export const SafetyFaqSection: React.FC<SafetyFaqSectionProps> = ({
  theme,
  styles,
  onOpenPolicyDoc,
  onOpenBugReport,
  onBackToGeneral,
  qaWorkspaceConfig = null,
  myQaQuestions = [],
  loginUserId = '',
  registeredEmail = '',
  onCopyText,
  onSubmitQaQuestion,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FaqCategory>('all');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    'e2ee-overview': true,
    'usage-guidelines': true,
  });
  const [qaEmailInput, setQaEmailInput] = useState(registeredEmail);
  const [qaEmailTouched, setQaEmailTouched] = useState(false);
  const [qaCategory, setQaCategory] = useState<string>(QA_QUESTION_CATEGORIES[0]);
  const [qaQuestionBody, setQaQuestionBody] = useState('');
  const [qaSubmitting, setQaSubmitting] = useState(false);
  const [qaSubmitMessage, setQaSubmitMessage] = useState('');

  useEffect(() => {
    if (!qaEmailTouched && registeredEmail) {
      setQaEmailInput(registeredEmail);
    }
  }, [registeredEmail, qaEmailTouched]);

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitQaQuestion || !qaQuestionBody.trim() || qaSubmitting) return;
    setQaSubmitting(true);
    setQaSubmitMessage('');
    try {
      const ok = await onSubmitQaQuestion({
        email: qaEmailInput.trim(),
        category: qaCategory,
        questionBody: qaQuestionBody.trim(),
      });
      if (ok) {
        setQaQuestionBody('');
        setQaSubmitMessage('質問を送信しました。現在の運営管理者へ自動で共有されます。');
      }
    } finally {
      setQaSubmitting(false);
    }
  };

  const isDark = theme === 'dark';

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SAFETY_FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      const haystack = [
        item.question,
        item.summary,
        item.categoryLabel,
        ...item.answer,
        ...(item.tips || []),
        ...item.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [searchQuery, selectedCategory]);

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allFilteredOpen = filteredItems.length > 0 && filteredItems.every((item) => Boolean(openIds[item.id]));

  const toggleExpandAll = () => {
    const nextState = !allFilteredOpen;
    setOpenIds((prev) => {
      const next = { ...prev };
      for (const item of filteredItems) {
        next[item.id] = nextState;
      }
      return next;
    });
  };

  const cardSurface = isDark
    ? 'bg-slate-800/90 border-slate-700 text-white'
    : 'bg-slate-100 border-slate-200 text-slate-800';

  return (
    <div className="space-y-4">
      {/* ヒーロー＆概要カード */}
      <div
        className={`p-4 rounded-2xl border ${
          isDark
            ? 'bg-emerald-950/25 border-emerald-800/50 text-emerald-100'
            : 'bg-emerald-50/80 border-emerald-200 text-slate-800'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-600 text-white shrink-0 shadow-sm">
            <Icon name="ShieldCheck" size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-black text-sm sm:text-base text-emerald-700 dark:text-emerald-300">
                Wasechat 安全機能 ＆ 利用ガイドライン FAQ
              </h4>
              {onBackToGeneral && (
                <button
                  type="button"
                  onClick={onBackToGeneral}
                  className="text-[11px] font-black text-purple-600 dark:text-purple-300 hover:underline bg-transparent border-0 p-0 cursor-pointer flex items-center gap-1"
                >
                  <Icon name="ArrowLeft" size={12} /> セキュリティ設定へ
                </button>
              )}
            </div>
            <p className="text-xs font-bold mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
              エンドツーエンド暗号化（E2EE）、耐量子パスキー、公開範囲・ルーム権限の仕組みと、安心してコミュニティを利用するためのルールをまとめています。
            </p>
          </div>
        </div>
      </div>

      {/* アプリ内 質問送信フォーム（メール自動入力＆管理者自動共有）＋ 外部Googleフォーム連携 */}
      <div
        className={`p-4 rounded-2xl border space-y-3 ${
          isDark
            ? 'bg-purple-950/25 border-purple-700/50 text-white'
            : 'bg-purple-50/80 border-purple-200 text-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-purple-600 text-white shrink-0">
              <Icon name="MessageSquare" size={16} />
            </div>
            <div>
              <h5 className="text-xs sm:text-sm font-black text-purple-700 dark:text-purple-300">
                運営への質問フォーム（メール自動入力対応）
              </h5>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-300">
                送信した質問は管理者専用シートに集計され、現在のWasechat管理者へ自動共有されます。
              </p>
            </div>
          </div>

          {qaWorkspaceConfig && isAllowedGoogleFormUrl(qaWorkspaceConfig.formResponderUrl) && (
            <a
              href={
                buildPrefilledQuestionFormUrl(qaWorkspaceConfig, {
                  userId: loginUserId,
                  email: qaEmailInput || registeredEmail,
                }) || qaWorkspaceConfig.formResponderUrl
              }
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm no-underline shrink-0 transition"
            >
              <Icon name="ExternalLink" size={13} /> Googleフォームで開く
            </a>
          )}
        </div>

        {onSubmitQaQuestion && (
          <form onSubmit={handleSubmitQuestion} className="space-y-2.5 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[10.5px] font-black text-slate-500 dark:text-slate-300">
                    連絡用メールアドレス
                  </label>
                  {registeredEmail && qaEmailInput === registeredEmail && (
                    <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      登録メール自動入力済み
                    </span>
                  )}
                </div>
                <input
                  type="email"
                  value={qaEmailInput}
                  onChange={(e) => {
                    setQaEmailTouched(true);
                    setQaEmailInput(e.target.value);
                  }}
                  placeholder="name@example.com（未登録時は任意入力）"
                  className={`w-full px-3 py-2 rounded-xl text-xs font-mono border outline-none ${styles.bgInput} ${styles.borderMain} focus:border-purple-500`}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-black text-slate-500 dark:text-slate-300 block">
                  質問カテゴリ
                </label>
                <select
                  value={qaCategory}
                  onChange={(e) => setQaCategory(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none ${styles.bgInput} ${styles.borderMain} focus:border-purple-500`}
                >
                  {QA_QUESTION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10.5px] font-black text-slate-500 dark:text-slate-300 block">
                質問内容
              </label>
              <textarea
                value={qaQuestionBody}
                onChange={(e) => setQaQuestionBody(e.target.value)}
                rows={3}
                maxLength={1600}
                placeholder="質問や確認したい内容を入力してください..."
                className={`w-full px-3 py-2 rounded-xl text-xs font-bold border outline-none resize-y ${styles.bgInput} ${styles.borderMain} focus:border-purple-500`}
              />
            </div>

            {qaSubmitMessage && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <Icon name="CheckCircle" size={14} /> {qaSubmitMessage}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                {loginUserId && (
                  <button
                    type="button"
                    onClick={() => onCopyText?.(loginUserId, 'ユーザーID')}
                    className={`px-2 py-1 rounded-lg border flex items-center gap-1 cursor-pointer ${styles.bgInput} ${styles.borderMain}`}
                  >
                    <span>送信者ID: @{loginUserId}</span>
                    <Icon name="Copy" size={10} />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={qaSubmitting || !qaQuestionBody.trim()}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-45 text-white text-xs font-black border-0 cursor-pointer flex items-center gap-1.5 shadow-sm transition"
              >
                <Icon name="Send" size={13} />
                {qaSubmitting ? '送信中...' : '質問を送信する'}
              </button>
            </div>
          </form>
        )}

        {(loginUserId || myQaQuestions.length > 0) && (
          <div className={`pt-3 mt-2 border-t space-y-2.5 ${styles.borderMain}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-purple-700 dark:text-purple-300">
                <Icon name="CornerUpLeft" size={14} />
                <span>送信した質問・運営からの返答</span>
                <span className="text-[10.5px] font-bold text-slate-400">
                  ({myQaQuestions.length}件)
                </span>
              </div>
              {myQaQuestions.some((q) => Boolean(q.adminReply)) && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-black">
                  返答あり
                </span>
              )}
            </div>

            {myQaQuestions.length === 0 ? (
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                送信した質問はまだありません。上のフォームから送信すると、運営からの返答がここに表示されます。
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {myQaQuestions.map((q) => (
                  <div
                    key={q.id}
                    className={`p-3 rounded-xl border space-y-2 ${styles.bgInput} ${styles.borderMain}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-300 text-[10px] font-black">
                          {q.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                            q.status === 'Resolved'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : q.status === 'In Progress'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                : 'bg-slate-500/15 text-slate-500 dark:text-slate-300'
                          }`}
                        >
                          {getQaStatusLabel(q.status)}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-slate-400">
                        {q.submittedAtLabel || '-'}
                      </span>
                    </div>

                    <p className="text-xs font-bold whitespace-pre-wrap break-words leading-relaxed">
                      {q.questionBody}
                    </p>

                    {q.adminReply ? (
                      <div
                        className={`p-2.5 rounded-xl border space-y-1 ${
                          isDark
                            ? 'bg-emerald-950/35 border-emerald-700/50 text-emerald-100'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-black text-emerald-600 dark:text-emerald-300">
                          <span className="inline-flex items-center gap-1">
                            <Icon name="ShieldCheck" size={12} /> 運営からの返答
                            {q.repliedBy ? ` (@${q.repliedBy})` : ''}
                          </span>
                          {q.repliedAtLabel && (
                            <span className="font-mono text-[10px] opacity-80">
                              {q.repliedAtLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold whitespace-pre-wrap break-words leading-relaxed">
                          {q.adminReply}
                        </p>
                      </div>
                    ) : (
                      <div className="text-[10.5px] font-bold text-slate-400 flex items-center gap-1">
                        <Icon name="Clock" size={11} />
                        <span>運営が確認中です。返答が届くと通知ボックスにもお知らせされます。</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 検索＆カテゴリフィルター */}
      <div className={`p-3.5 rounded-2xl border space-y-3 ${cardSurface}`}>
        <div className="relative flex items-center">
          <Icon name="Search" size={15} className="absolute left-3 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="キーワードで検索（例: E2EE、パスキー、鍵垢、通報、QR）..."
            aria-label="安全機能FAQを検索"
            className={`w-full pl-9 pr-8 py-2.5 text-xs font-bold rounded-xl ${styles.bgInput} outline-none border ${styles.borderMain} focus:border-purple-500`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="検索キーワードをクリア"
              className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-transparent border-0 cursor-pointer"
            >
              <Icon name="X" size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {FAQ_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition flex items-center gap-1.5 ${
                    active
                      ? 'bg-purple-600 text-white border-purple-500 shadow-sm'
                      : isDark
                        ? 'bg-slate-900/60 text-slate-300 border-slate-700 hover:border-slate-500'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Icon name={cat.icon} size={12} />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {filteredItems.length > 0 && (
            <button
              type="button"
              onClick={toggleExpandAll}
              className="text-[11px] font-black text-purple-600 dark:text-purple-400 hover:underline bg-transparent border-0 px-1 py-0.5 cursor-pointer shrink-0"
            >
              {allFilteredOpen ? 'すべて閉じる' : 'すべて開く'}
            </button>
          )}
        </div>
      </div>

      {/* FAQ アコーディオン一覧 */}
      <div className="space-y-2.5">
        {filteredItems.length === 0 ? (
          <div className={`p-6 rounded-2xl border text-center space-y-2 ${cardSurface}`}>
            <div className="inline-flex p-2.5 rounded-xl bg-slate-500/10 text-slate-400">
              <Icon name="HelpCircle" size={20} />
            </div>
            <p className="text-xs font-black">該当する項目が見つかりませんでした</p>
            <p className="text-[11px] font-bold text-slate-400">
              別のキーワードで検索するか、カテゴリを「すべて」に戻してお試しください。
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
              }}
              className="mt-1 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black border-0 cursor-pointer transition"
            >
              検索条件をリセット
            </button>
          </div>
        ) : (
          filteredItems.map((item) => {
            const isOpen = Boolean(openIds[item.id]);
            return (
              <div
                key={item.id}
                className={`rounded-2xl border transition overflow-hidden ${
                  isOpen
                    ? isDark
                      ? 'bg-slate-800 border-purple-500/40 text-white'
                      : 'bg-white border-purple-300 text-slate-800 shadow-sm'
                    : cardSurface
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleItem(item.id)}
                  className="w-full p-3.5 text-left bg-transparent border-0 cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className={`mt-0.5 shrink-0 ${item.accentClass}`}>
                      <Icon name={item.icon} size={17} />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                            isDark
                              ? 'bg-slate-900/70 border-slate-700 text-slate-300'
                              : 'bg-slate-100 border-slate-200 text-slate-600'
                          }`}
                        >
                          {item.categoryLabel}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm font-black leading-snug">{item.question}</div>
                      {!isOpen && (
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                          {item.summary}
                        </p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`mt-1 text-slate-400 transition-transform duration-200 shrink-0 ${
                      isOpen ? 'rotate-180 text-purple-500' : ''
                    }`}
                  >
                    <Icon name="ChevronDown" size={16} />
                  </span>
                </button>

                {isOpen && (
                  <div className={`px-3.5 pb-3.5 pt-2.5 border-t space-y-2.5 ${styles.borderMain}`}>
                    <div className="space-y-2">
                      {item.answer.map((paragraph, idx) => (
                        <p
                          key={idx}
                          className="text-xs font-bold leading-relaxed text-slate-700 dark:text-slate-200"
                        >
                          {paragraph}
                        </p>
                      ))}
                    </div>

                    {item.tips && item.tips.length > 0 && (
                      <div
                        className={`p-2.5 rounded-xl border text-[11px] font-bold leading-relaxed flex items-start gap-2 ${
                          isDark
                            ? 'bg-amber-950/35 border-amber-700/50 text-amber-200'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        <Icon name="Info" size={14} className="text-amber-500 mt-0.5 shrink-0" />
                        <div className="space-y-1">
                          {item.tips.map((tip, tidx) => (
                            <p key={tidx}>{tip}</p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 利用ガイドライン・クイックチェック＆関連リンク */}
      <div className={`p-4 rounded-2xl border space-y-3 ${cardSurface}`}>
        <div className="flex items-center gap-2 text-xs font-black text-purple-600 dark:text-purple-400">
          <Icon name="CheckCircle" size={15} /> 安全に使うためのチェックリスト
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-bold">
          <div className={`p-2.5 rounded-xl border ${styles.bgInput} ${styles.borderMain}`}>
            <div className="text-emerald-600 dark:text-emerald-400 font-black mb-1">推奨される対策</div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>パスキー登録＋メール/Google連携で認証手段を複数確保する</li>
              <li>E2EE 鍵を別端末へ引き継ぐ場合は復元パスフレーズを安全に控える</li>
              <li>重要な対話は DM（安全番号確認）や暗号化プライベートルームで行う</li>
            </ul>
          </div>
          <div className={`p-2.5 rounded-xl border ${styles.bgInput} ${styles.borderMain}`}>
            <div className="text-rose-500 font-black mb-1">禁止・注意すべき行為</div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>誹謗中傷、なりすまし、個人情報の無断公開・晒し行為</li>
              <li>非公開チャット・限定画像の無断転載や不正アクセス試行</li>
              <li>アカウントや暗号化鍵・パスフレーズの第三者への共有・譲渡</li>
            </ul>
          </div>
        </div>

        {(onOpenPolicyDoc || onOpenBugReport) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              {onOpenPolicyDoc && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenPolicyDoc('terms')}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition flex items-center gap-1.5 ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-purple-300 hover:bg-slate-700'
                        : 'bg-white border-slate-200 text-purple-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon name="FileText" size={12} /> 利用規約を確認
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPolicyDoc('privacy')}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition flex items-center gap-1.5 ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-purple-300 hover:bg-slate-700'
                        : 'bg-white border-slate-200 text-purple-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon name="Shield" size={12} /> プライバシーポリシー
                  </button>
                </>
              )}
            </div>

            {onOpenBugReport && (
              <button
                type="button"
                onClick={onOpenBugReport}
                className="px-3 py-1.5 rounded-xl text-[11px] font-black bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-500/30 cursor-pointer transition flex items-center gap-1.5"
              >
                <Icon name="Bug" size={12} /> セキュリティ・不具合を報告
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SafetyFaqSection;
