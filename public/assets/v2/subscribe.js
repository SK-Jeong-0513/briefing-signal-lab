/* BSL 2.0 구독 폼 — 이행 2단계(메인)용. docs/bsl-2.0-plan.md §6
 * 기존 엔드포인트(구글 폼 formResponse, 이메일만)로 보낸다. 요청 형식은 현행 script.js initSubscribe 와 같다 — 바꾸면 둘 다.
 * form[data-subscribe-form] 에만 붙는다. 미리보기(/v2/)는 이 파일을 싣지 않는다(test_v2_main 이 잠근다).
 * 마크업의 제출 버튼은 disabled 로 두고, SUBSCRIBE_FORM 이 설정돼 있을 때만 여기서 켠다. */
(function (root) {
  "use strict";
  var KEY = "bsl-subscribed";          // script.js SUB_KEY 와 같다(옛 화면에서 신청한 브라우저도 «이미 신청» 으로 본다)
  var RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var MSG = {
    sending: "신청 중…",
    done: "구독 신청이 접수됐습니다. 다음 브리핑부터 받아보실 수 있습니다.",
    already: "이미 이 브라우저에서 구독을 신청하셨습니다.",
    errEmail: "이메일 주소를 확인해 주세요.",
    errConsent: "수신 동의가 필요합니다.",
    errSend: "신청에 실패했습니다. 잠시 후 다시 시도해 주세요.",
  };
  function configured(cfg) {
    return !!(cfg && typeof cfg === "object" && cfg.formId && cfg.emailEntry && cfg.consentEntry);
  }
  function check(email, consent) {
    if (!RE.test(email)) return "errEmail";
    if (!consent) return "errConsent";
    return "";
  }
  function body(cfg, email) {
    var b = new URLSearchParams();
    b.append(cfg.emailEntry, email);
    b.append(cfg.consentEntry, cfg.consentValue || "동의합니다");
    if (cfg.keywordEntry) b.append(cfg.keywordEntry, "");
    return b;
  }
  function endpoint(cfg) { return "https://docs.google.com/forms/d/e/" + cfg.formId + "/formResponse"; }
  var api = { KEY: KEY, MSG: MSG, configured: configured, check: check, body: body, endpoint: endpoint };
  if (typeof module === "object" && module.exports) { module.exports = api; return; }

  var cfg = typeof SUBSCRIBE_FORM === "object" ? SUBSCRIBE_FORM : null;
  if (!configured(cfg)) return;   // 미설정 → 버튼은 disabled 그대로
  var track = function (n, p) { if (root.bslTrack) root.bslTrack(n, p); };
  var stored = function () { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };

  root.document.querySelectorAll("[data-subscribe]").forEach(function (a) {
    a.addEventListener("click", function () { track("subscribe_click", { page: location.pathname }); });
  });
  root.document.querySelectorAll("form[data-subscribe-form]").forEach(function (f) {
    var input = f.querySelector('input[type="email"]');
    var consent = f.querySelector('input[type="checkbox"]');
    var btn = f.querySelector('button[type="submit"]');
    var msg = f.querySelector("[data-sub-msg]");
    var label = btn.textContent, busy = false;
    var say = function (k, err) { msg.textContent = k ? MSG[k] : ""; msg.dataset.err = err ? "1" : ""; };
    btn.disabled = false;
    if (stored()) say("already", false);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy) return;
      var email = (input.value || "").trim();
      var bad = check(email, consent.checked);
      if (bad) { say(bad, true); return; }
      busy = true; btn.disabled = true; btn.textContent = MSG.sending; say("", false);
      fetch(endpoint(cfg), { method: "POST", mode: "no-cors", body: body(cfg, email) })
        .then(function () {
          try { localStorage.setItem(KEY, email); } catch (x) { /* 무시 */ }
          say("done", false);
          input.value = "";
          track("sign_up", { method: "inline_form" });
        })
        .catch(function () { say("errSend", true); })
        .then(function () { busy = false; btn.disabled = false; btn.textContent = label; });
    });
  });
})(typeof window !== "undefined" ? window : this);
