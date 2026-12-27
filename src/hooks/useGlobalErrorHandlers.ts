import { useEffect, useState } from 'react';
import {
  isChannelNavigationInProgress,
  isTeardownOrNavigationAbortError,
  subscribeChannelNavigation,
} from '../lib/network/channelSwitch';
import { isChunkOrMimeLoadError } from '../lib/network/lazyWithRetry';

export function useGlobalErrorHandlers() {
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    const unsubNav = subscribeChannelNavigation((active) => {
      if (active) {
        setGlobalError('');
      }
    });

    const handleGlobalError = (msg: unknown) => {
      if (isChannelNavigationInProgress() || isTeardownOrNavigationAbortError(msg)) {
        return;
      }

      const sMsg = String(msg);
      if (sMsg.includes('QuotaExceededError') || sMsg.includes('NS_ERROR_DOM_QUOTA_REACHED')) {
        console.warn('Storage quota exceeded (handled globally):', sMsg);
        return;
      }

      const normalizedMsg = sMsg.toLowerCase();
      if (
        normalizedMsg.includes('script error') ||
        normalizedMsg.includes('resizeobserver') ||
        normalizedMsg.includes('extension') ||
        normalizedMsg.includes('cross-origin') ||
        normalizedMsg.includes('unhandled rejection') ||
        isChunkOrMimeLoadError(sMsg) ||
        sMsg === '[object Event]'
      ) {
        return;
      }

      setGlobalError(sMsg);
    };

    const errorListener = (e: Event) => {
      if (isChannelNavigationInProgress()) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      if (!(e instanceof ErrorEvent) || (e.target && e.target !== window)) {
        return;
      }
      const sMsg = String(e.message || '');
      const filename = e.filename || '';
      const normalizedMsg = sMsg.toLowerCase();

      if (
        normalizedMsg.includes('script error') ||
        normalizedMsg.includes('resizeobserver') ||
        normalizedMsg.includes('extension') ||
        normalizedMsg.includes('cross-origin') ||
        filename.includes('chrome-extension') ||
        filename.includes('moz-extension') ||
        isTeardownOrNavigationAbortError(e.error || sMsg) ||
        isChunkOrMimeLoadError(e.error || sMsg) ||
        sMsg === '[object Event]'
      ) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      handleGlobalError(e.message || e.error || 'Unknown Error');
    };

    const rejectionListener = (e: PromiseRejectionEvent) => {
      if (isChannelNavigationInProgress()) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      const reason = e.reason?.message || e.reason || 'Unknown Promise Error';
      const sReason = String(reason);
      const normalizedReason = sReason.toLowerCase();

      if (
        normalizedReason.includes('script error') ||
        normalizedReason.includes('resizeobserver') ||
        normalizedReason.includes('extension') ||
        normalizedReason.includes('cross-origin') ||
        normalizedReason.includes('unhandled rejection') ||
        normalizedReason.includes('aborterror') ||
        normalizedReason.includes('the user aborted a request') ||
        normalizedReason.includes('websocket') ||
        normalizedReason.includes('appcheck/') ||
        normalizedReason.includes('firebase-app-check-token-is-invalid') ||
        isTeardownOrNavigationAbortError(e.reason || reason) ||
        isChunkOrMimeLoadError(e.reason || reason)
      ) {
        if (normalizedReason.includes('appcheck') || normalizedReason.includes('app-check')) {
          console.warn('Suppressed background App Check rejection:', sReason);
        }
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      handleGlobalError(reason);
    };

    window.addEventListener('error', errorListener, true);
    window.addEventListener('unhandledrejection', rejectionListener, true);

    return () => {
      unsubNav();
      window.removeEventListener('error', errorListener, true);
      window.removeEventListener('unhandledrejection', rejectionListener, true);
    };
  }, []);

  return { globalError, setGlobalError };
}
