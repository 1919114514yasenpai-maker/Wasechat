export const SAFE_PUSH_URL_REGEX = /^\/(?:\?(?:room|inviteRoom)=[a-zA-Z0-9_\-]{1,128})?$/;
export const SAFE_PUSH_ROOM_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
export const SAFE_WASE_ID_REGEX = /^[a-zA-Z0-9_\-]{1,48}$/;

export function isSafePushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length < 12 || endpoint.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    return false;
  }
  return (
    host === 'fcm.googleapis.com' ||
    host === 'updates.push.services.mozilla.com' ||
    host === 'push.api.opera.com' ||
    host.endsWith('.push.apple.com') ||
    host.endsWith('.notify.windows.com') ||
    host.endsWith('.push.samsungosp.com')
  );
}

export function sanitizePushRoomId(roomId: unknown): string | null {
  if (roomId === undefined || roomId === null || roomId === '') return '';
  if (typeof roomId !== 'string') return null;
  const trimmed = roomId.trim();
  if (!trimmed) return '';
  return SAFE_PUSH_ROOM_ID_REGEX.test(trimmed) ? trimmed : null;
}

export function sanitizePushUrl(url: unknown): string | null {
  if (url === undefined || url === null || url === '') return '/';
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return '/';
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;
  return SAFE_PUSH_URL_REGEX.test(trimmed) ? trimmed : null;
}

export function userDocMatchesUid(userDoc: Record<string, any> | null | undefined, uid: string): boolean {
  if (!userDoc || !uid) return false;
  if (typeof userDoc.authUid === 'string' && userDoc.authUid === uid) return true;
  if (Array.isArray(userDoc.authUids) && userDoc.authUids.includes(uid)) return true;
  return false;
}

export function extractRegisteredEndpointsFromUserDoc(userDoc: Record<string, any> | null | undefined): Set<string> {
  const endpoints = new Set<string>();
  const pushSub = userDoc?.pushSubscription;
  if (!pushSub || typeof pushSub !== 'object') return endpoints;
  if (typeof pushSub.endpoint === 'string' && pushSub.endpoint) {
    endpoints.add(pushSub.endpoint);
  }
  if (Array.isArray(pushSub.devices)) {
    for (const dev of pushSub.devices) {
      if (dev && typeof dev.endpoint === 'string' && dev.endpoint) {
        endpoints.add(dev.endpoint);
      }
    }
  }
  return endpoints;
}

export interface ServerPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceId?: string;
}

export function extractPushSubscriptionObjectsFromUserDoc(
  userDoc: Record<string, any> | null | undefined
): ServerPushSubscription[] {
  const pushSub = userDoc?.pushSubscription;
  if (!pushSub || typeof pushSub !== 'object') return [];
  const candidates: any[] = [];
  if (pushSub.endpoint && pushSub.keys?.p256dh && pushSub.keys?.auth) {
    candidates.push(pushSub);
  }
  if (Array.isArray(pushSub.devices)) {
    candidates.push(...pushSub.devices);
  }
  const seenEndpoints = new Set<string>();
  const seenKeys = new Set<string>();
  const out: ServerPushSubscription[] = [];
  for (const item of candidates) {
    if (
      item &&
      isSafePushEndpoint(item.endpoint) &&
      item.keys &&
      typeof item.keys.p256dh === 'string' &&
      item.keys.p256dh.length > 0 &&
      typeof item.keys.auth === 'string' &&
      item.keys.auth.length > 0 &&
      !seenEndpoints.has(item.endpoint) &&
      !seenKeys.has(item.keys.p256dh)
    ) {
      seenEndpoints.add(item.endpoint);
      seenKeys.add(item.keys.p256dh);
      const deviceId = typeof item.deviceId === 'string' && item.deviceId.trim() ? item.deviceId.trim() : undefined;
      out.push({
        endpoint: item.endpoint,
        keys: { p256dh: item.keys.p256dh, auth: item.keys.auth },
        ...(deviceId ? { deviceId } : {})
      });
    }
  }
  return out;
}

export function removeExpiredEndpointsFromPushSubscriptionData(
  pushSubData: Record<string, any> | null | undefined,
  expiredEndpoints: Set<string>
): Record<string, any> | null {
  const remaining = extractPushSubscriptionObjectsFromUserDoc({ pushSubscription: pushSubData }).filter(
    (sub) => !expiredEndpoints.has(sub.endpoint)
  );
  if (remaining.length === 0) return null;
  return {
    endpoint: remaining[0].endpoint,
    keys: remaining[0].keys,
    ...(remaining[0].deviceId ? { deviceId: remaining[0].deviceId } : {}),
    devices: remaining,
    updatedAt: Date.now()
  };
}

export function mergePublicAndPrivateUserDoc(
  publicDoc: Record<string, any> | null | undefined,
  privateDoc: Record<string, any> | null | undefined
): Record<string, any> | null {
  if (!publicDoc && !privateDoc) return null;
  const merged: Record<string, any> = {
    ...(publicDoc || {}),
    ...(privateDoc || {})
  };
  if (merged.pushSubscription && typeof merged.pushSubscription === 'object') {
    const cleanSub = { ...merged.pushSubscription };
    delete cleanSub.e2eePubKey;
    delete cleanSub.e2eePubHistory;
    delete cleanSub.e2eeUpdatedAt;
    merged.pushSubscription = cleanSub;
  }
  return merged;
}

export function isTargetMutedForRoom(userDoc: Record<string, any> | null | undefined, roomId: string): boolean {
  if (!roomId || !userDoc?.mutedRooms || typeof userDoc.mutedRooms !== 'object') return false;
  const val = userDoc.mutedRooms[roomId];
  if (val === true) return true;
  if (typeof val === 'number' && val > Date.now()) return true;
  return false;
}
