// Wasechat boot scripts (extracted from index.html / beta.html inline scripts
// for CSP 'unsafe-inline' removal, Issue #13).
// Loaded synchronously at the top of <head> in both pages, preserving the
// original execution order: error suppression, PWA standalone detection,
// Service Worker registration. The boot-recovery script intentionally stays
// inline in the HTML so it still runs even if this file fails to load.

(function() {
  var errRegex = /script error|resizeobserver|extension|cross-origin|unhandled rejection/i;
  
  function shouldIgnore(msg, filename) {
    var sMsg = String(msg || "");
    var sFilename = String(filename || "");
    if (errRegex.test(sMsg)) return true;
    if (sMsg === "[object Event]") return true;
    if (sMsg === "Script error.") return true;
    if (sFilename.indexOf("chrome-extension") !== -1 || sFilename.indexOf("moz-extension") !== -1) return true;
    return false;
  }

  // Intercept via capturing phase of event listeners to suppress error propagation
  window.addEventListener('error', function(e) {
    var msg = e.message || "";
    var filename = e.filename || "";
    if (shouldIgnore(msg, filename)) {
      // Silently suppress cross-origin/benign errors to avoid UI warning notifications
      e.stopImmediatePropagation();
      e.preventDefault();
      return true;
    }
  }, true);

  window.addEventListener('unhandledrejection', function(e) {
    var reason = e.reason && (e.reason.message || e.reason) || "";
    var sReason = String(reason);
    if (shouldIgnore(sReason)) {
      // Silently suppress cross-origin/benign promise rejection to avoid UI warning notifications
      e.stopImmediatePropagation();
      e.preventDefault();
      return true;
    }
  }, true);

  // Define legacy handler as fallback
  window.onerror = function(msg, src, line, col, err) {
    if (shouldIgnore(msg, src)) {
      return true;
    }
    return false;
  };
})();

(function() {
  try {
    var isStandalone = window.navigator.standalone === true ||
      (window.matchMedia && (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches
      ));
    if (isStandalone) {
      document.documentElement.classList.add('is-pwa-standalone');
    }
  } catch (e) {}
})();

// Service Worker Registration for PWA & Push Notifications
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        try { registration.update(); } catch (e) {}
      })
      .catch(() => {});
  });
}
