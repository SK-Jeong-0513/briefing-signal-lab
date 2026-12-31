// BSL 2.0 메인(public/v2/) — 데이터 고르기와 «개발 중 안전장치»를 잠근다.
// 실행: node tests/test_v2_main.js  (저장소 루트)
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const B = require('../public/assets/v2/core.js');

const H = ['날짜', '분류', '제목', '한줄', '출처URL'];
const row = (d, c, t, u = '') => ({ 날짜: d, 분류: c, 제목: t, 한줄: '줄', 출처URL: u });
const kst = (s) => Date.parse(s + '+09:00');

// ── CSV ──
assert.deepStrictEqual(B.records('\uFEFF날짜,제목\r\n2026-12-31,"가, ""나""\n다"\r\n', ['날짜', '제목']),
  [{ 날짜: '2026-12-31', 제목: '가, "나"\n다' }]);
assert.throws(() => B.records('<!DOCTYPE html><html>오류</html>', H), /CSV 열 없음/, '오류 화면을 0건으로 삼키면 안 된다');

// ── 최근 회차 고르기 ──
const rows = [
  row('2026-12-30', '기술', '[마감] 어제 기술'),
  row('2026-12-30', '금융', '[마감] 어제 금융'),
  row('2026-12-31', '기술', '[장전] 장전 기술1', 'https://www.a.com/x'),
  row('2026-12-31', '기술', '[장전] 장전 기술2'),
  row('2026-12-31', '경제', '[장전] 장전 경제'),
  row('2027-01-02', '기술', '[장전] 미래 날짜'),
];
let r = B.pickRound(rows, kst('2026-12-31T11:00:00'));
assert.strictEqual(r.heading, '오늘의 시황');
assert.strictEqual(r.round, '12-31 07:00 장전 회차');
assert.deepStrictEqual(r.cards.map((c) => [c.cat, c.item && c.item.title]),
  [['기술', '장전 기술1'], ['금융', null], ['경제', '장전 경제']], '빠진 분야는 다른 회차로 채우지 않는다');

// 자정을 넘긴 새벽: UTC 로는 아직 전날이지만 KST 로는 새 날이다
r = B.pickRound(rows.slice(0, 2), kst('2026-12-31T00:05:00'));
assert.strictEqual(r.heading, '어제 마감 시황');
assert.strictEqual(r.round, '12-30 19:00 마감 회차');
assert.strictEqual(B.pickRound(rows.slice(0, 2), kst('2026-12-30T23:55:00')).heading, '오늘의 시황');
assert.strictEqual(B.pickRound(rows.slice(0, 2), kst('2027-01-03T09:00:00')).heading, '최근 시황', '이틀 넘게 밀리면 «어제» 가 아니다');
assert.strictEqual(B.pickRound([], Date.now()), null);

// 같은 날은 마감 > 장중 > 장전
r = B.pickRound([row('2026-12-30', '기술', '[장중] 중'), row('2026-12-30', '기술', '[마감] 끝'), row('2026-12-30', '기술', '[장전] 앞')], kst('2026-12-30T20:00:00'));
assert.strictEqual(r.cards[0].item.title, '끝');

// ── 출처 ──
assert.deepStrictEqual(B.sourceOf('https://www.newsis.com/view/1'), { href: 'https://www.newsis.com/view/1', host: 'newsis.com' });
['', 'javascript:alert(1)', '네이버', 'https://'].forEach((u) => assert.strictEqual(B.sourceOf(u), null, u));

