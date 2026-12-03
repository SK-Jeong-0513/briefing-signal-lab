// 서재 병합 — library.json(.md) 항목을 관리자 콘솔에서 고친 시트 행이 덮을 때 .md 본문을 잃지 않는지.
//
// 배경(2026-12-03): 콘솔은 .md 항목을 시트 행(같은 id)으로 덮어 제목·요약을 고친다. .md 본문은
// 6만 자를 넘어 시트 셀(5만 자 한도)에 못 담으므로 그 행의 본문은 비어 있다. 병합이 시트 항목을
// 통째로 바꾸면 file 경로가 사라져 읽기 화면이 본문을 못 불러온다.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'script.js'), 'utf8');

function extract(name) {
  const start = SRC.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' 를 script.js 에서 찾지 못했습니다');
  let depth = 0, i = SRC.indexOf('{', start);
  for (let j = i; j < SRC.length; j++) {
    if (SRC[j] === '{') depth++;
    else if (SRC[j] === '}' && --depth === 0) return SRC.slice(start, j + 1);
  }
  throw new Error(name + ' 본문 파싱 실패');
}

function merged(jsonItems, sheetItems) {
  const ctx = vm.createContext({
    LIBRARY_SHEET_CSV: 'https://sheet.csv',
    parseLibSheet: () => sheetItems,
    fetch: (url) => Promise.resolve(url.indexOf('library.json') >= 0
      ? { json: () => Promise.resolve({ items: jsonItems }) }
      : { text: () => Promise.resolve('') }),
    Promise,
  });
  vm.runInContext(extract('fetchLibraryItems'), ctx);
  return ctx.fetchLibraryItems();
}

(async () => {
  const md = { id: 'r1', title: '원래 제목', abstract: '', date: '2026-12-03', file: 'library/reports/r1.md' };

  // 본문 없는 덮어쓰기 행 → 시트의 제목·요약 + .md 파일
  let out = await merged([md], [{ id: 'r1', title: '고친 제목', abstract: '새 요약', date: '2026-12-03', body: '' }]);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].title, '고친 제목');
  assert.strictEqual(out[0].abstract, '새 요약');
  assert.strictEqual(out[0].file, 'library/reports/r1.md');

  // 본문 있는 시트 행 → 시트 본문이 이긴다(기존 동작)
  out = await merged([md], [{ id: 'r1', title: 'T', date: '2026-12-03', body: '# 시트 본문' }]);
  assert.strictEqual(out[0].body, '# 시트 본문');
  assert.strictEqual(out[0].file, undefined);

  // 시트 전용 행과 .md 전용 항목은 둘 다 남고 최신순
  out = await merged([md], [{ id: 's1', title: 'S', date: '2026-12-04', body: 'x' }]);
  assert.strictEqual(out.map((x) => x.id).join(','), 's1,r1');

  console.log('ok test_library_merge');
})().catch((e) => { console.error(e); process.exit(1); });
