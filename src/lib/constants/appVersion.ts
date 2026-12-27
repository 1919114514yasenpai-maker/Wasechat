export type ReleaseChannel = 'lts' | 'beta';

export interface BetaFeatureEntry {
  id: string;
  label: string;
  sinceVersion: string;
  enabledInBeta: boolean;
  enabledInLts: boolean;
}

export const APP_BASE_VERSION = '1.0.3';
export const APP_BETA_BUILD = 31;
export const APP_VERSION_LTS = `v${APP_BASE_VERSION} LTS`;
export const APP_VERSION_BETA = `v${APP_BASE_VERSION}.${APP_BETA_BUILD}`;

export const BETA_FEATURES: readonly BetaFeatureEntry[] = [
  {
    id: 'safety_qr_verify',
    label: '安全番号QR照合・鍵変更警告',
    sinceVersion: 'v1.0.3',
    enabledInBeta: true,
    enabledInLts: true,
  },
  {
    id: 'privacy_hide_last_active',
    label: '最終アクティブ時刻の非記録',
    sinceVersion: 'v1.0.3',
    enabledInBeta: true,
    enabledInLts: true,
  },
  {
    id: 'disappearing_messages',
    label: '消滅メッセージ（Signal方式）',
    sinceVersion: 'v1.0.3',
    enabledInBeta: true,
    enabledInLts: true,
  },
  {
    id: 'webrtc_calls',
    label: 'プライベート音声・ビデオ通話（WebRTC）',
    sinceVersion: 'v1.0.3',
    enabledInBeta: true,
    enabledInLts: true,
  },
  {
    id: 'e2ee_push_decrypt',
    label: 'DM・プライベートルーム通知の端末復号（E2EE）',
    sinceVersion: 'v1.0.3.10',
    enabledInBeta: true,
    enabledInLts: false,
  },
  {
    id: 'session_management',
    label: 'アクティブセッション管理・他端末からのリアルタイム切断',
    sinceVersion: 'v1.0.3.11',
    enabledInBeta: true,
    enabledInLts: false,
  },
  {
    id: 'view_once_dm',
    label: '一度きりの表示メッセージ（DM専用・開封後完全削除）',
    sinceVersion: 'v1.0.3.13',
    enabledInBeta: true,
    enabledInLts: false,
  },
  {
    id: 'collaborative_blog',
    label: '共同ブログ（複数ユーザーでの共同編集・管理）',
    sinceVersion: 'v1.0.3.13',
    enabledInBeta: true,
    enabledInLts: false,
  },
  {
    id: 'collaborative_shop',
    label: 'ショップ共同出品（フレーム・スタンプ・着せ替え）',
    sinceVersion: 'v1.0.3.13',
    enabledInBeta: true,
    enabledInLts: false,
  },
  {
    id: 'sealed_sender_dm',
    label: '全DMの常時 Sealed Sender（送信者隠し）送信',
    sinceVersion: 'v1.0.3.20',
    enabledInBeta: true,
    enabledInLts: false,
  },
  {
    id: 'bots_private',
    label: 'DM・プライベートルーム向け Bot 機能（標準・カスタム・セルフ）',
    sinceVersion: 'v1.0.3.30',
    enabledInBeta: true,
    enabledInLts: false,
  },
];

export function isBetaChannel(pathname?: string): boolean {
  const rawPath =
    typeof pathname === 'string'
      ? pathname
      : typeof window !== 'undefined'
        ? window.location.pathname
        : '';
  const path = rawPath.toLowerCase();
  return path === '/beta' || path === '/beta.html';
}

export function getAppVersionLabel(pathname?: string): string {
  return isBetaChannel(pathname) ? APP_VERSION_BETA : APP_VERSION_LTS;
}

export function getReleaseChannel(pathname?: string): ReleaseChannel {
  return isBetaChannel(pathname) ? 'beta' : 'lts';
}

export function isBetaFeatureEnabled(featureId: string, pathname?: string): boolean {
  const entry = BETA_FEATURES.find((item) => item.id === featureId);
  if (!entry) return false;
  return isBetaChannel(pathname) ? entry.enabledInBeta : entry.enabledInLts;
}

export function getBetaOnlyFeatures(): BetaFeatureEntry[] {
  return BETA_FEATURES.filter((item) => item.enabledInBeta && !item.enabledInLts);
}