// ── 주간: published 만, 최신 호의 최고 revision 만 ──
const wk = (k, rev, st, dom, type, t) => ({ issue_key: k, revision: rev, 상태: st, 분야: dom, 유형: type, 제목ko: t, 한줄ko: '', 출처URL: '' });
const w = B.latestWeekly([
  wk('2026-W52', '1', 'published', 'macro', 'signal', '지난 호'),
  wk('2026-W53', '1', 'published', 'macro', 'signal', '초판'),
  wk('2026-W53', '2', 'published', 'macro', 'signal', '개정 신호'),
  wk('2026-W53', '2', 'published', 'macro', 'headliner', '개정 헤드'),
  wk('2027-W01', '1', 'needs_review', 'macro', 'signal', '미공개'),
]);
assert.strictEqual(w.issue, '2026-W53');
assert.deepStrictEqual(w.items.map((i) => i.title), ['개정 신호', '개정 헤드']);
assert.strictEqual(B.leadOf(w, 'macro').title, '개정 헤드');
assert.strictEqual(B.leadOf(w, 'bio'), null);
assert.strictEqual(w.label, '2026년 53주 (12월 28일)');
assert.strictEqual(B.weekLabel('2027-W01'), '2027년 1주 (1월 4일)');
assert.strictEqual(B.latestWeekly([wk('2026-W53', '1', 'needs_review', 'macro', 'signal', 'x')]), null);

// ── 서재: 시트 우선, 노트 제외, 최신순 ──
assert.deepStrictEqual(B.latestReports(
  [{ id: 'a', title: '파일', date: '2026-12-01' }, { id: 'b', title: '새것', date: '2026-12-30' }],
  [{ id: 'a', title: '시트', date: '2026-12-01' }, { id: 'n', title: '노트', type: 'note', date: '2026-12-31' }], 2).map((x) => x.title), ['새것', '시트']);
assert.strictEqual(B.plain('**2027년 \\~ 전망**'), '2027년 ~ 전망');

// ── 시리즈: 휴장일이 달라도 날짜로 맞춘다 ──
const D = 86400;
const al = B.alignSeries({
  k: { name: 'K', t: [0, D, 2 * D, 5 * D], v: [1, 2, null, 4] },
  u: { name: 'U', t: [0, D, 3 * D, 6 * D], v: [10, 20, 30, 40] },
}, ['k', 'u'], 2);
assert.deepStrictEqual([al.t0, al.t1], [D, 6 * D]);
const at = B.valuesAt(al, 4.9 * D);
assert.strictEqual(at.date, '1970-01-06');
assert.deepStrictEqual(at.vals.map((x) => x.v), [4, 30], '그날 이후 값을 끌어오지 않는다');

// ── 분야 이름은 메일러 CATS 와 같아야 한다(선택이 prefSheet 로 저장된다) ──
const gs = fs.readFileSync('mailer/Code.gs', 'utf8');
const cats = vm.runInNewContext(gs.slice(gs.indexOf('const CATS = ['), gs.indexOf('const C = {')) + ';CATS');
const load = (f, n) => vm.runInNewContext(fs.readFileSync('public/assets/content/' + f, 'utf8') + ';' + n);
const pairs = (ds) => Array.from(ds, (d) => d.id + '=' + (d.label.ko || d.label));
assert.deepStrictEqual(pairs(load('tech.js', 'TECH_DOMAINS')), pairs(cats[0].domains));
assert.deepStrictEqual(pairs(load('finance.js', 'FINANCE_DOMAINS')), pairs(cats[1].domains));
assert.deepStrictEqual(pairs(cats[2].domains), ['macro=경제 매크로']);
const js = fs.readFileSync('public/assets/v2/main.js', 'utf8');
const core = fs.readFileSync('public/assets/v2/core.js', 'utf8');
assert(js.includes('{ id: "macro", label: { ko: "경제 매크로" } }'));

// ── 개발 중 안전장치: 검색 비노출 · 구독 미전송 · 방문 집계 미포함 ──
const html = fs.readFileSync('public/v2/index.html', 'utf8');
assert(/<meta name="robots" content="noindex, nofollow"/.test(html));
assert.strictEqual((html.match(/type="submit" disabled/g) || []).length, (html.match(/type="submit"/g) || []).length, '제출 버튼은 전부 비활성');
assert(!/assets\/analytics\.js|assets\/script\.js|v2\/visit\.js|v2\/subscribe\.js/.test(html), '미리보기는 GA · 방문 비콘 · 구독 전송을 싣지 않는다');
assert(!/formResponse|SUBSCRIBE_FORM|VISITS_WEBAPP_URL|bslTrack/.test(js + core));
assert(!fs.readFileSync('public/sitemap.xml', 'utf8').includes('/v2/'));

console.log('test_v2_main OK');
