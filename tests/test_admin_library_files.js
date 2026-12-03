// 관리자 콘솔 ③ 서재 — ChartConvert 로 올린 .md 항목(library.json)도 목록에 나와 고칠 수 있는지.
//
// 배경(2026-12-03): 콘솔은 시트 '서재' 탭만 읽어, ChartConvert 로 공개한 리포트는 사이트에는
// 있는데 콘솔 목록에는 없었다(요약이 빠진 리포트를 고칠 길이 없었다).
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

// ── 서버: libraryList 가 시트 행 + library.json 항목을 함께 준다 ──
function serverList(fetchImpl) {
  const c = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ MARKET_ID: 'm' })[k] || null }) },
    Session: { getActiveUser: () => ({ getEmail: () => '' }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => ({
      getLastRow: () => 2, getLastColumn: () => 2,
      getRange: (r) => ({ getValues: () => (r === 1 ? [['id', '제목']] : [['s1', '시트 항목']]) }),
    }) }) },
    UrlFetchApp: { fetch: fetchImpl },
  });
  vm.runInContext(fs.readFileSync('admin/Code.gs', 'utf8'), c);
  return JSON.parse(vm.runInContext('JSON.stringify(libraryList())', c));
}

let seen = '';
let out = serverList((url) => { seen = url; return {
  getResponseCode: () => 200,
  getContentText: () => JSON.stringify({ items: [{ id: 'r1', title: 'MD', tags: ['a', 'b'], date: '2026-12-03', file: 'library/reports/r1.md' }] }),
}; });
assert(seen.indexOf('https://brevislab.com/assets/data/library.json') === 0, '기본 사이트 주소: ' + seen);
assert.strictEqual(out.rows.length, 1);
assert.strictEqual(out.files.length, 1);
assert.strictEqual(out.files[0].tags, 'a, b');
assert.strictEqual(out.files[0].abstract, '');
assert.strictEqual(out.filesError, '');

// 못 읽으면 빈 목록으로 조용히 넘어가지 않고 사유를 남긴다. 시트 목록은 그대로.
out = serverList(() => ({ getResponseCode: () => 404, getContentText: () => '' }));
assert.strictEqual(out.rows.length, 1);
assert.strictEqual(out.files.length, 0);
assert(/HTTP 404/.test(out.filesError), out.filesError);

// ── 클라이언트: 목록에 세 종류가 다 나오고 액션이 맞는지 ──
const html = fs.readFileSync('admin/index.html', 'utf8');
const js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const from = js.indexOf('// 목록 = 시트 행'), to = js.indexOf('var _libEditRow=null;');
assert(from > 0 && to > from, '서재 목록 블록을 못 찾음');

const el = {};
const ctx = vm.createContext({
  esc: (s) => String(s == null ? '' : s),
  fail: (e) => { throw e; },
  document: { getElementById: (id) => (el[id] = el[id] || { innerHTML: '' }) },
  call: () => ({ then: (fn) => { fn({
    rows: [
      { _row: 2, id: 'sheet-only', 발행일: '2026-10-01', 제목: '시트 전용' },
      { _row: 3, id: 'r-edited', 발행일: '2026-12-02', 제목: '고친 제목' },
    ],
    files: [
      { id: 'r-edited', date: '2026-12-02', title: '원래 제목' },
      { id: 'r-new', date: '2026-12-03', title: '오늘 리포트' },
    ],
    filesError: '',
  }); return { catch() {} }; } }),
});
vm.runInContext(js.slice(from, to), ctx);
vm.runInContext('loadLibrary()', ctx);
const table = el['l-list'].innerHTML;
const rows = table.split('<tr>').slice(2);              // [0]=앞부분, [1]=머리줄
assert.strictEqual(rows.length, 3, '시트 2행 + 시트에 없는 .md 1건 = 3줄(같은 id 는 한 줄)');
assert(/오늘 리포트/.test(rows[0]) && /libEditFile\('r-new'\)/.test(rows[0]), '최신 .md 가 맨 위 + 수정 버튼');
assert(!/삭제|되돌리기/.test(rows[0]), '.md 전용은 콘솔에서 지울 수 없다');
assert(/고친 제목/.test(rows[1]) && /\.md \+ 콘솔 수정/.test(rows[1]) && /되돌리기/.test(rows[1]));
assert(!/원래 제목/.test(table), '덮인 .md 원래 제목은 따로 나오지 않는다');
assert(/시트 전용/.test(rows[2]) && />삭제</.test(rows[2]));

console.log('ok test_admin_library_files');
