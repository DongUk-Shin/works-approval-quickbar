(() => {
  'use strict';

  const root = (window.WorksShareNav = window.WorksShareNav || {});

  const HOST_ID = 'works-share-nav-host';
  const QUICKBAR_NAV_SESSION_KEY = 'worksQuickbarNavDocId';
  const QUICKBAR_KEEP_OPEN_SESSION_KEY = 'worksQuickbarKeepOpen';

  function markKeepDropdownOpen() {
    try {
      sessionStorage.setItem(QUICKBAR_KEEP_OPEN_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }

  function consumeKeepDropdownOpen() {
    try {
      const keep = sessionStorage.getItem(QUICKBAR_KEEP_OPEN_SESSION_KEY) === '1';
      if (keep) {
        sessionStorage.removeItem(QUICKBAR_KEEP_OPEN_SESSION_KEY);
      }
      return keep;
    } catch {
      return false;
    }
  }

  function markQuickbarNavigation(targetDocId) {
    try {
      sessionStorage.setItem(QUICKBAR_NAV_SESSION_KEY, String(targetDocId));
    } catch {
      // ignore storage errors
    }
  }

  function isQuickbarNavigated(docId) {
    try {
      return sessionStorage.getItem(QUICKBAR_NAV_SESSION_KEY) === String(docId);
    } catch {
      return false;
    }
  }

  function clearQuickbarNavigation() {
    try {
      sessionStorage.removeItem(QUICKBAR_NAV_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  }
  let mountToken = 0;
  let activeDocId = null;
  let activeMode = null; // 'detail' | 'disabled' | null
  let syncedDocId = null;
  let lastDetectedBoardKey = undefined;
  let lnbObserver = null;
  let lnbDebounceTimer = null;
  let lnbPollTimer = null;
  let titleObserver = null;
  let titlePollTimer = null;
  let autoTitleEnabled = true;
  let originalDocumentTitle = null;
  let storageListenerBound = false;
  let dropdownOpen = false;
  let dropdownWidth = 600;
  let dropdownHeight = null;
  let currentTheme = 'system';
  let detailedListEnabled = false;
  const darkMediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  function resolveEffectiveTheme(theme) {
    if (theme === 'dark' || theme === 'light') return theme;
    return darkMediaQuery && darkMediaQuery.matches ? 'dark' : 'light';
  }

  if (darkMediaQuery && typeof darkMediaQuery.addEventListener === 'function') {
    darkMediaQuery.addEventListener('change', () => {
      if (currentTheme !== 'system') return;
      lastRenderSignature = '';
      if (activeMode === 'detail' && activeDocId !== null) {
        renderForCurrentState(activeDocId, { allowApiSync: false });
      } else if (activeMode === 'disabled') {
        renderDisabledState();
      }
    });
  }
  let isResizing = false;
  let lastRenderSignature = '';
  let outsideClickHandler = null;
  let keydownHandler = null;

  function unbindDropdownGlobalListeners() {
    if (outsideClickHandler) {
      document.removeEventListener('click', outsideClickHandler, true);
      outsideClickHandler = null;
    }
    if (keydownHandler) {
      document.removeEventListener('keydown', keydownHandler, true);
      keydownHandler = null;
    }
  }

  function stopLnbWatchers() {
    if (lnbDebounceTimer !== null) {
      clearTimeout(lnbDebounceTimer);
      lnbDebounceTimer = null;
    }
    if (lnbPollTimer !== null) {
      clearInterval(lnbPollTimer);
      lnbPollTimer = null;
    }
    if (lnbObserver) {
      lnbObserver.disconnect();
      lnbObserver = null;
    }
  }

  function removeWidgetElement() {
    dropdownOpen = false;
    lastRenderSignature = '';
    unbindDropdownGlobalListeners();
    const existing = document.getElementById(HOST_ID);
    if (existing) {
      existing.remove();
      console.log('[WorksShareNav][Navigator] Removed widget element');
    }
  }

  function stopTitleSync() {
    if (titlePollTimer !== null) {
      clearInterval(titlePollTimer);
      titlePollTimer = null;
    }
    if (titleObserver) {
      titleObserver.disconnect();
      titleObserver = null;
    }
  }

  function readDocumentTitleFromDom() {
    const el = document.querySelector('.title-wrap.type2.row');
    if (!el) return '';
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    return text;
  }

  function applyDocumentTitleIfReady() {
    if (!autoTitleEnabled || activeMode !== 'detail' || activeDocId === null) return false;
    const title = readDocumentTitleFromDom();
    if (!title) return false;
    if (originalDocumentTitle === null) {
      originalDocumentTitle = document.title;
    }
    if (document.title !== title) {
      document.title = title;
      console.log('[WorksShareNav][Navigator] Updated document.title:', title);
    }
    return true;
  }

  function restoreOriginalTitle() {
    if (originalDocumentTitle !== null && document.title !== originalDocumentTitle) {
      document.title = originalDocumentTitle;
      console.log('[WorksShareNav][Navigator] Restored document.title:', originalDocumentTitle);
    }
  }

  function startTitleSync() {
    stopTitleSync();
    if (!autoTitleEnabled) return;
    applyDocumentTitleIfReady();

    const target = document.body || document.documentElement;
    if (target) {
      titleObserver = new MutationObserver(() => {
        applyDocumentTitleIfReady();
      });
      titleObserver.observe(target, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    // 느린 비동기 로딩 및 프레임워크의 document.title 덮어쓰기 방어 (최대 15초)
    let polls = 0;
    titlePollTimer = setInterval(() => {
      polls += 1;
      if (activeMode !== 'detail' || activeDocId === null || polls > 30) {
        clearInterval(titlePollTimer);
        titlePollTimer = null;
        return;
      }
      applyDocumentTitleIfReady();
    }, 500);
  }

  function unmount() {
    mountToken += 1;
    activeDocId = null;
    activeMode = null;
    syncedDocId = null;
    lastDetectedBoardKey = undefined;
    stopLnbWatchers();
    stopTitleSync();
    removeWidgetElement();
  }

  function detectBoardKeyFromDom() {
    const activeNodes = document.querySelectorAll(root.CONFIG.selectors.lnbActiveItems);
    const descriptors = [];
    for (const node of activeNodes) {
      const iconEl = node.querySelector('i.icon');
      const labelEl = node.querySelector('span.ellipsis');
      descriptors.push({
        iconClasses: iconEl ? iconEl.className : '',
        labelText: labelEl ? labelEl.textContent : '',
      });
    }
    const detected = root.Core.detectBoardKeyFromLnbItems(descriptors);
    console.log('[WorksShareNav][Navigator] LNB selected detection:', {
      selectedCount: descriptors.length,
      descriptors,
      detectedBoardKey: detected,
    });
    return detected;
  }

  function buildWidgetStyles(isInline) {
    const hostLayout = isInline
      ? `
        position: relative;
        display: inline-flex;
        align-items: center;
        align-self: center;
        margin-right: 10px;
        z-index: 1000;
      `
      : `
        position: absolute;
        top: 76px;
        right: 148px;
        z-index: 2147483647;
      `;

    return `
      :host {
        all: initial;
        ${hostLayout}
        font-family: "Pretendard", "Pretendard Variable", "Pretendard KR", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans KR", sans-serif;
      }

      .nav-wrapper {
        position: relative;
        display: inline-flex;
        align-items: center;
      }

      .nav-card {
        display: inline-flex;
        flex-direction: row;
        align-items: stretch;
        height: 40px;
        box-sizing: border-box;
        padding: 0;
        background: #ffffff;
        color: #222222;
        border: 1px solid #d8dde3;
        border-radius: 8px;
        overflow: hidden;
        user-select: none;
      }

      .nav-counter {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 42px;
        height: 100%;
        padding: 0;
        box-sizing: border-box;
        font-size: 12px;
        font-weight: 500;
        letter-spacing: -0.02em;
        white-space: nowrap;
        color: #222222;
        background: #ffffff;
      }

      .nav-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 42px;
        height: 100%;
        padding: 0;
        box-sizing: border-box;
        border: none;
        border-left: 1px solid #d8dde3;
        border-radius: 0;
        background: #ffffff;
        color: #222222;
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.12s ease;
      }

      .nav-btn.list-btn.is-open {
        background: #f1f5f9;
      }

      .nav-btn.arrow-btn {
        color: #333333;
      }

      .nav-btn.arrow-btn svg {
        width: 8px;
        height: 6px;
        fill: currentColor;
        display: block;
      }

      .nav-btn.list-btn svg {
        width: 13px;
        height: 10px;
        stroke: currentColor;
        stroke-width: 1.2;
        stroke-linecap: round;
        fill: none;
        display: block;
      }

      .nav-btn:hover:not(:disabled) {
        background: #f5f7fa;
      }

      .nav-btn:active:not(:disabled) {
        background: #ebeff5;
      }

      .nav-btn:disabled {
        color: #c5ccd4;
        cursor: not-allowed;
      }

      .nav-dropdown {
        position: absolute;
        top: calc(100% + 6px);
        right: 0;
        width: 600px;
        min-width: 260px;
        max-width: calc(100vw - 48px);
        max-height: calc(100vh - 80px);
        background: #ffffff;
        border: 1px solid #d8dde3;
        border-radius: 10px;
        box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);
        box-sizing: border-box;
        display: none;
        overflow: hidden;
        z-index: 2147483647;
      }

      .nav-dropdown.is-open {
        display: block;
      }

      .dropdown-scroll {
        max-height: 348px;
        overflow-y: auto;
        padding: 4px;
        box-sizing: border-box;
      }

      .dropdown-scroll::-webkit-scrollbar {
        width: 4px;
      }

      .dropdown-scroll::-webkit-scrollbar-track {
        background: transparent;
        margin: 4px 0;
      }

      .dropdown-scroll::-webkit-scrollbar-thumb {
        background: #cbd5e1;
        border-radius: 999px;
      }

      .dropdown-scroll::-webkit-scrollbar-thumb:hover {
        background: #94a3b8;
      }

      .dropdown-resize-handle {
        position: absolute;
        top: 0;
        left: 0;
        width: 12px;
        height: calc(100% - 20px);
        cursor: ew-resize;
        z-index: 2;
      }

      .dropdown-resize-handle-bottom {
        position: absolute;
        left: 20px;
        right: 0;
        bottom: 0;
        height: 12px;
        cursor: ns-resize;
        z-index: 2;
      }

      .dropdown-resize-handle-corner {
        position: absolute;
        left: 0;
        bottom: 0;
        width: 20px;
        height: 20px;
        cursor: nesw-resize;
        z-index: 3;
      }

      .dropdown-empty {
        padding: 18px 12px;
        text-align: center;
        font-size: 13px;
        color: #64748b;
      }

      .dropdown-item {
        display: flex;
        align-items: center;
        gap: 4px;
        width: 100%;
        height: 34px;
        padding: 0 6px 0 4px;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: #222222;
        font-family: inherit;
        font-size: 13px;
        text-align: left;
        text-decoration: none;
        cursor: pointer;
        box-sizing: border-box;
        transition: background-color 0.1s ease;
      }

      .dropdown-item:hover {
        background: #f5f7fa;
      }

      .dropdown-item.is-current {
        background: #eaf4ff;
        color: #118dff;
        font-weight: 600;
      }

      .dropdown-item.is-detailed {
        height: auto;
        padding: 7px 6px 7px 4px;
        align-items: flex-start;
      }

      .dropdown-content {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .dropdown-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        line-height: 16px;
        color: #64748b;
        font-weight: 400;
        overflow: hidden;
      }

      .meta-status {
        flex-shrink: 0;
        padding: 0 5px;
        border-radius: 4px;
        background: #f1f5f9;
        color: #475569;
        font-weight: 500;
      }

      .meta-comments {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
        min-width: 28px;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        color: #64748b;
      }

      .meta-comments svg {
        display: block;
        width: 11px;
        height: 11px;
        stroke: currentColor;
        stroke-width: 1.7;
        stroke-linecap: round;
        stroke-linejoin: round;
        fill: none;
        flex-shrink: 0;
        transform: translateY(-0.5px);
      }

      .meta-line {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 3px;
      }

      .meta-approver {
        display: inline-flex;
        align-items: center;
        padding: 0 5px;
        border-radius: 999px;
        font-size: 10.5px;
        line-height: 14px;
        white-space: nowrap;
        background: #eaf4ff;
        border: 1px solid #bfdbfe;
        color: #222222;
        font-weight: 500;
      }

      .meta-approver.is-done {
        background: #b8bec8;
        border-color: #b8bec8;
        color: #ffffff;
        font-weight: 500;
      }

      .nav-wrapper[data-theme="dark"] .dropdown-meta {
        color: #94a3b8;
      }

      .nav-wrapper[data-theme="dark"] .meta-status {
        background: #3a4456;
        color: #cbd5e1;
      }

      .nav-wrapper[data-theme="dark"] .meta-comments {
        color: #94a3b8;
      }

      .nav-wrapper[data-theme="dark"] .meta-approver {
        background: rgba(92, 200, 255, 0.16);
        border-color: rgba(92, 200, 255, 0.45);
        color: #f1f5f9;
      }

      .nav-wrapper[data-theme="dark"] .meta-approver.is-done {
        background: #4b5568;
        border-color: #4b5568;
        color: #cbd5e1;
      }

      .nav-wrapper[data-theme="dark"] .nav-card {
        background: #2b313c;
        border-color: #465063;
      }

      .nav-wrapper[data-theme="dark"] .nav-counter {
        background: #2b313c;
        color: #ffffff;
      }

      .nav-wrapper[data-theme="dark"] .nav-btn {
        background: #2b313c;
        border-left-color: #465063;
        color: #ffffff;
      }

      .nav-wrapper[data-theme="dark"] .nav-btn.arrow-btn {
        color: #ffffff;
      }

      .nav-wrapper[data-theme="dark"] .nav-btn.list-btn.is-open {
        background: #3c4556;
      }

      .nav-wrapper[data-theme="dark"] .nav-btn:hover:not(:disabled) {
        background: #353d4b;
      }

      .nav-wrapper[data-theme="dark"] .nav-btn:active:not(:disabled) {
        background: #3f4859;
      }

      .nav-wrapper[data-theme="dark"] .nav-btn:disabled {
        color: #657287;
      }

      .nav-wrapper[data-theme="dark"] .nav-dropdown {
        background: #2b313c;
        border-color: #465063;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
      }

      .nav-wrapper[data-theme="dark"] .dropdown-scroll::-webkit-scrollbar-thumb {
        background: #556075;
      }

      .nav-wrapper[data-theme="dark"] .dropdown-scroll::-webkit-scrollbar-thumb:hover {
        background: #707d92;
      }

      .nav-wrapper[data-theme="dark"] .dropdown-empty {
        color: #b0bac9;
      }

      .nav-wrapper[data-theme="dark"] .dropdown-item {
        color: #f1f5f9;
      }

      .nav-wrapper[data-theme="dark"] .dropdown-item:hover {
        background: #353d4b;
      }

      .nav-wrapper[data-theme="dark"] .dropdown-item.is-current {
        background: rgba(92, 200, 255, 0.16);
        color: #5cc8ff;
      }

      .dropdown-index {
        flex-shrink: 0;
        width: 18px;
        font-size: 12px;
        line-height: 20px;
        font-variant-numeric: tabular-nums;
        color: #94a3b8;
        text-align: center;
      }

      .dropdown-item.is-current .dropdown-index {
        color: #118dff;
      }

      .dropdown-title {
        flex: 1;
        min-width: 0;
        line-height: 20px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    `;
  }

  function computeRenderSignature(state, isInline) {
    const docsSig = state.docs.map((d) => `${d.id}:${d.title}`).join('|');
    return [
      isInline ? '1' : '0',
      state.currentDocId ?? '',
      state.currentIndex,
      state.total,
      state.prevId ?? '',
      state.nextId ?? '',
      state.found ? '1' : '0',
      state.allDisabled ? '1' : '0',
      dropdownWidth,
      docsSig,
    ].join('::');
  }

  function renderWidget(state) {
    const utilBox = document.querySelector('.util-item-box');
    const isInline = Boolean(utilBox && utilBox.parentElement);

    let host = document.getElementById(HOST_ID);
    const signature = computeRenderSignature(state, isInline);
    if (host && host.shadowRoot && signature === lastRenderSignature) {
      if (isInline && (host.parentElement !== utilBox.parentElement || host.nextElementSibling !== utilBox)) {
        utilBox.parentElement.insertBefore(host, utilBox);
      }
      return;
    }
    lastRenderSignature = signature;

    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
    }

    if (isInline) {
      if (host.parentElement !== utilBox.parentElement || host.nextElementSibling !== utilBox) {
        utilBox.parentElement.insertBefore(host, utilBox);
      }
    } else if (!host.parentElement) {
      (document.body || document.documentElement).appendChild(host);
    }

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';

    const style = document.createElement('style');
    style.textContent = buildWidgetStyles(isInline);

    const wrapper = document.createElement('div');
    wrapper.className = 'nav-wrapper';
    wrapper.dataset.theme = resolveEffectiveTheme(currentTheme);

    const card = document.createElement('div');
    card.className = 'nav-card';
    card.setAttribute('role', 'navigation');
    card.setAttribute('aria-label', '결재 문서 위아래 이동');

    const counter = document.createElement('div');
    counter.className = 'nav-counter';
    counter.textContent = state.found ? `${state.currentIndex + 1} / ${state.total}` : `- / ${state.total}`;
    counter.title = state.found
      ? `목록 ${state.total}건 중 ${state.currentIndex + 1}번째`
      : `목록(${state.total}건)에 아직 없는 문서입니다`;

    const listBtn = document.createElement('button');
    listBtn.type = 'button';
    listBtn.className = 'nav-btn list-btn';
    listBtn.innerHTML =
      '<svg viewBox="0 0 14 12" aria-hidden="true"><line x1="1" y1="2" x2="13" y2="2"/><line x1="1" y1="6" x2="13" y2="6"/><line x1="1" y1="10" x2="13" y2="10"/></svg>';
    listBtn.title = '대기 문서 목록 열기';
    listBtn.setAttribute('aria-label', '대기 문서 목록 열기');
    listBtn.setAttribute('aria-expanded', String(dropdownOpen));

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'nav-btn arrow-btn';
    prevBtn.innerHTML = '<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M5 0L10 6H0Z"/></svg>';
    prevBtn.title = !state.found
      ? '저장된 목록에 없는 문서입니다'
      : state.prevId !== null
        ? `위 문서로 이동 (${state.prevId})`
        : '첫 번째 문서입니다';
    prevBtn.setAttribute('aria-label', '위 문서로 이동');
    prevBtn.disabled = state.prevId === null;
    if (state.prevId !== null) {
      prevBtn.addEventListener('click', () => {
        console.log(`[WorksShareNav][Navigator] Navigate UP -> ${state.prevId}`);
        markQuickbarNavigation(state.prevId);
        window.location.replace(root.CONFIG.buildDetailUrl(state.prevId));
      });
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'nav-btn arrow-btn';
    nextBtn.innerHTML = '<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M0 0H10L5 6Z"/></svg>';
    nextBtn.title = !state.found
      ? '저장된 목록에 없는 문서입니다'
      : state.nextId !== null
        ? `아래 문서로 이동 (${state.nextId})`
        : '마지막 문서입니다';
    nextBtn.setAttribute('aria-label', '아래 문서로 이동');
    nextBtn.disabled = state.nextId === null;
    if (state.nextId !== null) {
      nextBtn.addEventListener('click', () => {
        console.log(`[WorksShareNav][Navigator] Navigate DOWN -> ${state.nextId}`);
        markQuickbarNavigation(state.nextId);
        window.location.replace(root.CONFIG.buildDetailUrl(state.nextId));
      });
    }

    const dropdown = document.createElement('div');
    dropdown.className = 'nav-dropdown';
    dropdown.setAttribute('role', 'menu');
    dropdown.style.width = `${dropdownWidth}px`;

    const resizeHandle = document.createElement('div');
    resizeHandle.className = 'dropdown-resize-handle';
    resizeHandle.title = '드래그하여 너비 조절';
    dropdown.appendChild(resizeHandle);

    const resizeHandleBottom = document.createElement('div');
    resizeHandleBottom.className = 'dropdown-resize-handle-bottom';
    resizeHandleBottom.title = '드래그하여 높이 조절';
    dropdown.appendChild(resizeHandleBottom);

    const resizeHandleCorner = document.createElement('div');
    resizeHandleCorner.className = 'dropdown-resize-handle-corner';
    resizeHandleCorner.title = '드래그하여 크기 조절';
    dropdown.appendChild(resizeHandleCorner);

    const scrollArea = document.createElement('div');
    scrollArea.className = 'dropdown-scroll';
    if (dropdownHeight === 'auto') {
      scrollArea.style.maxHeight = 'calc(100vh - 82px)';
    } else {
      const initialMaxHeight = dropdownHeight !== null ? dropdownHeight : 348;
      scrollArea.style.maxHeight = `min(${initialMaxHeight}px, calc(100vh - 82px))`;
    }
    dropdown.appendChild(scrollArea);

    function startResize(event, { resizeX = false, resizeY = false }) {
      event.preventDefault();
      event.stopPropagation();
      isResizing = true;
      const resizeClass =
        resizeX && resizeY ? 'is-resizing-xy' : resizeX ? 'is-resizing-x' : 'is-resizing-y';
      dropdown.classList.add(resizeClass);

      const startX = event.clientX;
      const startY = event.clientY;
      const rect = dropdown.getBoundingClientRect();
      const startWidth = rect.width;
      const startHeight = scrollArea.getBoundingClientRect().height;
      const maxWidth = Math.max(260, Math.min(1000, window.innerWidth - 48));
      const contentMaxHeight = scrollArea.scrollHeight;
      const viewportMaxHeight = Math.max(140, window.innerHeight - rect.top - 24);
      const maxHeight = Math.min(contentMaxHeight, viewportMaxHeight);
      const minHeight = Math.min(140, maxHeight);

      const onMouseMove = (moveEvent) => {
        if (resizeX) {
          const deltaX = startX - moveEvent.clientX;
          const nextWidth = Math.min(maxWidth, Math.max(260, Math.round(startWidth + deltaX)));
          dropdownWidth = nextWidth;
          dropdown.style.width = `${nextWidth}px`;
        }
        if (resizeY) {
          const deltaY = moveEvent.clientY - startY;
          const nextHeight = Math.min(maxHeight, Math.max(minHeight, Math.round(startHeight + deltaY)));
          dropdownHeight = nextHeight;
          scrollArea.style.maxHeight = `${nextHeight}px`;
        }
      };

      const onMouseUp = () => {
        document.removeEventListener('mousemove', onMouseMove, true);
        document.removeEventListener('mouseup', onMouseUp, true);
        dropdown.classList.remove(resizeClass);
        const savedHeight =
          resizeY && typeof dropdownHeight === 'number' && dropdownHeight >= contentMaxHeight - 2
            ? 'auto'
            : dropdownHeight;
        if (resizeY) {
          dropdownHeight = savedHeight;
          if (savedHeight === 'auto') {
            scrollArea.style.maxHeight = 'calc(100vh - 82px)';
          }
        }
        if (resizeX && resizeY) {
          root.Storage.saveDropdownSize(dropdownWidth, savedHeight);
        } else if (resizeX) {
          root.Storage.saveDropdownWidth(dropdownWidth);
        } else if (resizeY) {
          root.Storage.saveDropdownHeight(savedHeight);
        }
        setTimeout(() => {
          isResizing = false;
        }, 0);
      };

      document.addEventListener('mousemove', onMouseMove, true);
      document.addEventListener('mouseup', onMouseUp, true);
    }

    resizeHandle.addEventListener('mousedown', (event) => {
      startResize(event, { resizeX: true });
    });

    resizeHandleBottom.addEventListener('mousedown', (event) => {
      startResize(event, { resizeY: true });
    });

    resizeHandleCorner.addEventListener('mousedown', (event) => {
      startResize(event, { resizeX: true, resizeY: true });
    });

    if (state.docs.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'dropdown-empty';
      emptyEl.textContent = '표시할 대기 문서가 없습니다.';
      scrollArea.appendChild(emptyEl);
    } else {
      state.docs.forEach((doc, index) => {
        const docUrl = root.CONFIG.buildDetailUrl(doc.id);
        const itemLink = document.createElement('a');
        itemLink.href = docUrl;
        itemLink.className = 'dropdown-item';
        itemLink.setAttribute('role', 'menuitem');
        const displayTitle = doc.title || `문서 #${doc.id}`;
        itemLink.title = displayTitle;

        if (doc.id === state.currentDocId) {
          itemLink.classList.add('is-current');
        }

        const idxSpan = document.createElement('span');
        idxSpan.className = 'dropdown-index';
        idxSpan.textContent = String(index + 1);

        const titleSpan = document.createElement('span');
        titleSpan.className = 'dropdown-title';
        titleSpan.textContent = displayTitle;

        itemLink.appendChild(idxSpan);
        if (detailedListEnabled) {
          itemLink.classList.add('is-detailed');
          const contentCol = document.createElement('div');
          contentCol.className = 'dropdown-content';
          contentCol.appendChild(titleSpan);

          const metaRow = document.createElement('div');
          metaRow.className = 'dropdown-meta';

          if (doc.status) {
            const statusSpan = document.createElement('span');
            statusSpan.className = 'meta-status';
            statusSpan.textContent = doc.status;
            metaRow.appendChild(statusSpan);
          }

          const commentSpan = document.createElement('span');
          commentSpan.className = 'meta-comments';
          commentSpan.title = `의견 ${doc.commentCount || 0}건`;
          commentSpan.innerHTML =
            '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M14 7.5a5.5 5.5 0 0 1-8.2 4.8L2.5 13.5l1.1-3A5.5 5.5 0 1 1 14 7.5Z"/></svg>';
          const commentCountText = document.createElement('span');
          commentCountText.textContent = String(doc.commentCount || 0);
          commentSpan.appendChild(commentCountText);
          metaRow.appendChild(commentSpan);

          if (Array.isArray(doc.aprvLine) && doc.aprvLine.length > 0) {
            const lineSpan = document.createElement('span');
            lineSpan.className = 'meta-line';
            doc.aprvLine.forEach((step) => {
              const nameSpan = document.createElement('span');
              nameSpan.className = step.stat === 'cmplt' ? 'meta-approver is-done' : 'meta-approver';
              nameSpan.textContent = step.name;
              lineSpan.appendChild(nameSpan);
            });
            metaRow.appendChild(lineSpan);
          }

          contentCol.appendChild(metaRow);
          itemLink.appendChild(contentCol);
        } else {
          itemLink.appendChild(titleSpan);
        }

        itemLink.addEventListener('click', (event) => {
          // Ctrl/Cmd/Shift/Alt 클릭이나 보조 버튼 클릭은 브라우저 기본 동작(새 탭 열기 등)에 위임
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
            return;
          }

          event.preventDefault();
          dropdownOpen = false;
          unbindDropdownGlobalListeners();
          if (doc.id === state.currentDocId) {
            dropdown.classList.remove('is-open');
            listBtn.classList.remove('is-open');
            listBtn.setAttribute('aria-expanded', 'false');
            return;
          }
          console.log(`[WorksShareNav][Navigator] Navigate from list -> ${doc.id}`);
          markQuickbarNavigation(doc.id);
          markKeepDropdownOpen();
          window.location.replace(docUrl);
        });

        scrollArea.appendChild(itemLink);
      });
    }

    function setDropdownOpen(open) {
      dropdownOpen = open;
      dropdown.classList.toggle('is-open', open);
      listBtn.classList.toggle('is-open', open);
      listBtn.setAttribute('aria-expanded', String(open));
      unbindDropdownGlobalListeners();

      if (open) {
        const currentEl = scrollArea.querySelector('.dropdown-item.is-current');
        if (currentEl) {
          currentEl.scrollIntoView({ block: 'nearest' });
        }

        outsideClickHandler = (event) => {
          if (isResizing) return;
          const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
          if (!path.includes(host)) {
            setDropdownOpen(false);
          }
        };
        keydownHandler = (event) => {
          if (event.key === 'Escape') {
            setDropdownOpen(false);
          }
        };
        document.addEventListener('click', outsideClickHandler, true);
        document.addEventListener('keydown', keydownHandler, true);
      }
    }

    listBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      setDropdownOpen(!dropdownOpen);
    });

    if (dropdownOpen) {
      setDropdownOpen(true);
    }

    card.appendChild(counter);
    card.appendChild(listBtn);
    card.appendChild(prevBtn);
    card.appendChild(nextBtn);

    wrapper.appendChild(card);
    wrapper.appendChild(dropdown);

    shadow.appendChild(style);
    shadow.appendChild(wrapper);

    console.log('[WorksShareNav][Navigator] Widget mounted in DOM:', {
      hostId: HOST_ID,
      docsCount: state.docs.length,
      state: {
        currentDocId: state.currentDocId,
        currentIndex: state.currentIndex,
        total: state.total,
        prevId: state.prevId,
        nextId: state.nextId,
        found: state.found,
      },
    });
  }

  function ensureStorageListener() {
    if (storageListenerBound || !chrome?.storage?.onChanged) return;
    storageListenerBound = true;
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;

      if (changes[root.Storage.prefsKey]) {
        const nextPrefs = changes[root.Storage.prefsKey].newValue || {};
        const nextAutoTitle = typeof nextPrefs.autoTitle === 'boolean' ? nextPrefs.autoTitle : true;
        if (nextAutoTitle !== autoTitleEnabled) {
          autoTitleEnabled = nextAutoTitle;
          if (activeMode === 'detail' && activeDocId !== null) {
            if (autoTitleEnabled) {
              startTitleSync();
            } else {
              stopTitleSync();
              restoreOriginalTitle();
            }
          }
        }

        const nextTheme = ['system', 'light', 'dark'].includes(nextPrefs.theme)
          ? nextPrefs.theme
          : 'system';
        let shouldRerender = false;
        if (nextTheme !== currentTheme) {
          currentTheme = nextTheme;
          shouldRerender = true;
        }

        const nextDetailed = typeof nextPrefs.detailedList === 'boolean' ? nextPrefs.detailedList : false;
        if (nextDetailed !== detailedListEnabled) {
          detailedListEnabled = nextDetailed;
          shouldRerender = true;
        }

        if (shouldRerender) {
          lastRenderSignature = '';
          if (activeMode === 'detail' && activeDocId !== null) {
            renderForCurrentState(activeDocId, { allowApiSync: false });
          } else if (activeMode === 'disabled') {
            renderDisabledState();
          }
        }
      }

      if (!changes[root.CONFIG.storageKey]) return;
      if (activeMode === 'detail' && activeDocId !== null) {
        console.log('[WorksShareNav][Navigator] Storage updated -> refreshing widget for docId:', activeDocId);
        renderForCurrentState(activeDocId, { allowApiSync: false });
      } else if (activeMode === 'disabled') {
        console.log('[WorksShareNav][Navigator] Storage updated -> refreshing disabled widget');
        renderDisabledState();
      }
    });
  }

  function checkLnbAndRefresh() {
    if (activeDocId === null) return;
    const nextBoardKey = detectBoardKeyFromDom();
    if (nextBoardKey !== lastDetectedBoardKey) {
      console.log(
        `[WorksShareNav][Navigator] LNB selected board changed: ${lastDetectedBoardKey} -> ${nextBoardKey}`
      );
      renderForCurrentState(activeDocId, { allowApiSync: true });
    }
  }

  function startLnbWatchers() {
    stopLnbWatchers();
    const target = document.body || document.documentElement;
    if (target) {
      lnbObserver = new MutationObserver(() => {
        if (activeDocId === null) return;
        if (lnbDebounceTimer !== null) clearTimeout(lnbDebounceTimer);
        lnbDebounceTimer = setTimeout(() => {
          lnbDebounceTimer = null;
          checkLnbAndRefresh();
        }, root.CONFIG.lnbDebounceMs);
      });

      lnbObserver.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class'],
      });
    }

    let polls = 0;
    lnbPollTimer = setInterval(() => {
      polls += 1;
      if (activeDocId === null || polls > 20) {
        clearInterval(lnbPollTimer);
        lnbPollTimer = null;
        return;
      }
      checkLnbAndRefresh();
    }, 500);
  }

  function waitForPageHeader(timeoutMs = 3000) {
    if (document.querySelector('.util-item-box')) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (found) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        clearTimeout(timer);
        resolve(found);
      };

      const observer = new MutationObserver(() => {
        if (document.querySelector('.util-item-box')) {
          done(true);
        }
      });

      const target = document.body || document.documentElement;
      if (target) {
        observer.observe(target, { childList: true, subtree: true });
      }

      const timer = setTimeout(() => done(false), timeoutMs);
    });
  }

  async function renderForCurrentState(docId, { allowApiSync = true } = {}) {
    if (!root.Storage.isExtensionContextValid()) {
      unmount();
      return;
    }
    const token = ++mountToken;

    await waitForPageHeader();
    if (token !== mountToken) return;

    const lnbBoardKey = detectBoardKeyFromDom();
    lastDetectedBoardKey = lnbBoardKey;

    let pendingData = { docs: [], ids: [], updatedAt: 0 };
    try {
      const [data, savedWidth, savedHeight, savedTheme, savedDetailed] = await Promise.all([
        root.Storage.getPendingData(),
        root.Storage.getDropdownWidth(),
        root.Storage.getDropdownHeight(),
        root.Storage.getTheme(),
        root.Storage.getDetailedListEnabled(),
      ]);
      pendingData = data;
      dropdownWidth = savedWidth;
      dropdownHeight = savedHeight;
      currentTheme = savedTheme;
      detailedListEnabled = savedDetailed;
    } catch (err) {
      if (String(err && err.message).includes('Extension context invalidated')) {
        unmount();
        return;
      }
      console.warn('[WorksShareNav][Navigator] Failed to read storage:', err);
    }

    if (token !== mountToken) return;
    const currentUrl = new URL(window.location.href);
    if (!root.CONFIG.isDetailPage(currentUrl) || root.CONFIG.getDetailDocId(currentUrl) !== docId) {
      console.log('[WorksShareNav][Navigator] Route changed during mount; aborting');
      return;
    }

    const docs = pendingData.docs;
    const isActivePendingContext =
      lnbBoardKey === 'pending' || (lnbBoardKey === 'all' && isQuickbarNavigated(docId));
    const isNonPendingView = !isActivePendingContext;
    const navState = isNonPendingView ? null : root.Core.getNavigationState(docs, docId);

    const renderState = navState
      ? { ...navState, docs, boardKey: 'pending', found: true, allDisabled: false }
      : {
          currentDocId: isNonPendingView ? null : docId,
          currentIndex: -1,
          total: docs.length,
          prevId: null,
          nextId: null,
          docs,
          boardKey: 'pending',
          found: false,
          allDisabled: isNonPendingView,
        };

    console.log('[WorksShareNav][Navigator] Computed state:', {
      docId,
      lnbDetectedBoardKey: lnbBoardKey,
      totalDocs: docs.length,
      cacheAgeMs: pendingData.updatedAt ? Date.now() - pendingData.updatedAt : null,
      found: renderState.found,
      prevId: renderState.prevId,
      nextId: renderState.nextId,
    });

    renderWidget(renderState);

    const hasMissingTitles = docs.some((d) => !d.title);
    const isCacheExpired =
      !pendingData.updatedAt || Date.now() - pendingData.updatedAt > root.CONFIG.api.cacheTtlMs;
    const needsSync = docs.length === 0 || !navState || hasMissingTitles || isCacheExpired;

    if (allowApiSync && needsSync && syncedDocId !== docId) {
      syncedDocId = docId;
      const reason =
        docs.length === 0
          ? 'empty-cache'
          : !navState
            ? 'doc-not-in-cache'
            : hasMissingTitles
              ? 'missing-titles'
              : 'cache-expired';
      const freshDocs = await root.Api.syncPendingIds(reason);
      if (freshDocs && activeDocId === docId) {
        await renderForCurrentState(docId, { allowApiSync: false });
      }
    }
  }

  async function renderDisabledState() {
    if (!root.Storage.isExtensionContextValid()) {
      unmount();
      return;
    }
    const token = ++mountToken;

    await waitForPageHeader();
    if (token !== mountToken || activeMode !== 'disabled') return;

    let pendingData = { docs: [], ids: [], updatedAt: 0 };
    try {
      const [data, savedWidth, savedHeight, savedTheme, savedDetailed] = await Promise.all([
        root.Storage.getPendingData(),
        root.Storage.getDropdownWidth(),
        root.Storage.getDropdownHeight(),
        root.Storage.getTheme(),
        root.Storage.getDetailedListEnabled(),
      ]);
      pendingData = data;
      dropdownWidth = savedWidth;
      dropdownHeight = savedHeight;
      currentTheme = savedTheme;
      detailedListEnabled = savedDetailed;
    } catch (err) {
      if (String(err && err.message).includes('Extension context invalidated')) {
        unmount();
        return;
      }
      console.warn('[WorksShareNav][Navigator] Failed to read storage:', err);
    }

    if (token !== mountToken || activeMode !== 'disabled') return;

    renderWidget({
      currentDocId: null,
      currentIndex: -1,
      total: pendingData.docs.length,
      prevId: null,
      nextId: null,
      docs: pendingData.docs,
      boardKey: 'pending',
      found: false,
      allDisabled: true,
    });
  }

  async function mountDisabled() {
    clearQuickbarNavigation();
    stopLnbWatchers();
    stopTitleSync();
    activeMode = 'disabled';
    activeDocId = null;
    syncedDocId = null;
    dropdownOpen = false;
    ensureStorageListener();
    await renderDisabledState();
  }

  async function mount(docId) {
    activeMode = 'detail';
    activeDocId = docId;
    syncedDocId = null;
    dropdownOpen = consumeKeepDropdownOpen();
    originalDocumentTitle = null;
    ensureStorageListener();
    startLnbWatchers();
    autoTitleEnabled = await root.Storage.getAutoTitleEnabled();
    if (activeMode === 'detail' && activeDocId === docId && autoTitleEnabled) {
      startTitleSync();
    }
    console.log('[WorksShareNav][Navigator] Mounting for docId:', docId);
    await renderForCurrentState(docId, { allowApiSync: true });
  }

  root.Navigator = {
    mount,
    mountDisabled,
    unmount,
  };
})();
