(function () {
  var recoveredKey = 'wasechat_boot_recovered';
  var repairing = false;
  async function repairAndReload(forceUi, unregisterSw) {
    if (repairing && !forceUi) return;
    repairing = true;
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
            return (unregisterSw ? r.unregister() : r.update()).catch(function () {});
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
    repairing = false;
  }

  var isUnloading = false;
  window.addEventListener('pagehide', function () {
    isUnloading = true;
  });

  window.addEventListener(
    'error',
    function (ev) {
      if (isUnloading || window.__waseChannelSwitching) return;
      var t = ev && ev.target;
      if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK')) {
        var src = t.src || t.href || '';
        if (src.indexOf('/assets/') !== -1 || src.indexOf('/src/') !== -1) {
          repairAndReload(false, true);
        }
      }
    },
    true
  );

  setTimeout(function () {
    if (document.querySelector('#root .boot-splash')) {
      var box = document.getElementById('boot-recover-box');
      if (box) box.style.display = 'block';
    } else {
      try {
        sessionStorage.removeItem(recoveredKey);
      } catch (e) {}
    }
  }, 12000);

  document.addEventListener('click', function (ev) {
    if (ev.target && ev.target.id === 'boot-recover-btn') {
      try {
        sessionStorage.removeItem(recoveredKey);
      } catch (e) {}
      repairAndReload(true, true).then(function () {
        window.location.reload();
      });
    }
  });
})();
