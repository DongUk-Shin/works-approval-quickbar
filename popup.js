(() => {
  'use strict';

  const root = window.WorksShareNav;

  const versionEl = document.getElementById('version');
  const docCountEl = document.getElementById('docCount');
  const updatedAtEl = document.getElementById('updatedAt');
  const autoTitleToggle = document.getElementById('autoTitleToggle');
  const detailedListToggle = document.getElementById('detailedListToggle');
  const themeSelect = document.getElementById('themeSelect');
  const syncBtn = document.getElementById('syncBtn');

  const darkMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

  function resolveTheme(theme) {
    if (theme === 'dark' || theme === 'light') return theme;
    return darkMediaQuery.matches ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    document.body.dataset.theme = resolveTheme(theme);
  }

  darkMediaQuery.addEventListener('change', () => {
    if (themeSelect.value === 'system') {
      applyTheme('system');
    }
  });

  function formatTime(timestamp) {
    if (!timestamp) return '없음';
    const d = new Date(timestamp);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  async function renderStatus() {
    const manifest = chrome.runtime.getManifest();
    if (manifest && manifest.version) {
      versionEl.textContent = `v${manifest.version}`;
    }

    const [data, autoTitle, detailedList, theme] = await Promise.all([
      root.Storage.getPendingData(),
      root.Storage.getAutoTitleEnabled(),
      root.Storage.getDetailedListEnabled(),
      root.Storage.getTheme(),
    ]);
    docCountEl.textContent = `${data.docs.length}건`;
    updatedAtEl.textContent = data.updatedAt ? `(${formatTime(data.updatedAt)})` : '';
    autoTitleToggle.checked = autoTitle;
    detailedListToggle.checked = detailedList;
    themeSelect.value = theme;
    applyTheme(theme);
  }

  autoTitleToggle.addEventListener('change', async () => {
    await root.Storage.setAutoTitleEnabled(autoTitleToggle.checked);
  });

  detailedListToggle.addEventListener('change', async () => {
    await root.Storage.setDetailedListEnabled(detailedListToggle.checked);
  });

  themeSelect.addEventListener('change', async () => {
    const theme = themeSelect.value;
    applyTheme(theme);
    await root.Storage.setTheme(theme);
  });

  syncBtn.addEventListener('click', async () => {
    syncBtn.disabled = true;
    syncBtn.classList.add('is-syncing');

    try {
      const docs = await root.Api.syncPendingIds('popup-manual');
      if (docs) {
        await renderStatus();
      }
    } finally {
      syncBtn.disabled = false;
      syncBtn.classList.remove('is-syncing');
    }
  });

  renderStatus();
})();
