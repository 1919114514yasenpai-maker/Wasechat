import {
  APP_BASE_VERSION,
  APP_BETA_BUILD,
  APP_VERSION_BETA,
  APP_VERSION_LTS,
  BETA_FEATURES,
  getAppVersionLabel,
  getBetaOnlyFeatures,
  getReleaseChannel,
  isBetaChannel,
  isBetaFeatureEnabled,
} from './appVersion';

describe('appVersion channel and beta feature gating', () => {
  test('formats LTS and 4-part beta version labels', () => {
    expect(APP_VERSION_LTS).toBe(`v${APP_BASE_VERSION} LTS`);
    expect(APP_VERSION_BETA).toBe(`v${APP_BASE_VERSION}.${APP_BETA_BUILD}`);
    expect(APP_VERSION_BETA).toMatch(/^v\d+\.\d+\.\d+\.\d+$/);
  });

  test('detects beta channel from pathname', () => {
    expect(isBetaChannel('/')).toBe(false);
    expect(isBetaChannel('/index.html')).toBe(false);
    expect(isBetaChannel('/beta')).toBe(true);
    expect(isBetaChannel('/beta.html')).toBe(true);
    expect(isBetaChannel('/BETA.HTML')).toBe(true);

    expect(getReleaseChannel('/')).toBe('lts');
    expect(getReleaseChannel('/beta.html')).toBe('beta');
    expect(getAppVersionLabel('/')).toBe(APP_VERSION_LTS);
    expect(getAppVersionLabel('/beta.html')).toBe(APP_VERSION_BETA);
  });

  test('denies unknown beta feature IDs on both channels', () => {
    expect(isBetaFeatureEnabled('nonexistent-feature', '/')).toBe(false);
    expect(isBetaFeatureEnabled('nonexistent-feature', '/beta.html')).toBe(false);
  });

  test('only exposes registered beta-only features cleanly', () => {
    expect(APP_VERSION_BETA).toBe('v1.0.3.12');
    expect(isBetaFeatureEnabled('e2ee_push_decrypt', '/beta.html')).toBe(true);
    expect(isBetaFeatureEnabled('e2ee_push_decrypt', '/')).toBe(false);

    const betaOnly = getBetaOnlyFeatures();
    expect(betaOnly.some((item) => item.id === 'e2ee_push_decrypt')).toBe(true);
    for (const item of betaOnly) {
      expect(item.enabledInBeta).toBe(true);
      expect(item.enabledInLts).toBe(false);
      expect(isBetaFeatureEnabled(item.id, '/beta.html')).toBe(true);
      expect(isBetaFeatureEnabled(item.id, '/')).toBe(false);
    }
    expect(Array.isArray(BETA_FEATURES)).toBe(true);
  });
});
