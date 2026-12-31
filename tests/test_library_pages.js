// 서재 정적 페이지 빌더(scripts/build_library_pages.js) · /library/ 목록 · 옛 주소 리다이렉트 — BSL 2.0 이행 1단계.
// docs/bsl-2.0-plan.md §6 전환 기준 «CSV 실패를 테스트로 고정» 과 전역 §18(0건을 성공으로 넘기지 않는다)을 잠근다.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../scripts/build_library_pages.js');
const B = require('../public/assets/v2/core.js');

// ── 픽스처 public/ ──
const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'bsl-lib-'));
fs.mkdirSync(path.join(pub, 'library/reports'), { recursive: true });
fs.mkdirSync(path.join(pub, 'library/notes'), { recursive: true });
fs.writeFileSync(path.join(pub, 'sitemap.xml'),
  '<urlset><url><loc>https://brevislab.com/</loc></url><url><loc>https://brevislab.com/library/</loc></url>' +
  '<url><loc>https://brevislab.com/library/old.html</loc></url></urlset>');
fs.writeFileSync(path.join(pub, 'library/reports/r1.md'),
  '﻿---\ntitle: "원래 제목"\ncategory: 기술\ntags: [AI, "#칩"]\ndate: 2026-12-01\nabstract: 요약 하나\n---\n# 본문 H1\n\n본문 문단.\n\n' +
  '![그림](library/assets/r1-1.png) [외부](https://example.com/a) [앵커](#x) [루트](/about.html)\n');
fs.writeFileSync(path.join(pub, 'library/notes/n1.md'), '---\ntitle: 노트\ndate: 2026-11-01\n---\n노트 본문\n');
const CSV = 'id,유형,분류,발행일,제목,요약,태그,본문\n' +
  'r1,report,기술,2026-12-02,시트 제목,,,\n' +                                 // 본문 없음 → .md 본문을 쓴다
  '"2026-09-기후 변화",report,경제,2026-09-10,"기후 <b>변화</b>",요약,"ESG · 기후","## 소제목\n\n내용"\n' +
  'bad/id,report,경제,2026-09-11,나쁜 id,,,본문\n' +
  'empty,report,경제,2026-09-12,본문 없음,,,\n';

// ── 정상: 시트 + .md 병합 ──
let res = L.build(pub, CSV);
const ids = res.pages.map((p) => p.id);
assert.deepStrictEqual(ids, ['r1', 'n1', '2026-09-기후 변화'], '최신순, 쓸 수 없는 id · 본문 없는 글 제외: ' + ids);
assert(res.warnings.some((w) => w.includes('bad/id')), '쓸 수 없는 id 는 경고로 남긴다');
assert(res.warnings.some((w) => w.includes('본문이 없어 건너뜀: empty')), '본문 없는 글은 경고로 남긴다');
const r1 = res.out['library/r1.html'];
assert(r1.includes('<h1 class="read__title">시트 제목</h1>'), '같은 id 는 시트 우선');
assert(r1.includes('본문 문단.') && !r1.includes('본문 H1') && !r1.includes('abstract: 요약'), '.md 본문 · 선두 H1 · 프런트매터 제거');
assert(r1.includes('src="../library/assets/r1-1.png"'), '상대 그림 주소는 ../ 를 붙인다');
assert(r1.includes('href="https://example.com/a"') && r1.includes('href="#x"') && r1.includes('href="/about.html"'), '절대 · 앵커 · 루트 주소는 그대로');
assert(r1.includes('<link rel="canonical" href="https://brevislab.com/library/r1.html" />'), 'canonical 은 자기 주소');
assert(!/noindex/.test(r1) && r1.includes('../assets/analytics.js'), '검색 허용 · GA 태그');
assert(r1.indexOf('../assets/content/site.js') > 0 && r1.indexOf('../assets/content/site.js') < r1.indexOf('../assets/v2/visit.js'),
  '방문 비콘(콘솔 ④): site.js(VISITS_WEBAPP_URL) 다음에 visit.js');
assert(/assets\/content\/site\.js"><\/script>\s*<script src="\.\.\/assets\/v2\/visit\.js">/.test(fs.readFileSync(path.join(__dirname, '../public/library/index.html'), 'utf8')),
  '목록 /library/ 도 방문 비콘');
