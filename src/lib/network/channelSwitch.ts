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
