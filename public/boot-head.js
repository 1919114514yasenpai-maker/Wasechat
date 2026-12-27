(function () {
  var errRegex = /script error|resizeobserver|extension|cross-origin|unhandled rejection/i;

  function shouldIgnore(msg, filename) {
    var sMsg = String(msg || '');
    var sFilename = String(filename || '');
    if (errRegex.test(sMsg)) return true;
    if (sMsg === '[object Event]') return true;
    if (sMsg === 'Script error.') return true;
    if (sFilename.indexOf('chrome-extension') !== -1 || sFilename.indexOf('moz-extension') !== -1) return true;
    return false;
  }

  window.addEventListener(
    'error',
    function (e) {
      var msg = (e && e.message) || '';
      var filename = (e && e.filename) || '';
      if (shouldIgnore(msg, filename)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return true;
      }
    },
    true
  );

  window.addEventListener(
    'unhandledrejection',
    function (e) {
      var reason = (e && e.reason && (e.reason.message || e.reason)) || '';
      if (shouldIgnore(String(reason))) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return true;
      }
    },
    true
  );

  window.onerror = function (msg, src) {
    if (shouldIgnore(msg, src)) {
      return true;
    }
    return false;
  };

  try {
    var isStandalone =
      window.navigator.standalone === true ||
      (window.matchMedia &&
        (window.matchMedia('(display-mode: standalone)').matches ||
          window.matchMedia('(display-mode: fullscreen)').matches));
    if (isStandalone) {
      document.documentElement.classList.add('is-pwa-standalone');
    }
  } catch (e) {}

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then(function (registration) {
          setTimeout(function () {
            try {
              registration.update();
            } catch (e) {}
          }, 4000);
        })
        .catch(function () {});
    });
  }
})();
