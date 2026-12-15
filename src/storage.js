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

  async function getDropdownHeight() {
    if (!isExtensionContextValid()) return null;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const raw = result[PREFS_KEY] && result[PREFS_KEY].dropdownHeight;
    if (raw === 'auto') return 'auto';
    const height = Number(raw);
    return Number.isFinite(height) && height >= 140 ? Math.round(height) : null;
  }

  async function saveDropdownHeight(height) {
    if (!isExtensionContextValid()) return;
    const value = height === 'auto' ? 'auto' : Math.round(Number(height));
    if (value !== 'auto' && (!Number.isFinite(value) || value < 140)) return;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const prev = result[PREFS_KEY] && typeof result[PREFS_KEY] === 'object' ? result[PREFS_KEY] : {};
    await chrome.storage.local.set({
      [PREFS_KEY]: { ...prev, dropdownHeight: value },
    });
    console.log('[WorksShareNav][Storage] Saved dropdown height:', value);
  }

  async function saveDropdownSize(width, height) {
    if (!isExtensionContextValid()) return;
    const roundedW = Math.round(Number(width));
    const valueH = height === 'auto' ? 'auto' : Math.round(Number(height));
    const result = await chrome.storage.local.get(PREFS_KEY);
    const prev = result[PREFS_KEY] && typeof result[PREFS_KEY] === 'object' ? result[PREFS_KEY] : {};
    const next = { ...prev };
    if (Number.isFinite(roundedW) && roundedW >= 260) next.dropdownWidth = roundedW;
    if (valueH === 'auto' || (Number.isFinite(valueH) && valueH >= 140)) {
      next.dropdownHeight = valueH;
    }
    await chrome.storage.local.set({ [PREFS_KEY]: next });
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

  async function getDetailedListEnabled() {
    if (!isExtensionContextValid()) return false;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const val = result[PREFS_KEY] && result[PREFS_KEY].detailedList;
    return typeof val === 'boolean' ? val : false;
  }

  async function setDetailedListEnabled(enabled) {
    if (!isExtensionContextValid()) return;
    const result = await chrome.storage.local.get(PREFS_KEY);
    const prev = result[PREFS_KEY] && typeof result[PREFS_KEY] === 'object' ? result[PREFS_KEY] : {};
    await chrome.storage.local.set({
      [PREFS_KEY]: { ...prev, detailedList: Boolean(enabled) },
    });
    console.log('[WorksShareNav][Storage] Saved detailedList:', Boolean(enabled));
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
    getDropdownHeight,
    saveDropdownHeight,
    saveDropdownSize,
    getAutoTitleEnabled,
    setAutoTitleEnabled,
    getDetailedListEnabled,
    setDetailedListEnabled,
    getTheme,
    setTheme,
  };
})();
