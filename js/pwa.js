/* =============================================================================
 * pwa.js — Service Worker 註冊、安裝按鈕、新版本提示、離線狀態
 * ========================================================================== */
(function () {
  'use strict';

  const toast = (msg, action) => {
    const app = window.SwitchLab && window.SwitchLab.app;
    if (app && app.toast) return app.toast(msg, action);
    return null;
  };

  // ---------------------------------------------------------------------------
  // 1. Service Worker（需 HTTPS 或 localhost；file:// 直接開啟時會略過）
  // ---------------------------------------------------------------------------
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });

        const promptUpdate = (worker) => {
          toast('有新版本可用', {
            label: '立即更新',
            fn: () => worker.postMessage({ type: 'SKIP_WAITING' })
          });
        };

        if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', () => {
            if (nw.state === 'installed') {
              if (navigator.serviceWorker.controller) promptUpdate(nw);
              else toast('✅ 已可離線使用：下次沒有網路也能開啟');
            }
          });
        });

        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (refreshing) return;
          refreshing = true;
          location.reload();
        });

        // 每小時檢查一次更新（長時間開著的教室電腦）
        setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
      } catch (e) {
        console.warn('[PWA] Service Worker 註冊失敗：', e);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 2. 安裝按鈕（Chrome / Edge / Android 的 beforeinstallprompt）
  // ---------------------------------------------------------------------------
  const installBtn = document.getElementById('btn-install');
  let deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.classList.remove('hidden');
  });

  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (e) { /* ignore */ }
      deferredPrompt = null;
      installBtn.classList.add('hidden');
    });
  }

  window.addEventListener('appinstalled', () => {
    if (installBtn) installBtn.classList.add('hidden');
    toast('🎉 已安裝到裝置，可從主畫面直接開啟');
  });

  // ---------------------------------------------------------------------------
  // 3. iOS Safari：沒有安裝事件，首次造訪給一次「加入主畫面」提示
  // ---------------------------------------------------------------------------
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (isIOS && !standalone) {
    try {
      if (!localStorage.getItem('switchlab.iosHint')) {
        setTimeout(() => {
          toast('📲 iPhone / iPad：點 Safari 的「分享」→「加入主畫面」即可安裝離線使用');
          localStorage.setItem('switchlab.iosHint', '1');
        }, 6000);
      }
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------------
  // 4. 網路狀態
  // ---------------------------------------------------------------------------
  window.addEventListener('offline', () => toast('目前離線：已快取的內容仍可繼續使用'));
  window.addEventListener('online', () => toast('已恢復網路連線'));
})();