assert(r1.includes('투자 조언이 아닙니다'), '면책 문구');
const k = res.out['library/2026-09-기후 변화.html'];
assert(k && k.includes('기후 &#60;b&#62;변화&#60;/b&#62;'), '제목은 이스케이프한다');
assert(k.includes('<h2>소제목</h2>') && k.includes('href="./?tag=ESG"'), '시트 본문 렌더 · 태그는 목록 필터로');
assert(k.includes(L.pageUrl('2026-09-기후 변화')) && L.pageUrl('2026-09-기후 변화').includes('%EA%B8%B0'), '한글 id 는 주소에서 인코딩');
assert.deepStrictEqual(JSON.parse(res.out['library/pages.json']).ids, ids);
const sm = res.out['sitemap.xml'];
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
assert.strictEqual(locs.length, 2 + 3, '정적 2 + 글 3 (옛 글 주소는 다시 만든 것만): ' + locs);
assert(!locs.includes('https://brevislab.com/library/old.html'));
assert(sm.includes('<lastmod>2026-12-02</lastmod>'));
fs.mkdirSync(path.join(pub, 'x'), { recursive: true });

// ── 시트를 못 받음: .md 글만 + 경고 ──
res = L.build(pub, null);
assert.deepStrictEqual(res.pages.map((p) => p.id), ['r1', 'n1']);
assert(res.out['library/r1.html'].includes('원래 제목'));
assert(res.warnings.some((w) => w.includes('시트를 받지 못했다')));
// ── 시트 형식이 바뀜(id 열 없음): 경고 후 .md 글만 ──
res = L.build(pub, 'foo,bar\n1,2\n');
assert.strictEqual(res.pages.length, 2);
assert(res.warnings.some((w) => w.includes('시트를 읽지 못했다')));
// ── 0건은 경고 ──
const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'bsl-lib0-'));
fs.writeFileSync(path.join(empty, 'sitemap.xml'), '<urlset></urlset>');
res = L.build(empty, null);
assert.strictEqual(res.pages.length, 0);
assert(res.warnings.some((w) => w.includes('0개')), '만든 글 0개는 경고');

// ── 실제 저장소 .md 는 시트 없이도 전부 만들어진다 ──
const real = L.build('public', null);
const mdCount = ['reports', 'notes'].reduce((n, d) => n + fs.readdirSync('public/library/' + d).filter((f) => f.endsWith('.md')).length, 0);
assert.strictEqual(real.pages.length, mdCount);
for (const p of real.pages) assert(!/src="library\//.test(real.out['library/' + p.id + '.html']), p.id + ': 고치지 않은 상대 그림 주소');

// ── 홑 물결표는 범위 표시로 둔다(취소선은 ~~ 만), 주소 속 ~ 도 그대로 ──
assert.strictEqual(L.bodyHtml('6,000억~7,800억 ~~지움~~ https://a.com/~/x').trim(),
  '<p>6,000억~7,800억 <del>지움</del> <a href="https://a.com/~/x">https://a.com/~/x</a></p>');

// ── 목록 링크: 정적 페이지가 있으면 그쪽, 없으면 read.html ──
assert.strictEqual(B.readHref('a b', ['a b']), '../library/a%20b.html');
assert.strictEqual(B.readHref('a', null), '../read.html?r=a');
assert.strictEqual(B.readHref('a', ['b']), '../read.html?r=a');

// ── /library/ 목록 · 옛 주소 ──
const list = fs.readFileSync('public/library/index.html', 'utf8');
assert(!/noindex|v2-testbar/.test(list), '목록은 검색 허용 · 테스트 띠 없음');
assert(list.includes('<link rel="canonical" href="https://brevislab.com/library/" />') && list.includes('../assets/analytics.js'));
assert(/^<!DOCTYPE html>/.test(list), 'DOCTYPE 앞에 아무것도 두지 않는다');
const old = fs.readFileSync('public/library.html', 'utf8');
assert(old.includes('<meta http-equiv="refresh" content="0; url=library/" />') && old.includes('href="https://brevislab.com/library/"'));
const read = fs.readFileSync('public/read.html', 'utf8');
assert(/fetch\("library\/pages\.json"\)/.test(read) && /location\.replace\("library\/"/.test(read), 'read.html 은 정적 페이지가 있으면 넘긴다');
const lib = fs.readFileSync('public/assets/v2/library.js', 'utf8');
assert(lib.includes('B.readHref(it.id, pages)') && !lib.includes('../read.html?r='), '목록 링크는 readHref 하나로');

// ── 배포: inject 뒤 · 업로드 앞, 실패해도 배포 계속 ──
const wf = fs.readFileSync('.github/workflows/deploy-pages.yml', 'utf8');
const at = wf.indexOf('node scripts/build_library_pages.js public');
assert(at > wf.indexOf('inject_weekly_release_csv.py') && at < wf.indexOf('upload-pages-artifact'), '빌드 단계 위치');
assert(/name: Build library pages\n\s+continue-on-error: true/.test(wf));
const gi = fs.readFileSync('.gitignore', 'utf8');
assert(gi.includes('public/library/*.html') && gi.includes('!public/library/index.html') && gi.includes('public/library/pages.json'), '생성 파일은 커밋하지 않는다');

console.log('test_library_pages OK (' + real.pages.length + ' md pages)');
