export const STICKER_PACKS = [
  { id: 'basic_emoji', name: '基本の絵文字', icon: '😀', price: 0, items: ['😀', '😂', '😎', '😍', '😭', '😡', '👍', '🙏', '🎉', '💡', '🔥', '👀'] },
  { id: 'animals', name: 'どうぶつセット', icon: '🐱', price: 0, items: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮'] },
  { id: 'food', name: '食べ物セット', icon: '🍔', price: 0, items: ['🍎', '🍓', '🍉', '🍔', '🍟', '🍕', '🌭', '🥪', '🌮', '🍣', '🍙', '🍰'] },
  { id: 'words', name: 'テキストスタンプ', icon: '💬', price: 0, items: ['おはよう', 'こんにちは', 'こんばんは', 'ありがとう', 'ごめん', 'おやすみ', '了解！', '草', '神', 'それな', '？', '！'] }
];

export const DEFAULT_THEMES = [
  { id: 'neon_cyber', name: 'サイバーネオン', price: 100, icon: '🔋', themeConfig: { primary: '#10b981', primaryHover: '#059669', bgDark: '#090d16', bgLight: '#f8fafc', headerDark: '#121b2d', headerLight: '#ffffff', textDark: '#10b981', textLight: '#0f172a' } },
  { id: 'cozy_wood', name: 'ウッド＆モカ', price: 50, icon: '☕', themeConfig: { primary: '#b45309', primaryHover: '#92400e', bgDark: '#1c1917', bgLight: '#fdfbf7', headerDark: '#292524', headerLight: '#fffcf9', textDark: '#f5f5f4', textLight: '#44403c' } },
  { id: 'sakura', name: 'さくらピンク', price: 80, icon: '🌸', themeConfig: { primary: '#ec4899', primaryHover: '#db2777', bgDark: '#1d121c', bgLight: '#fff7ed', headerDark: '#2a1a27', headerLight: '#fff0f3', textDark: '#fdf2f8', textLight: '#500724' } },
  { id: 'deep_ocean', name: 'ディープオーシャン', price: 70, icon: '🐳', themeConfig: { primary: '#0ea5e9', primaryHover: '#0284c7', bgDark: '#07111e', bgLight: '#f0f9ff', headerDark: '#0b1e33', headerLight: '#ffffff', textDark: '#f0f9ff', textLight: '#0369a1' } },
];

export const DEFAULT_STICKERS = [
  { id: 'wase_special', name: 'ワセ・スペシャル', price: 90, icon: '🎨', items: ['✨', '💎', '👑', '🎉', '🌟', '🍿', '💡', '🔥', '🐾', '🎀', '🎈', '🎵'] },
  { id: 'gamers', name: 'ゲーマーセット', price: 120, items: ['🎮', '👾', '🕹️', '🏆', '💯', '💥', '⚔️', '🛡️', '⚡', '🤖', '💀', '👽'] },
  { id: 'animals', name: 'どうぶつセット', price: 100, items: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮'] },
  { id: 'food', name: '食べ物セット', price: 100, items: ['🍎', '🍓', '🍉', '🍔', '🍟', '🍕', '🌭', '🥪', '🌮', '🍣', '🍙', '🍰'] },
  { id: 'words', name: 'テキストスタンプ', price: 150, items: ['おはよう', 'こんにちは', 'こんばんは', 'ありがとう', 'ごめん', 'おやすみ', '了解！', '草', '神', 'それな', '？', '！'] }
];

export const ADMIN_USERS = ['Mutsu_0120', 'Mutsu_0120sub', 'wasechat_develop'];

export const APP_ID = 'c_68da442d1d346823_migration_html-842';

export const DEFAULT_NEWS_LIST: any[] = [
  {
    id: 'news_welcome',
    title: '📢 スマート自動フォールバック（ローカル保護）システム実装',
    content:
      'データベース高負荷や無料枠制限の際にも快適にご利用いただけるよう、スマート自動フォールバックシステムを新規搭載いたしました。ログインエラーの発生時、自動的にローカルシミュレータ環境へ移行し、全てのチャット部屋やタイムラインが表示・投稿可能となります。',
    time: Date.now() - 86450000,
    author: 'システム管理',
  },
];

