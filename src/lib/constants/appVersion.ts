export const APP_VERSION_LTS = 'v1.0.1 LTS';
export const APP_VERSION_BETA = 'v1.0.1-beta';

export function isBetaChannel(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  return path === '/beta' || path === '/beta.html';
}

export function getAppVersionLabel(): string {
  return isBetaChannel() ? APP_VERSION_BETA : APP_VERSION_LTS;
}

export function getReleaseChannel(): 'lts' | 'beta' {
  return isBetaChannel() ? 'beta' : 'lts';
}
