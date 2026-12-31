// BSL 2.0 대시보드 «시장 개요»(public/v2/dashboard.html) — 등락 계산·표기·실데이터 키를 잠근다.
// 실행: node tests/test_v2_dashboard.js  (저장소 루트)
const assert = require('assert');
const fs = require('fs');
const B = require('../public/assets/v2/core.js');

const D = 86400;
const ser = (unit, v) => ({ name: 'x', unit, t: v.map((_, i) => 1767225600 + i * D), v });

// ── 전일 대비: 지수는 %, 금리는 bp, 빈 값은 건너뛴다 ──
let q = B.quote({ a: ser('pt', [100, null, 110]) }, 'a');
assert.strictEqual(q.v, 110);
assert.strictEqual(q.chg, 10);
assert.strictEqual(q.chgUnit, '%');
assert.deepStrictEqual(q.spark, [100, 110]);
q = B.quote({ r: ser('%', [4.85, 5.07]) }, 'r');
assert.strictEqual(q.chgUnit, 'bp');
assert.strictEqual(q.chg, 22);
assert.strictEqual(B.quote({ r: ser('%p', [-1.4, -1.382]) }, 'r').chg, 1.8);
assert.strictEqual(B.quote({}, 'none'), null, '없는 키는 null(0 으로 채우지 않는다)');
assert.strictEqual(B.quote({ a: ser('pt', [1]) }, 'a'), null, '값 1개로는 등락을 못 낸다');
assert.strictEqual(B.quote({ a: ser('pt', Array.from({ length: 90 }, (_, i) => i + 1)) }, 'a').spark.length, 60);

// ── 외국인 순매수: 최근 거래일 값과 20거래일 합계 ──
const f = B.flowSum({ f: ser('억원', Array.from({ length: 25 }, (_, i) => i - 10)) }, 'f', 20);
assert.deepStrictEqual([f.v, f.days, f.sum], [14, 20, 90]);
assert.strictEqual(B.flowSum({ f: ser('억원', [5, -2]) }, 'f', 20).days, 2, '20일이 안 되면 실제 일수');

// ── 표기 ──
assert.strictEqual(B.fmtVal(5177.8, 'pt'), '5,177.80');
assert.strictEqual(B.fmtVal(49962.51, 'pt'), '49,963');
assert.strictEqual(B.fmtVal(3521.6, '$'), '$3,521.60');
assert.strictEqual(B.fmtVal(5.07, '%'), '5.07%');
assert.strictEqual(B.fmtVal(-1.382, '%p'), '-1.38%p');
assert.strictEqual(B.fmtVal(-2482, '억원'), '-2,482억원');
assert.strictEqual(B.fmtVal(12345, '억원'), '+12,345억원');
assert.strictEqual(B.fmtVal(112.63, 'ADR'), '112.6');
assert.strictEqual(B.fmtVal(41, '종목'), '41종목');
assert.strictEqual(B.fmtVal(1334.8, '원'), '1,334.8원');
assert.strictEqual(B.ASSETS[0], 'usdkrw');
assert(/health\(s\)/.test(fs.readFileSync('public/assets/v2/dashboard.js', 'utf8')), '시장 체력 카드가 «준비 중»으로 돌아가면 안 된다');
assert.deepStrictEqual(B.fmtChg(1.234, '%'), { text: '▲ 1.23%', dir: 'up' }, '한국식: 상승은 up(빨강)');
assert.deepStrictEqual(B.fmtChg(-22, 'bp'), { text: '▼ 22.0bp', dir: 'down' });
assert.strictEqual(B.fmtChg(0.001, '%').dir, 'flat');
assert.strictEqual(B.fmtChg(null, '%').text, '—');
assert.strictEqual(B.asOf([{ date: '2026-12-29' }, null, { date: '2026-12-30' }]), '2026-12-30');

