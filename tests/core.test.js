'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../src/core.js');

test('formatYmd: Date 객체를 YYYYMMDD 형식으로 변환', () => {
  assert.equal(Core.formatYmd(new Date(2026, 0, 5)), '20260105');
  assert.equal(Core.formatYmd(new Date(2026, 11, 10)), '20261210');
});

test('extractPendingApiPage: API 응답 JSON에서 aprvDocId 목록과 페이지 정보 추출', () => {
  const sample = {
    docList: {
      content: [
        {
          aprvDocId: 1001,
          docTitle: 'A',
          docStatNm: '진행',
          shreOpninCnt: 2,
          aprvLine: [
            { aprvEmpNm: '홍길동', aprvStatCd: 'cmplt' },
            { aprvEmpNm: '김철수', aprvStatCd: 'ing' },
          ],
        },
        { aprvDocId: 1002, docTitle: 'B' },
        { aprvDocId: 1001, docTitle: 'Duplicate' },
        { aprvDocId: null },
      ],
      totalPages: 3,
      totalElements: 72,
    },
  };

  assert.deepEqual(Core.extractPendingApiPage(sample), {
    docs: [
      {
        id: 1001,
        title: 'A',
        status: '진행',
        commentCount: 2,
        aprvLine: [
          { name: '홍길동', stat: 'cmplt' },
          { name: '김철수', stat: 'ing' },
        ],
      },
      { id: 1002, title: 'B', status: '', commentCount: 0, aprvLine: [] },
    ],
    ids: [1001, 1002],
    totalPages: 3,
    totalElements: 72,
  });

  assert.deepEqual(Core.extractPendingApiPage(null), {
    docs: [],
    ids: [],
    totalPages: 1,
    totalElements: 0,
  });
});

test('getNavigationState: 중간/첫/마지막 문서 및 미포함 문서 동작', () => {
  const ordered = [300, 500, 400];

  assert.deepEqual(Core.getNavigationState(ordered, 500), {
    currentDocId: 500,
    currentIndex: 1,
    total: 3,
    prevId: 300,
    nextId: 400,
  });

  assert.deepEqual(Core.getNavigationState(ordered, 300), {
    currentDocId: 300,
    currentIndex: 0,
    total: 3,
    prevId: null,
    nextId: 500,
  });

  assert.deepEqual(Core.getNavigationState(ordered, 400), {
    currentDocId: 400,
    currentIndex: 2,
    total: 3,
    prevId: 500,
    nextId: null,
  });

  assert.equal(Core.getNavigationState(ordered, 999), null);
  assert.equal(Core.getNavigationState([], 300), null);
});

test('detectBoardKeyFromLnbItems: LNB selected 항목에서 대기/전체/공유 판별', () => {
  assert.equal(
    Core.detectBoardKeyFromLnbItems([
      { iconClasses: 'icon icon-lineIcon-lnb-wait', labelText: '대기' },
    ]),
    'pending'
  );
  assert.equal(Core.detectBoardKeyFromLnbItems([{ iconClasses: '', labelText: '  대기 ' }]), 'pending');
  assert.equal(Core.detectBoardKeyFromLnbItems([{ iconClasses: '', labelText: '전체' }]), 'all');
  assert.equal(
    Core.detectBoardKeyFromLnbItems([
      { iconClasses: 'icon icon-lineIcon-lnb-doc-share', labelText: '공유 문서' },
    ]),
    'share'
  );
  assert.equal(
    Core.detectBoardKeyFromLnbItems([
      { iconClasses: 'icon icon-lineIcon-lnb-progress', labelText: '진행' },
    ]),
    null
  );
  assert.equal(Core.detectBoardKeyFromLnbItems([]), null);
});
