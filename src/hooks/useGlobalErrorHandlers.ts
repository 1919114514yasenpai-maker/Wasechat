import { useEffect, useState } from 'react';

/**
 * Captures uncaught runtime errors and promise rejections while suppressing
 * benign browser, extension, storage quota, and background App Check noise.
 */
export function useGlobalErrorHandlers() {
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    const handleGlobalError = (msg: unknown) => {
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
        sMsg === '[object Event]'
      ) {
        return;
      }

      setGlobalError(sMsg);
    };

    const errorListener = (e: Event) => {
      // Resource load failures (<img onerror>, blocked <script>, <link>, <video>)
      // dispatch plain Events in capture phase with target !== window and must not crash the app.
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
        sMsg === '[object Event]'
      ) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      handleGlobalError(e.message || e.error || 'Unknown Error');
    };

    const rejectionListener = (e: PromiseRejectionEvent) => {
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
        normalizedReason.includes('firebase-app-check-token-is-invalid')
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
      window.removeEventListener('error', errorListener, true);
      window.removeEventListener('unhandledrejection', rejectionListener, true);
    };
  }, []);

  return { globalError, setGlobalError };
}
