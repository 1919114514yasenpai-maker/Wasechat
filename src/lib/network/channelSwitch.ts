import { prepareFirestoreForNavigation } from '../../firebase/firebase';
import { closeIdbCacheDb } from '../storage/idbCache';
import { closeVaultDb } from '../security/localKeyVault';
import { closePushKeysDb } from '../security/pushDecryptKeyring';
import { cancelPendingCoalescedStorageWrites } from '../social/draftsAndSchedule';

export type AppChannelPath = '/' | '/beta.html';

export interface ChannelNavigationDeps {
  cancelPendingWrites?: () => void;
  closeIdbHandles?: () => void;
  terminateFirestore?: (timeoutMs?: number) => Promise<void>;
  navigateReplace?: (targetPath: AppChannelPath) => void;
  timeoutMs?: number;
}

let pageHideCleanupInstalled = false;
let channelNavigationInProgress = false;
let channelNavigationResetTimer: ReturnType<typeof setTimeout> | null = null;
const channelNavListeners = new Set<(active: boolean) => void>();

function setChannelNavigationFlag(active: boolean): void {
  channelNavigationInProgress = active;
  try {
    if (active) {
      (globalThis as any).__waseChannelSwitching = true;
    } else {
      delete (globalThis as any).__waseChannelSwitching;
    }
  } catch {}
  channelNavListeners.forEach((cb) => {
    try {
      cb(active);
    } catch {}
  });
}

export function isChannelNavigationInProgress(): boolean {
  try {
    return channelNavigationInProgress || Boolean((globalThis as any).__waseChannelSwitching);
  } catch {
    return channelNavigationInProgress;
  }
}

export function subscribeChannelNavigation(cb: (active: boolean) => void): () => void {
  channelNavListeners.add(cb);
  return () => {
    channelNavListeners.delete(cb);
  };
}

export function beginChannelNavigation(autoResetMs = 6000): void {
  if (channelNavigationResetTimer !== null) {
    clearTimeout(channelNavigationResetTimer);
    channelNavigationResetTimer = null;
  }
  setChannelNavigationFlag(true);
  if (autoResetMs > 0) {
    channelNavigationResetTimer = setTimeout(() => {
      channelNavigationResetTimer = null;
      setChannelNavigationFlag(false);
    }, autoResetMs);
  }
}

export function resetChannelNavigationForTest(): void {
  if (channelNavigationResetTimer !== null) {
    clearTimeout(channelNavigationResetTimer);
    channelNavigationResetTimer = null;
  }
  setChannelNavigationFlag(false);
}

export function isTeardownOrNavigationAbortError(errorOrMessage: unknown): boolean {
  if (isChannelNavigationInProgress()) return true;
  const raw =
    errorOrMessage instanceof Error
      ? `${errorOrMessage.name} ${errorOrMessage.message}`
      : String(errorOrMessage || '');
  const normalized = raw.toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes('the client has already been terminated') ||
    normalized.includes('client has already been terminated') ||
    normalized.includes('client has been terminated') ||
    normalized.includes('database connection is closing') ||
    normalized.includes('aborterror') ||
    normalized.includes('the user aborted a request') ||
    normalized.includes('load failed')
  );
}

export function closeAllCustomIdbHandles(): void {
  try {
    closeIdbCacheDb();
  } catch {}
  try {
    closeVaultDb();
  } catch {}
  try {
    closePushKeysDb();
  } catch {}
}

export function installPageHideIdbCleanup(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (pageHideCleanupInstalled) return () => {};
  pageHideCleanupInstalled = true;

  const handlePageHide = () => {
    beginChannelNavigation(4000);
    try {
      cancelPendingCoalescedStorageWrites();
    } catch {}
    closeAllCustomIdbHandles();
  };

  window.addEventListener('pagehide', handlePageHide);
  return () => {
    window.removeEventListener('pagehide', handlePageHide);
    pageHideCleanupInstalled = false;
  };
}

export async function prepareForChannelNavigation(
  deps: ChannelNavigationDeps = {}
): Promise<void> {
  beginChannelNavigation();
  const cancelWrites = deps.cancelPendingWrites || cancelPendingCoalescedStorageWrites;
  const closeIdb = deps.closeIdbHandles || closeAllCustomIdbHandles;
  const terminateFs = deps.terminateFirestore || prepareFirestoreForNavigation;
  const timeoutMs = typeof deps.timeoutMs === 'number' && deps.timeoutMs > 0 ? deps.timeoutMs : 350;

  try {
    cancelWrites();
  } catch {}

  try {
    closeIdb();
  } catch {}

  try {
    await terminateFs(timeoutMs);
  } catch {}

  // Ensure any handle reopened lazily during async teardown is also closed
  try {
    closeIdb();
  } catch {}
}

export async function switchAppChannel(
  targetPath: AppChannelPath,
  deps: ChannelNavigationDeps = {}
): Promise<void> {
  if (targetPath !== '/' && targetPath !== '/beta.html') {
    return;
  }

  await prepareForChannelNavigation(deps);

  if (deps.navigateReplace) {
    deps.navigateReplace(targetPath);
    return;
  }

  if (typeof window !== 'undefined' && window.location) {
    try {
      window.location.replace(targetPath);
    } catch {
      window.location.assign(targetPath);
    }
  }
}
