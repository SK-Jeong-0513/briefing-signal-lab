/* Google Analytics 4 (2026-12-31, BSL 2.0 계획 0주 — docs/bsl-2.0-plan.md).
 * 측정 ID 는 이 파일 한 곳에만 둔다. 모든 페이지 <head> 가 이 파일 한 줄만 부른다.
 * 퍼널 이벤트는 bslTrack(name, params) 로 보낸다 — GA 가 막혀도(차단기·오프라인) 조용히 무시되고
 * 사이트 동작에는 영향이 없다. 수집 항목이 바뀌면 privacy.html §1·§3 도 함께 고친다. */
(function () {
  var GA_ID = "G-QB479W2VY8";
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", GA_ID);
  window.bslTrack = function (name, params) {
    try { window.gtag("event", name, params || {}); } catch (e) { /* 분석 실패가 화면을 막지 않게 */ }
  };
  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
  document.head.appendChild(s);
})();
