(() => {
  'use strict';

  const root = (window.WorksShareNav = window.WorksShareNav || {});
  let inflightSync = null;
  let isUnloading = false;

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('beforeunload', () => {
      isUnloading = true;
    });
    window.addEventListener('pagehide', () => {
      isUnloading = true;
    });
  }

  function buildPendingRequestBody(page, size) {
    const now = new Date();
    const oneYearAgo = new Date(now);
    oneYearAgo.setFullYear(now.getFullYear() - 1);

    return {
      companyId: '',
      categoryId: '',
      dfmId: '',
      dfmTpCd: '',
      docNo: '',
      period: '1y',
      searchEmpType: 'trgt',
      searchTargetType: 'EMP',
      cSrchType: 'SEARCH_WORKFLOW_T',
      cSrchKeyword: '',
      cSrchOrder: 'RECENCY',
      srchType: 'SEARCH_WORKFLOW_T',
      srchKeyword: '',
      srchOrder: 'RECENCY',
      startDt: root.Core.formatYmd(oneYearAgo),
      endDt: root.Core.formatYmd(now),
      searchEmpValue: '',
      searchEmpKeyword: '',
      empNm: '',
      deptNm: '',
      mobileYn: 'N',
      page,
      size,
      totalElements: 0,
      sortField: 'drftDt',
      sortOrder: 'DESC',
      compDfmKeyList: [],
      compDfmKeyValList: [],
      dfmSrchKeyword: '',
      includeDeptDocsYn: 'N',
      forwardReceivedYn: 'N',
    };
  }

  async function fetchJwtToken() {
    const res = await fetch(root.CONFIG.api.jwtTokenUrl, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      throw new Error(`JWT fetch failed: HTTP ${res.status}`);
    }
    const token = (await res.text()).trim();
    if (!token) {
      throw new Error('JWT fetch returned empty token');
    }
    return token;
  }

  async function fetchPendingPage(token, page, size) {
    const res = await fetch(root.CONFIG.api.pendingListUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/json',
        authorization: token,
        'jwt-value-path': root.CONFIG.api.jwtValuePathHeader,
      },
      body: JSON.stringify(buildPendingRequestBody(page, size)),
    });
    if (!res.ok) {
      throw new Error(`Pending list fetch failed (page ${page}): HTTP ${res.status}`);
    }
    const json = await res.json();
    return root.Core.extractPendingApiPage(json);
  }

  async function fetchAllPendingDocs() {
    const { pageSize, maxPages } = root.CONFIG.api;
    const token = await fetchJwtToken();

    const firstPage = await fetchPendingPage(token, 1, pageSize);
    const collected = [...firstPage.docs];
    const lastPage = Math.min(firstPage.totalPages, maxPages);

    for (let page = 2; page <= lastPage; page += 1) {
      const nextPage = await fetchPendingPage(token, page, pageSize);
      collected.push(...nextPage.docs);
    }

    const deduped = root.Core.dedupeDocsInOrder(collected);
    console.log(
      `[WorksShareNav][Api] Fetched pending list: ${deduped.length} docs across ${lastPage} page(s) (totalElements=${firstPage.totalElements})`
    );
    return deduped;
  }

  async function syncPendingIds(reason = 'manual') {
    if (!root.Storage.isExtensionContextValid()) return null;
    if (inflightSync) {
      console.log(`[WorksShareNav][Api] Reusing in-flight sync (${reason})`);
      return inflightSync;
    }

    console.log(`[WorksShareNav][Api] Syncing pending docs (${reason})...`);
    inflightSync = (async () => {
      try {
        const docs = await fetchAllPendingDocs();
        await root.Storage.savePendingDocs(docs);
        return docs;
      } catch (err) {
        if (
          isUnloading ||
          (err && err.name === 'AbortError') ||
          String(err && err.message).includes('Extension context invalidated')
        ) {
          return null;
        }
        console.debug(`[WorksShareNav][Api] Sync skipped (${reason}):`, err && err.message ? err.message : err);
        return null;
      } finally {
        inflightSync = null;
      }
    })();

    return inflightSync;
  }

  root.Api = {
    fetchAllPendingDocs,
    syncPendingIds,
  };
})();
