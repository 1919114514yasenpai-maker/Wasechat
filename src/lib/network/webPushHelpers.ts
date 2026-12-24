import { fb, getAppCheckToken } from '../../firebase/firebase';
import { safeStorage } from '../storage/storage';

export const VAPID_PUBLIC_KEY =
  'BOe_W8rVNMFZOptQFxl7oSCXlWbBp6Pa-v-bZJYabeX80bzWVHQIe3Woaz5ObV25PNXen9zjyWKVDAC5Lm6vXlg';

export interface CleanPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceId?: string;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = window.btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function getOrCreatePushDeviceId(): string {
  try {
    const existing = safeStorage.getItem('wase_push_device_id');
    if (existing && existing.length >= 8 && existing.length <= 64) return existing;
    const created = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    safeStorage.setItem('wase_push_device_id', created);
    return created;
  } catch {
    return 'dev_fallback';
  }
}

export function extractValidPushSubscriptions(pushSubData: any): CleanPushSubscription[] {
  if (!pushSubData || typeof pushSubData !== 'object') return [];
  const getEndpointHost = (endpoint: string) => {
    try {
      return new URL(endpoint).host;
    } catch {
      return '';
    }
  };

  const rawList: any[] = [];
  if (pushSubData.endpoint && pushSubData.keys?.p256dh && pushSubData.keys?.auth) {
    rawList.push(pushSubData);
  }
  if (Array.isArray(pushSubData.devices)) {
    rawList.push(...pushSubData.devices);
  }

  const seenEndpoints = new Set<string>();
  const seenKeys = new Set<string>();
  const seenDeviceIds = new Set<string>();
  const seenLegacyHosts = new Set<string>();
  const out: CleanPushSubscription[] = [];

  rawList.forEach((item) => {
    if (
      item &&
      typeof item.endpoint === 'string' &&
      item.endpoint.startsWith('https://') &&
      item.keys &&
      typeof item.keys.p256dh === 'string' &&
      item.keys.p256dh.length > 0 &&
      typeof item.keys.auth === 'string' &&
      item.keys.auth.length > 0 &&
      !seenEndpoints.has(item.endpoint) &&
      !seenKeys.has(item.keys.p256dh)
    ) {
      const devId = typeof item.deviceId === 'string' && item.deviceId.trim() ? item.deviceId.trim() : '';
      const host = getEndpointHost(item.endpoint);
      if (devId) {
        if (seenDeviceIds.has(devId)) return;
        seenDeviceIds.add(devId);
      } else if (host) {
        if (seenLegacyHosts.has(host)) return;
        seenLegacyHosts.add(host);
      }
      seenEndpoints.add(item.endpoint);
      seenKeys.add(item.keys.p256dh);
      out.push({
        endpoint: item.endpoint,
        keys: {
          p256dh: item.keys.p256dh,
          auth: item.keys.auth,
        },
        ...(devId ? { deviceId: devId } : {}),
      });
    }
  });
  return out;
}

export function mergeDevicePushSubscription(existingData: any, newSub: CleanPushSubscription) {
  const deviceId = newSub.deviceId || getOrCreatePushDeviceId();
  const taggedNewSub = {
    endpoint: newSub.endpoint,
    keys: newSub.keys,
    deviceId,
  };
  let newHost = '';
  try {
    newHost = new URL(newSub.endpoint).host;
  } catch {}
  const prevList = extractValidPushSubscriptions(existingData).filter((s) => {
    if (s.endpoint === newSub.endpoint) return false;
    if (s.keys.p256dh === newSub.keys.p256dh) return false;
    if (s.deviceId && s.deviceId === deviceId) return false;
    if (!s.deviceId && newHost) {
      try {
        if (new URL(s.endpoint).host === newHost) return false;
      } catch {}
    }
    return true;
  });
  const devices = [taggedNewSub, ...prevList].slice(0, 3);
  const preservedE2eePubKey =
    typeof existingData?.e2eePubKey === 'string' && existingData.e2eePubKey.trim()
      ? existingData.e2eePubKey.trim()
      : undefined;
  const preservedE2eePubHistory = Array.isArray(existingData?.e2eePubHistory)
    ? existingData.e2eePubHistory.filter((k: any) => typeof k === 'string' && k.trim()).slice(0, 8)
    : undefined;
  const preservedE2eeUpdatedAt =
    typeof existingData?.e2eeUpdatedAt === 'number' && Number.isFinite(existingData.e2eeUpdatedAt)
      ? existingData.e2eeUpdatedAt
      : undefined;

  return {
    endpoint: taggedNewSub.endpoint,
    keys: taggedNewSub.keys,
    deviceId,
    devices,
    ...(preservedE2eePubKey ? { e2eePubKey: preservedE2eePubKey } : {}),
    ...(preservedE2eePubHistory && preservedE2eePubHistory.length > 0
      ? { e2eePubHistory: preservedE2eePubHistory }
      : {}),
    ...(preservedE2eeUpdatedAt ? { e2eeUpdatedAt: preservedE2eeUpdatedAt } : {}),
    updatedAt: Date.now(),
  };
}

