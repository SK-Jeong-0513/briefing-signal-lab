// BSL 2.0 구독 폼(assets/v2/subscribe.js, 이행 2단계용) · 방문 비콘(assets/v2/visit.js, 이행 화면용).
// 실행: node tests/test_v2_subscribe.js  (저장소 루트)
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const S = require('../public/assets/v2/subscribe.js');

const site = vm.runInNewContext(fs.readFileSync('public/assets/content/site.js', 'utf8') + ';({SUBSCRIBE_FORM, VISITS_WEBAPP_URL})');
const CFG = site.SUBSCRIBE_FORM;

// ── 순수 함수 ──
assert(S.configured(CFG), '현행 site.js SUBSCRIBE_FORM 으로 켜진다');
assert(!S.configured(null) && !S.configured({ formId: 'x', emailEntry: 'e' }), '필수 값이 빠지면 켜지지 않는다');
assert.strictEqual(S.check('a@b.co', true), '');
assert.strictEqual(S.check('a@b', true), 'errEmail');
assert.strictEqual(S.check(' ', true), 'errEmail');
assert.strictEqual(S.check('a@b.co', false), 'errConsent');
assert.strictEqual(S.endpoint(CFG), 'https://docs.google.com/forms/d/e/' + CFG.formId + '/formResponse');
const want = [[CFG.emailEntry, 'a@b.co'], [CFG.consentEntry, CFG.consentValue || '동의합니다']];
if (CFG.keywordEntry) want.push([CFG.keywordEntry, '']);
assert.deepStrictEqual([...S.body(CFG, 'a@b.co')], want, '요청 본문은 이메일 · 동의(· 빈 키워드)만');
// 현행 script.js 와 같은 형식인지(한쪽만 바꾸면 깨진다)
const old = fs.readFileSync('public/assets/script.js', 'utf8');
assert(old.includes('body.append(SUBSCRIBE_FORM.emailEntry, email)') && old.includes('SUBSCRIBE_FORM.consentValue || "동의합니다"'));
assert(old.includes('var SUB_KEY = "' + S.KEY + '"'), '신청 기록 키가 현행과 같다');

// ── 화면 동작: 가짜 DOM ──
function el(extra) {
  const h = {};
  return Object.assign({ dataset: {}, textContent: '', addEventListener: (t, f) => { h[t] = f; }, fire: (t, e) => h[t](e) }, extra);
}
function run(cfg, { stored = '', fetchOk = true } = {}) {
  const input = el({ value: '' }), consent = el({ checked: false }), msg = el();
  const btn = el({ textContent: '받기', disabled: true });
  const form = el({ querySelector: (s) => ({ 'input[type="email"]': input, 'input[type="checkbox"]': consent, 'button[type="submit"]': btn, '[data-sub-msg]': msg })[s] });
  const hero = el();
  const calls = [], events = [], ls = { 'bsl-subscribed': stored };
  const win = {
    SUBSCRIBE_FORM: cfg, URLSearchParams, location: { pathname: '/' },
    bslTrack: (n, p) => events.push([n, p]),
    localStorage: { getItem: (k) => ls[k] || null, setItem: (k, v) => { ls[k] = v; } },
    fetch: (u, o) => { calls.push([u, o]); return fetchOk ? Promise.resolve({}) : Promise.reject(new Error('net')); },
    document: { querySelectorAll: (s) => (s === 'form[data-subscribe-form]' ? [form] : s === '[data-subscribe]' ? [hero] : []) },
  };
  win.window = win;
  vm.runInNewContext(fs.readFileSync('public/assets/v2/subscribe.js', 'utf8'), win);
  return { input, consent, msg, btn, form, hero, calls, events, ls };
}
const ev = () => ({ preventDefault() {} });
const tick = () => new Promise((r) => setTimeout(r, 0));

(async () => {
  // 미설정이면 버튼은 disabled 그대로, 전송 없음
  let t = run(null);
  assert.strictEqual(t.btn.disabled, true);

  // 설정됨: 버튼 켜짐, 검증 실패는 전송하지 않는다
  t = run(CFG);
  assert.strictEqual(t.btn.disabled, false);
  t.input.value = 'nope'; t.form.fire('submit', ev());
  assert.strictEqual(t.msg.textContent, S.MSG.errEmail); assert.strictEqual(t.calls.length, 0);
  t.input.value = ' a@b.co '; t.form.fire('submit', ev());
  assert.strictEqual(t.msg.textContent, S.MSG.errConsent); assert.strictEqual(t.calls.length, 0);
  // 정상 전송
  t.consent.checked = true; t.form.fire('submit', ev());
  t.form.fire('submit', ev());   // 전송 중 두 번째 클릭은 무시
  assert.strictEqual(t.calls.length, 1);
  assert.strictEqual(t.calls[0][0], S.endpoint(CFG));
  assert.strictEqual(t.calls[0][1].mode, 'no-cors');
  assert.strictEqual(t.calls[0][1].body.get(CFG.emailEntry), 'a@b.co', '앞뒤 공백 제거');
  await tick(); await tick();
  assert.strictEqual(t.msg.textContent, S.MSG.done);
  assert.strictEqual(t.ls['bsl-subscribed'], 'a@b.co');
  assert.strictEqual(JSON.stringify(t.events), JSON.stringify([['sign_up', { method: 'inline_form' }]]), '이메일은 GA 로 보내지 않는다');
  assert.strictEqual(t.btn.disabled, false);
  t.hero.fire('click');
  assert.strictEqual(JSON.stringify(t.events[1]), JSON.stringify(['subscribe_click', { page: '/' }]));

  // 전송 실패: 오류 문구, sign_up 없음, 다시 누를 수 있다
  t = run(CFG, { fetchOk: false });
  t.input.value = 'a@b.co'; t.consent.checked = true; t.form.fire('submit', ev());
  await tick(); await tick();
  assert.strictEqual(t.msg.textContent, S.MSG.errSend);
  assert.strictEqual(t.events.length, 0);
  assert.strictEqual(t.btn.disabled, false);

  // 이미 신청한 브라우저
  t = run(CFG, { stored: 'x@y.co' });
  assert.strictEqual(t.msg.textContent, S.MSG.already);

  // ── 방문 비콘 ──
  const beacon = (url, store = {}) => {
    const imgs = [];
    vm.runInNewContext(fs.readFileSync('public/assets/v2/visit.js', 'utf8'), {
      VISITS_WEBAPP_URL: url, location: { pathname: '/library/a b.html' }, document: { referrer: 'https://t.me/brevislab' },
      localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } },
      Image: function () { imgs.push(this); },
    });
    return { imgs, store };
  };
  let b = beacon(site.VISITS_WEBAPP_URL, { 'bsl-vid': 'abc' });
  assert.strictEqual(b.imgs.length, 1);
  const q = new URL(b.imgs[0].src);
  assert.strictEqual(q.origin + q.pathname, site.VISITS_WEBAPP_URL);
  assert.deepStrictEqual([q.searchParams.get('p'), q.searchParams.get('r'), q.searchParams.get('id')], ['/library/a b.html', 'https://t.me/brevislab', 'abc'],
    '현행 logVisit 과 같은 p · r · id (콘솔 ④ visitStats 가 읽는다)');
  b = beacon(site.VISITS_WEBAPP_URL);
  assert(b.store['bsl-vid'], '익명 ID 가 없으면 만든다');
  assert.strictEqual(beacon('').imgs.length, 0, 'URL 미설정이면 보내지 않는다');

  console.log('test_v2_subscribe OK');
})().catch((e) => { console.error(e); process.exit(1); });
