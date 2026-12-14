((globalScope) => {
  'use strict';

  function dedupeInOrder(ids) {
    if (!Array.isArray(ids)) return [];
    const seen = new Set();
    const result = [];
    for (const raw of ids) {
      const id = Number(raw);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      if (seen.has(id)) continue;
      seen.add(id);
      result.push(id);
    }
    return result;
  }

  function dedupeDocsInOrder(docs) {
    if (!Array.isArray(docs)) return [];
    const seen = new Set();
    const result = [];
    for (const item of docs) {
      const id = Number(item && typeof item === 'object' ? item.id : item);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      if (seen.has(id)) continue;
      seen.add(id);
      const rawTitle = item && typeof item === 'object' ? item.title : '';
      const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
      result.push({ id, title });
    }
    return result;
  }

  function formatYmd(date) {
    const d = date instanceof Date ? date : new Date(date);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
  }

  function extractPendingApiPage(json) {
    const docList = json && typeof json === 'object' ? json.docList : null;
    const content = docList && Array.isArray(docList.content) ? docList.content : [];
    const docs = dedupeDocsInOrder(
      content.map((item) => ({
        id: item && item.aprvDocId,
        title: item && item.docTitle,
      }))
    );
    const ids = docs.map((d) => d.id);
    const totalPages = Math.max(1, Number(docList && docList.totalPages) || 1);
    const totalElements = Math.max(docs.length, Number(docList && docList.totalElements) || 0);
    return {
      docs,
      ids,
      totalPages,
      totalElements,
    };
  }

  function getNavigationState(orderedItems, currentDocId) {
    if (!Array.isArray(orderedItems) || orderedItems.length === 0) return null;
    const targetId = Number(currentDocId);
    if (!Number.isSafeInteger(targetId) || targetId <= 0) return null;

    const ids = orderedItems.map((item) => (item && typeof item === 'object' ? Number(item.id) : Number(item)));
    const currentIndex = ids.indexOf(targetId);
    if (currentIndex === -1) return null;

    return {
      currentDocId: targetId,
      currentIndex,
      total: ids.length,
      prevId: currentIndex > 0 ? ids[currentIndex - 1] : null,
      nextId: currentIndex < ids.length - 1 ? ids[currentIndex + 1] : null,
    };
  }

  /**
   * LNB의 .flexible-nav-list-item.selected 요소 정보 배열에서 대기/전체/공유 여부 판별
   * @param {Array<{ iconClasses?: string, labelText?: string }>} activeItems
   * @returns {'pending' | 'share' | null}
   */
  function detectBoardKeyFromLnbItems(activeItems) {
    if (!Array.isArray(activeItems)) return null;

    for (const item of activeItems) {
      const icons = String(item?.iconClasses || '');
      const label = String(item?.labelText || '').trim();

      if (
        icons.includes('icon-lineIcon-lnb-wait') ||
        label === '대기'
      ) {
        return 'pending';
      }
      if (label === '전체') {
        return 'all';
      }
      if (
        icons.includes('icon-lineIcon-lnb-doc-share') ||
        label === '공유 문서'
      ) {
        return 'share';
      }
    }

    return null;
  }

  function docsEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i].id !== b[i].id || a[i].title !== b[i].title) return false;
    }
    return true;
  }

  function arraysEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  const Core = {
    dedupeInOrder,
    dedupeDocsInOrder,
    formatYmd,
    extractPendingApiPage,
    getNavigationState,
    detectBoardKeyFromLnbItems,
    docsEqual,
    arraysEqual,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Core;
  }
  if (globalScope && typeof globalScope === 'object') {
    const root = (globalScope.WorksShareNav = globalScope.WorksShareNav || {});
    root.Core = Core;
  }
})(typeof window !== 'undefined' ? window : globalThis);