export function removeExpiredEndpointsFromPushSub(existingData: any, expiredEndpoints: Set<string>) {
  const preservedE2eePubKey =
    typeof existingData?.e2eePubKey === 'string' && existingData.e2eePubKey.trim()
      ? existingData.e2eePubKey.trim()
      : undefined;
  const preservedE2eePubHistory = Array.isArray(existingData?.e2eePubHistory)
    ? existingData.e2eePubHistory.filter((k: any) => typeof k === 'string' && k.trim()).slice(0, 8)
    : undefined;
  const preservedE2eeUpdatedAt =
    typeof existingData?.e2eeUpdatedAt === 'number' && Number.isFinite(existingData.e2eeUpdatedAt)
      ? existingData.e2eeUpdatedAt
      : undefined;

  const remaining = extractValidPushSubscriptions(existingData).filter(
    (s) => !expiredEndpoints.has(s.endpoint)
  );
  const preservedE2eeFields = {
    ...(preservedE2eePubKey ? { e2eePubKey: preservedE2eePubKey } : {}),
    ...(preservedE2eePubHistory && preservedE2eePubHistory.length > 0
      ? { e2eePubHistory: preservedE2eePubHistory }
      : {}),
    ...(preservedE2eeUpdatedAt ? { e2eeUpdatedAt: preservedE2eeUpdatedAt } : {}),
  };

  if (remaining.length === 0) {
    return Object.keys(preservedE2eeFields).length > 0
      ? { ...preservedE2eeFields, updatedAt: Date.now() }
      : null;
  }
  return {
    endpoint: remaining[0].endpoint,
    keys: remaining[0].keys,
    ...(remaining[0].deviceId ? { deviceId: remaining[0].deviceId } : {}),
    devices: remaining,
    ...preservedE2eeFields,
    updatedAt: Date.now(),
  };
}

export function extractCleanSubFromBrowser(subscription: PushSubscription): CleanPushSubscription | null {
  const subJson = subscription.toJSON();
  let p256dh = subJson.keys?.p256dh || '';
  let auth = subJson.keys?.auth || '';
  if (!p256dh && subscription.getKey) {
    const keyBuffer = subscription.getKey('p256dh');
    if (keyBuffer) p256dh = arrayBufferToBase64Url(keyBuffer);
  }
  if (!auth && subscription.getKey) {
    const authBuffer = subscription.getKey('auth');
    if (authBuffer) auth = arrayBufferToBase64Url(authBuffer);
  }
  const endpoint = subscription.endpoint || subJson.endpoint || '';
  if (!endpoint || !p256dh || !auth) return null;
  return {
    endpoint,
    keys: { p256dh, auth },
    deviceId: getOrCreatePushDeviceId(),
  };
}

const CF_PUSH_WORKER_URL = 'https://wasechat-push.1919114514yasenpai.workers.dev/send-push';
export const CF_PUSH_WORKER_HEALTH_URL = 'https://wasechat-push.1919114514yasenpai.workers.dev/health';

function isJsonResponse(res: Response | null): boolean {
  if (!res) return false;
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('application/json');
}

async function fetchPushEndpoint(
  url: string,
  headers: Record<string, string>,
  payload: string,
  keepalive: boolean
): Promise<Response | null> {
  try {
    return await fetch(url, {
      method: 'POST',
      headers,
      ...(keepalive ? { keepalive: true } : {}),
      body: payload,
    });
  } catch {
    if (keepalive) {
      try {
        return await fetch(url, {
          method: 'POST',
          headers,
          body: payload,
        });
      } catch {}
    }
    return null;
  }
}

export async function postPushPayloadWithFailover(payload: string, keepalive = false) {
  const idToken = await fb.auth.currentUser?.getIdToken().catch(() => '');
  const cfHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
  };
  const cfRes = await fetchPushEndpoint(CF_PUSH_WORKER_URL, cfHeaders, payload, keepalive);
  if (cfRes && (cfRes.ok || cfRes.status === 410)) {
    return cfRes;
  }

  if (idToken) {
    const appCheckToken = await getAppCheckToken();
    const localRes = await fetchPushEndpoint(
      '/api/send-push',
      {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
      },
      payload,
      keepalive
    );
    if (localRes && isJsonResponse(localRes) && (localRes.ok || localRes.status === 410 || !cfRes)) {
      return localRes;
    }
  }
  return cfRes;
}

export async function postServerResolvedPushPayload(payload: string, keepalive = false) {
  const idToken = await fb.auth.currentUser?.getIdToken().catch(() => '');
  if (!idToken) return null;
  const cfRes = await fetchPushEndpoint(
    CF_PUSH_WORKER_URL,
    {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    payload,
    keepalive
  );
  if (cfRes && isJsonResponse(cfRes) && (cfRes.ok || cfRes.status === 403 || cfRes.status === 404 || cfRes.status === 410)) {
    return cfRes;
  }

  const appCheckToken = await getAppCheckToken();
  const localRes = await fetchPushEndpoint(
    '/api/send-push',
    {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
    },
    payload,
    keepalive
  );
  if (localRes && isJsonResponse(localRes)) {
    return localRes;
  }
  return cfRes;
}
