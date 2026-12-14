(() => {
  'use strict';

  const root = (window.WorksShareNav = window.WorksShareNav || {});
  let lastHref = '';
  let pollTimer = null;

  function handleDocumentClick(event) {
    if (!root.Storage.isExtensionContextValid()) {
      teardown();
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const lnbItem = target.closest('div.flexible-nav-list.lnb-v2 .flexible-nav-list-item');
    if (!lnbItem) return;

    const hasWaitIcon = Boolean(lnbItem.querySelector('.icon-lineIcon-lnb-wait'));
    const labelText = (lnbItem.querySelector('span.ellipsis')?.textContent || '').trim();

    if (hasWaitIcon || labelText === '대기') {
      console.log('[WorksShareNav] LNB [대기] clicked -> syncing pending via API');
      setTimeout(() => {
        if (root.Storage.isExtensionContextValid()) {
          root.Api.syncPendingIds('lnb-pending-click');
        }
      }, 150);
    }
  }

  function teardown() {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    window.removeEventListener('popstate', syncWithLocation);
    window.removeEventListener('hashchange', syncWithLocation);
    document.removeEventListener('click', handleDocumentClick, true);
    root.Navigator.unmount();
  }

  function syncWithLocation() {
    if (!root.Storage.isExtensionContextValid()) {
      teardown();
      return;
    }

    const currentHref = window.location.href;
    if (currentHref === lastHref) return;
    lastHref = currentHref;

    const url = new URL(currentHref);

    if (root.CONFIG.isPendingListPage(url) || root.CONFIG.isShareListPage(url)) {
      const pageType = root.CONFIG.isPendingListPage(url) ? 'pending' : 'share';
      console.log(`[WorksShareNav] Active on [${pageType}] list page -> syncing pending via API:`, url.pathname);
      root.Navigator.mountDisabled();
      root.Api.syncPendingIds(`${pageType}-list-page`);
      return;
    }

    if (root.CONFIG.isDetailPage(url)) {
      console.log('[WorksShareNav] Active on detail page:', url.pathname);
      const docId = root.CONFIG.getDetailDocId(url);
      if (docId !== null) {
        root.Navigator.mount(docId);
      } else {
        root.Navigator.unmount();
      }
      return;
    }

    console.log('[WorksShareNav] Inactive on path:', url.pathname);
    root.Navigator.unmount();
  }

  function init() {
    console.log('[WorksShareNav] Content script initialized on:', window.location.href);
    syncWithLocation();

    window.addEventListener('popstate', syncWithLocation);
    window.addEventListener('hashchange', syncWithLocation);
    document.addEventListener('click', handleDocumentClick, true);

    // Content Script isolated world에서도 Nuxt SPA pushState 전환을 안정적으로 감지
    pollTimer = setInterval(syncWithLocation, root.CONFIG.urlPollIntervalMs);
  }

  init();
})();
