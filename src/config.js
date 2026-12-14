(() => {
  'use strict';

  const root = (window.WorksShareNav = window.WorksShareNav || {});

  root.CONFIG = {
    debug: true,
    storageKey: 'pendingNavData',

    api: {
      jwtTokenUrl: 'https://flow.worksmobile.com/apigw/auth-jwt/access-token',
      pendingListUrl: 'https://flow.worksmobile.com/apigw/wfs/-/approval/docbox/pending',
      jwtValuePathHeader: 'URL||/{t}/{c}/{e}',
      pageSize: 30,
      maxPages: 20,
      cacheTtlMs: 60 * 1000, // 60초 이내에는 캐시 우선 사용
    },

    // 대기(pending) / 공유(share) 목록 페이지 판별
    isPendingListPage(url) {
      return /^\/v\/approval\/docbox\/pending(?:\/|$)/.test(url.pathname);
    },

    isShareListPage(url) {
      return /^\/v\/approval\/docbox\/share(?:\/|$)/.test(url.pathname);
    },

    // 문서 상세 페이지 경로 판별 (/user/view/doc/{docId})
    isDetailPage(url) {
      return /^\/user\/view\/doc\/\d+(?:\/|$)/.test(url.pathname);
    },

    getDetailDocId(url) {
      const match = url.pathname.match(/^\/user\/view\/doc\/(\d+)(?:\/|$)/);
      return match ? Number(match[1]) : null;
    },

    buildDetailUrl(docId) {
      return `https://flow.worksmobile.com/user/view/doc/${docId}`;
    },

    // DOM 셀렉터 (상세 페이지 LNB 선택 감지용)
    selectors: {
      lnbRoot: 'div.flexible-nav-list.lnb-v2',
      lnbActiveItems: 'div.flexible-nav-list.lnb-v2 .flexible-nav-list-item.selected',
    },

    lnbDebounceMs: 150,
    urlPollIntervalMs: 400,
  };
})();
