(() => {
  'use strict';

  const root = (window.WorksShareNav = window.WorksShareNav || {});

  function isExtensionContextValid() {
    try {
      return Boolean(chrome && chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  async function getPendingData() {
    if (!isExtensionContextValid()) return { docs: [], ids: [], updatedAt: 0 };
    const { storageKey } = root.CONFIG;
    const result = await chrome.storage.local.get(storageKey);
    const data = result[storageKey];
    if (!data || typeof data !== 'object') {
      return { docs: [], ids: [], updatedAt: 0 };
    }

    const rawDocs = Array.isArray(data.docs)
      ? data.docs
      : Array.isArray(data.ids)
        ? data.ids.map((id) => ({ id, title: '' }))
        : [];
    const docs = root.Core.dedupeDocsInOrder(rawDocs);

    return {
      docs,
      ids: docs.map((d) => d.id),
      updatedAt: Number(data.updatedAt) || 0,
    };
  }

  async function savePendingDocs(rawDocs) {
    if (!isExtensionContextValid()) return false;
    const { Core, CONFIG } = root;
    const cleanDocs = Core.dedupeDocsInOrder(rawDocs);
    const existing = await getPendingData();

    const payload = {
      docs: cleanDocs,
      ids: cleanDocs.map((d) => d.id),
      updatedAt: Date.now(),
    };

    await chrome.storage.local.set({ [CONFIG.storageKey]: payload });
    const changed = !Core.docsEqual(existing.docs, cleanDocs);
    console.log(
      `[WorksShareNav][Storage] Saved pending docs (${cleanDocs.length} docs, changed=${changed})`
    );
    return changed;
  }

  const PREFS_KEY = 'pendingNavPrefs';
  const DEFAULT_DROPDOWN_WIDTH = 600;
  const DEFAULT_MAX_VISIBLE_DOCS = 10;
  const VALID_MAX_VISIBLE_DOCS = [10, 20, 30, 40, 50];
  const DEFAULT_THEME = 'system';
  const VALID_THEMES = ['system', 'light', 'dark'];

  async function getDropdownWidth() {
    if (!isExtensionContextValid()) return DEFAULT_DROPDOWN_WIDTH;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const width = Number(result[PREFS_KEY] && result[PREFS_KEY].dropdownWidth);
    return Number.isFinite(width) && width >= 260 ? Math.round(width) : DEFAULT_DROPDOWN_WIDTH;
  }

  async function saveDropdownWidth(width) {
    if (!isExtensionContextValid()) return;
    const rounded = Math.round(Number(width));
    if (!Number.isFinite(rounded) || rounded < 260) return;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const prev = result[PREFS_KEY] && typeof result[PREFS_KEY] === 'object' ? result[PREFS_KEY] : {};
    await chrome.storage.local.set({
      [PREFS_KEY]: { ...prev, dropdownWidth: rounded },
    });
    console.log('[WorksShareNav][Storage] Saved dropdown width:', rounded);
  }

  async function getAutoTitleEnabled() {
    if (!isExtensionContextValid()) return true;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const val = result[PREFS_KEY] && result[PREFS_KEY].autoTitle;
    return typeof val === 'boolean' ? val : true;
  }

  async function setAutoTitleEnabled(enabled) {
    if (!isExtensionContextValid()) return;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const prev = result[PREFS_KEY] && typeof result[PREFS_KEY] === 'object' ? result[PREFS_KEY] : {};
    await chrome.storage.local.set({
      [PREFS_KEY]: { ...prev, autoTitle: Boolean(enabled) },
    });
    console.log('[WorksShareNav][Storage] Saved autoTitle:', Boolean(enabled));
  }

  async function getMaxVisibleDocs() {
    if (!isExtensionContextValid()) return DEFAULT_MAX_VISIBLE_DOCS;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const val = Number(result[PREFS_KEY] && result[PREFS_KEY].maxVisibleDocs);
    return VALID_MAX_VISIBLE_DOCS.includes(val) ? val : DEFAULT_MAX_VISIBLE_DOCS;
  }

  async function setMaxVisibleDocs(count) {
    if (!isExtensionContextValid()) return;
    const num = Number(count);
    if (!VALID_MAX_VISIBLE_DOCS.includes(num)) return;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const prev = result[PREFS_KEY] && typeof result[PREFS_KEY] === 'object' ? result[PREFS_KEY] : {};
    await chrome.storage.local.set({
      [PREFS_KEY]: { ...prev, maxVisibleDocs: num },
    });
    console.log('[WorksShareNav][Storage] Saved maxVisibleDocs:', num);
  }

  async function getTheme() {
    if (!isExtensionContextValid()) return DEFAULT_THEME;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const val = result[PREFS_KEY] && result[PREFS_KEY].theme;
    return VALID_THEMES.includes(val) ? val : DEFAULT_THEME;
  }

  async function setTheme(theme) {
    if (!isExtensionContextValid()) return;
    if (!VALID_THEMES.includes(theme)) return;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const prev = result[PREFS_KEY] && typeof result[PREFS_KEY] === 'object' ? result[PREFS_KEY] : {};
    await chrome.storage.local.set({
      [PREFS_KEY]: { ...prev, theme },
    });
    console.log('[WorksShareNav][Storage] Saved theme:', theme);
  }

  root.Storage = {
    prefsKey: PREFS_KEY,
    isExtensionContextValid,
    getPendingData,
    savePendingDocs,
    getDropdownWidth,
    saveDropdownWidth,
    getAutoTitleEnabled,
    setAutoTitleEnabled,
    getMaxVisibleDocs,
    setMaxVisibleDocs,
    getTheme,
    setTheme,
  };
})();
