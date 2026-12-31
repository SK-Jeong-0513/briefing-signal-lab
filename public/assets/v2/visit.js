/* 방문 비콘 — BSL 2.0 이행 화면 전용(/library/ 목록 · 글 페이지). docs/bsl-2.0-plan.md §6
 * 현행 script.js logVisit 과 같은 요청 형식 · 같은 익명 ID 키(bsl-vid)를 써서 관리자 콘솔 ④ 방문 집계가 이어진다.
 * 미리보기(/v2/)에는 싣지 않는다(test_v2_main 이 잠근다). VISITS_WEBAPP_URL 은 assets/content/site.js.
 * 쿠키 없음 · PII 없음 · 실패는 무시. */
(function () {
  "use strict";
  if (typeof VISITS_WEBAPP_URL !== "string" || !VISITS_WEBAPP_URL) return;
  try {
    var id = localStorage.getItem("bsl-vid");
    if (!id) { id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem("bsl-vid", id); }
    new Image().src = VISITS_WEBAPP_URL +
      "?p=" + encodeURIComponent(location.pathname) +
      "&r=" + encodeURIComponent((document.referrer || "").slice(0, 120)) +
      "&id=" + encodeURIComponent(id) + "&t=" + Date.now();
  } catch (e) { /* 무시 */ }
})();
