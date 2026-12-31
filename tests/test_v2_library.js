// BSL 2.0 서재 자료실(public/v2/library.html) — 병합·필터·정렬·페이지·주소 상태를 잠근다.
// 실행: node tests/test_v2_library.js  (저장소 루트)
const assert = require('assert');
const fs = require('fs');
const B = require('../public/assets/v2/core.js');

// ── 병합: 시트 우선, 태그 정리, 마크다운 기호 제거 ──
const items = B.mergeLibrary(
  [{ id: 'a', title: '파일판', date: '2026-12-01', tags: ['#UAM', 'UAM'] }, { id: 'n', title: '노트', type: 'note', date: '2026-07-08', category: '' }],
  B.sheetReports([{ id: 'a', 제목: '**시트판**', 유형: 'Report', 분류: '경제', 발행일: '2026-12-02', 요약: '# **요약**\n둘째 줄##', 태그: 'AI, #UAM' }]));
assert.deepStrictEqual(items[0], { id: 'a', title: '시트판', type: 'report', category: '경제', date: '2026-12-02', abstract: '요약 둘째 줄', tags: ['AI', 'UAM'] });
assert.strictEqual(items.length, 2);
assert.strictEqual(items[1].type, 'note');

// ── 주소 상태: 왕복, 화이트리스트 ──
const def = B.libState('');
assert.deepStrictEqual([def.sort, def.dir, def.page], ['date', 'desc', 1]);
assert.strictEqual(B.libQuery(def), '', '기본 상태는 주소를 더럽히지 않는다');
const u = '?q=AI+%26+%EB%B0%98%EB%8F%84%EC%B2%B4&cat=%EA%B8%B0%EC%88%A0&sort=title&dir=desc&page=2';
assert.strictEqual(B.libQuery(B.libState(u)), u);
assert.strictEqual(B.libState('?sort=constructor&dir=x&page=-3').sort, 'date');
assert.strictEqual(B.libState('?sort=title').dir, 'asc');
assert.strictEqual(B.libState('?page=-3').page, 1);

// ── 필터 → 정렬 → 페이지 ──
const many = Array.from({ length: 32 }, (_, i) => ({ id: 'x' + i, title: (i % 2 ? '나' : '가') + i, type: 'report', category: i % 4 ? '기술' : '', date: '2026-01-' + String(i + 1).padStart(2, '0'), abstract: i === 5 ? 'HBM 요약' : '', tags: i < 3 ? ['AI'] : [] }));
const view = (s) => B.libView(many, B.libState(s));
let v = view('');
assert.deepStrictEqual([v.rows.length, v.pages, v.from, v.count, v.total], [15, 3, 0, 32, 32]);
v = view('?page=3');
assert.deepStrictEqual([v.rows.length, v.from], [2, 30]);
assert.strictEqual(view('?page=99').page, 3, '범위를 넘으면 마지막 페이지');
v = view('?tag=AI&page=3');
assert.deepStrictEqual([v.count, v.total, v.page], [3, 32, 1]);
assert.strictEqual(view('?q=hbm').rows[0].id, 'x5', '대소문자 무시, 요약도 검색');
assert.strictEqual(view('?q=%EC%97%86%EB%8A%94%EB%A7%90').count, 0);
for (const dir of ['asc', 'desc']) {
  const last = view('?sort=cat&page=3&dir=' + dir).rows;
  assert(last.every((r) => r.category === ''), '빈 분류는 방향과 무관하게 뒤로: ' + dir);
}
assert.deepStrictEqual(B.facet(items, (i) => i.tags), [{ v: 'AI', n: 1 }, { v: 'UAM', n: 1 }]);

// ── 실제 library.json 이 그대로 들어간다 ──
const real = JSON.parse(fs.readFileSync('public/assets/data/library.json', 'utf8')).items;
const merged = B.mergeLibrary(real, []);
assert.strictEqual(merged.length, real.length);
assert(merged.every((i) => !/\*\*|^#/.test(i.title + i.abstract) && i.tags.every((t) => t[0] !== '#')));

// ── 개발 중 안전장치 ──
const html = fs.readFileSync('public/v2/library.html', 'utf8');
assert(/<meta name="robots" content="noindex, nofollow"/.test(html));
assert(!/assets\/analytics\.js|assets\/script\.js/.test(html));

console.log('test_v2_library OK');