// ── 코스피 업종: 20거래일 · 52주 위치 · 정렬(null 은 뒤로, 키 화이트리스트) ──
const ks = { asOf: '2026-12-29', items: [
  { name: '화학', close: 110, flt: 1.5, hi: 120, lo: 100, w: 250, v: [...Array(20).fill(100), 110] },
  { name: '건설', close: 50, flt: -2, hi: 50, lo: 50, w: 3, v: [49, 50] },
  { name: '금융', close: 90, flt: null, hi: 100, lo: 80, w: 250, v: Array(30).fill(90) },
] };
const sr = B.sectorRows(ks);
assert.strictEqual(Math.round(sr[0].chg20 * 100) / 100, 10, '20거래일 전 종가 대비');
assert.strictEqual(sr[0].pos, 50, '52주 최저 0 ~ 최고 100');
assert.strictEqual(sr[1].chg20, null, '21개 미만이면 20거래일 등락을 내지 않는다');
assert.strictEqual(sr[1].pos, null, '최고 = 최저면 위치를 내지 않는다');
assert.deepStrictEqual(B.sortSectors(sr, 'flt', 'desc').map(r => r.name), ['화학', '건설', '금융'], 'null 은 뒤로');
assert.deepStrictEqual(B.sortSectors(sr, 'flt', 'asc').map(r => r.name), ['건설', '화학', '금융'], 'null 은 방향과 무관하게 뒤로');
assert.deepStrictEqual(B.sortSectors(sr, 'name', 'asc').map(r => r.name), ['건설', '금융', '화학']);
assert.deepStrictEqual(B.sortSectors(sr, 'evil', 'asc').map(r => r.name), ['화학', '건설', '금융'], '모르는 키는 기본 정렬(당일 내림)');
assert.deepStrictEqual(B.ksecState('?ks=pos&kd=asc'), { sort: 'pos', dir: 'asc' });
assert.deepStrictEqual(B.ksecState('?ks=close;drop&kd=x'), B.KSEC_DEFAULT);
assert.deepStrictEqual(B.sectorRows(null), [], '데이터 없음 → 빈 목록(화면이 «수집 실패»)');
assert(/sectorCard\(\)/.test(fs.readFileSync('public/assets/v2/dashboard.js', 'utf8')), '업종 카드가 «준비 중»으로 돌아가면 안 된다');

// ── 실제 dashboard.json 에 화면이 쓰는 키가 전부 있다 ──
const real = JSON.parse(fs.readFileSync('public/assets/data/dashboard.json', 'utf8')).series;
for (const k of [...B.TICKER, ...B.RATES, ...B.ASSETS]) assert(B.quote(real, k), '실데이터에 없음: ' + k);
assert.strictEqual(real[B.FLOW].unit, '억원', 'frgn_net 단위(2026-12-31 정정)');
assert(B.flowSum(real, B.FLOW, 20).days === 20);
// krsectors 는 2026-12-31 첫 Actions 실행 뒤부터 있다 — 있으면 21개 업종이 화면 계산을 통과해야 한다
const realKs = JSON.parse(fs.readFileSync('public/assets/data/dashboard.json', 'utf8')).krsectors;
if (realKs) {
  assert.strictEqual(B.sectorRows(realKs).length, 21, '코스피 업종 21개');
  assert(B.sectorRows(realKs).every(r => r.flt !== null && r.chg20 !== null && r.pos !== null));
}

// ── 개발 중 안전장치 · BSL §6 ──
const html = fs.readFileSync('public/v2/dashboard.html', 'utf8');
const js = fs.readFileSync('public/assets/v2/dashboard.js', 'utf8');
assert(/<meta name="robots" content="noindex, nofollow"/.test(html));
assert(!/assets\/analytics\.js|assets\/script\.js/.test(html));
assert(/정보 제공 목적이며 투자 조언이 아닙니다/.test(html));
const shown = html.replace(/<!--[\s\S]*?-->/g, '') + js.replace(/\/\*[\s\S]*?\*\//g, '');   // 주석은 화면에 안 나간다
assert(!/매수 추천|매도 추천|비중 확대|비중 축소|신호등/.test(shown));

console.log('test_v2_dashboard: ok');
