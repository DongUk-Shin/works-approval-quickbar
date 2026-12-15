(() => {
  'use strict';

  const root = window.WorksShareNav;
  const STORAGE_KEY = root.CONFIG.storageKey;

  const versionEl = document.getElementById('version');
  const docCountEl = document.getElementById('docCount');
  const updatedAtEl = document.getElementById('updatedAt');
  const autoTitleToggle = document.getElementById('autoTitleToggle');
  const maxVisibleSelect = document.getElementById('maxVisibleSelect');
  const themeSelect = document.getElementById('themeSelect');
  const syncBtn = document.getElementById('syncBtn');
  const clearBtn = document.getElementById('clearBtn');
  const statusMsgEl = document.getElementById('statusMsg');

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

  function setStatus(text, isError = false) {
    statusMsgEl.textContent = text;
    statusMsgEl.classList.toggle('error', isError);
  }

  async function renderStatus() {
    const manifest = chrome.runtime.getManifest();
    if (manifest && manifest.version) {
      versionEl.textContent = `v${manifest.version}`;
    }

    const [data, autoTitle, maxVisibleDocs, theme] = await Promise.all([
      root.Storage.getPendingData(),
      root.Storage.getAutoTitleEnabled(),
      root.Storage.getMaxVisibleDocs(),
      root.Storage.getTheme(),
    ]);
    docCountEl.textContent = `${data.docs.length}건`;
    updatedAtEl.textContent = formatTime(data.updatedAt);
    autoTitleToggle.checked = autoTitle;
    maxVisibleSelect.value = String(maxVisibleDocs);
    themeSelect.value = theme;
    applyTheme(theme);
  }

  autoTitleToggle.addEventListener('change', async () => {
    await root.Storage.setAutoTitleEnabled(autoTitleToggle.checked);
    setStatus(autoTitleToggle.checked ? '탭 제목 자동 변경 켜짐' : '탭 제목 자동 변경 꺼짐');
  });

  maxVisibleSelect.addEventListener('change', async () => {
    const count = Number(maxVisibleSelect.value);
    await root.Storage.setMaxVisibleDocs(count);
  });

  themeSelect.addEventListener('change', async () => {
    const theme = themeSelect.value;
    applyTheme(theme);
    await root.Storage.setTheme(theme);
  });

  syncBtn.addEventListener('click', async () => {
    syncBtn.disabled = true;
    clearBtn.disabled = true;
    syncBtn.textContent = '동기화 중...';
    setStatus('');

    try {
      const docs = await root.Api.syncPendingIds('popup-manual');
      if (docs) {
        await renderStatus();
        setStatus(`동기화 완료 (${docs.length}건)`);
      } else {
        setStatus('동기화 실패 (로그인 상태를 확인해 주세요)', true);
      }
    } finally {
      syncBtn.disabled = false;
      clearBtn.disabled = false;
      syncBtn.textContent = '수동 동기화';
    }
  });

  clearBtn.addEventListener('click', async () => {
    await chrome.storage.local.remove(STORAGE_KEY);
    await renderStatus();
    setStatus('캐시를 초기화했습니다.');
  });

  renderStatus();
})();
