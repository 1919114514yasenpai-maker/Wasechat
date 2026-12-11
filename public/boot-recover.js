(function () {
  var recoveredKey = 'wasechat_boot_recovered';
  async function repairAndReload(forceUi) {
    try {
      if ('caches' in window) {
        var keys = await window.caches.keys();
        await Promise.all(
          keys.map(function (k) {
            return window.caches.delete(k);
          })
        );
      }
    } catch (e) {}
    try {
      if ('serviceWorker' in navigator) {
        var regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map(function (r) {
            return r.update().catch(function () {});
          })
        );
      }
    } catch (e) {}
    if (!forceUi) {
      try {
        if (!sessionStorage.getItem(recoveredKey)) {
          sessionStorage.setItem(recoveredKey, '1');
          window.location.reload();
          return;
        }
      } catch (e) {}
    }
    var box = document.getElementById('boot-recover-box');
    if (box) box.style.display = 'block';
  }

  window.addEventListener(
    'error',
    function (ev) {
      var t = ev && ev.target;
      if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK')) {
        var src = t.src || t.href || '';
        if (src.indexOf('/assets/') !== -1 || src.indexOf('/src/') !== -1) {
          repairAndReload(false);
        }
      }
    },
    true
  );

  setTimeout(function () {
    if (document.querySelector('#root .boot-splash')) {
      repairAndReload(false);
    } else {
      try {
        sessionStorage.removeItem(recoveredKey);
      } catch (e) {}
    }
  }, 7000);

  document.addEventListener('click', function (ev) {
    if (ev.target && ev.target.id === 'boot-recover-btn') {
      try {
        sessionStorage.removeItem(recoveredKey);
      } catch (e) {}
      repairAndReload(true).then(function () {
        window.location.reload();
      });
    }
  });
})();
