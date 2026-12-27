import React from 'react';
import { isChannelNavigationInProgress } from './channelSwitch';

const CHUNK_RECOVERY_STORAGE_KEY = 'wase_chunk_recovery_at';
const CHUNK_RECOVERY_COOLDOWN_MS = 15_000;

export function isChunkOrMimeLoadError(error: unknown): boolean {
  const msg = String(
    error instanceof Error ? `${error.name} ${error.message}` : error || ''
  ).toLowerCase();
  return (
    msg.includes('mime type') ||
    msg.includes('text/html') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('loading css chunk')
  );
}

export async function purgePwaCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {}
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {}
}

export async function triggerSingleChunkRecoveryReload(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isChannelNavigationInProgress()) return false;
  try {
    const lastAt = Number(window.sessionStorage.getItem(CHUNK_RECOVERY_STORAGE_KEY) || 0);
    const now = Date.now();
    if (lastAt && now - lastAt < CHUNK_RECOVERY_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RECOVERY_STORAGE_KEY, String(now));
  } catch {
    return false;
  }

  await purgePwaCaches();
  try {
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await importer();
    } catch (firstErr) {
      if (isChannelNavigationInProgress()) {
        return await new Promise<never>(() => {});
      }
      if (!isChunkOrMimeLoadError(firstErr)) {
        throw firstErr;
      }

      await new Promise((resolve) => setTimeout(resolve, 350));
      if (isChannelNavigationInProgress()) {
        return await new Promise<never>(() => {});
      }
      try {
        return await importer();
      } catch (secondErr) {
        if (isChannelNavigationInProgress()) {
          return await new Promise<never>(() => {});
        }
        if (!isChunkOrMimeLoadError(secondErr)) {
          throw secondErr;
        }

        await purgePwaCaches();
        await new Promise((resolve) => setTimeout(resolve, 400));
        if (isChannelNavigationInProgress()) {
          return await new Promise<never>(() => {});
        }
        try {
          return await importer();
        } catch (finalErr) {
          if (isChannelNavigationInProgress()) {
            return await new Promise<never>(() => {});
          }
          if (isChunkOrMimeLoadError(finalErr)) {
            const reloading = await triggerSingleChunkRecoveryReload();
            if (reloading) {
              await new Promise((resolve) => setTimeout(resolve, 4000));
            }
          }
          throw finalErr;
        }
      }
    }
  });
}
