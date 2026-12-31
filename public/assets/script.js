/* Briefing Signal Lab — script.js
 * i18n(KO/EN) 토글 · 동적 렌더링 · 스파크라인 · 절제된 모션.
 * 의존: content.js (UI, BRIEFINGS, LINKS) · 서재/리포트는 library.json(manifest)
 */
(function () {
  "use strict";

  var lang = "ko";

  /* 점(.) 경로로 UI 객체 탐색 → {ko,en} 노드 반환 */
  function node(path) {
    return path.split(".").reduce(function (o, k) { return o && o[k]; }, UI);
  }
  function t(v) { return v && v[lang] != null ? v[lang] : ""; }

  /* 정적 텍스트/HTML i18n 적용 */
  function applyStaticI18n() {
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(node(el.getAttribute("data-i18n")));
    });
    document.querySelectorAll("[data-i18n-html]").forEach(function (el) {
      var v = node(el.getAttribute("data-i18n-html"));
      el.innerHTML = v && v[lang] != null ? v[lang] : "";
    });
  }

  /* 외부 링크 주입. LINKS 값이 비면 갈 곳 없는 버튼을 남기지 않고 감춘다
   * (유료 폼 준비 중 등). URL을 다시 넣으면 그대로 되살아난다. */
  function applyLinks() {
    document.querySelectorAll("[data-link]").forEach(function (el) {
      var url = LINKS[el.getAttribute("data-link")];
      el.hidden = !url;
      if (url) el.setAttribute("href", url);
      else el.removeAttribute("href");   // 숨긴 버튼이 탭 이동으로 잡히지 않게
    });
  }
  /* 버튼이 전부 감춰진 액션 줄은 컨테이너까지 감춘다(빈 여백만 남는 것 방지). */
  function hideEmptyActions() {
    document.querySelectorAll(".cta__actions").forEach(function (box) {
      var visible = Array.prototype.filter.call(box.children, function (el) { return !el.hidden; });
      box.hidden = !visible.length;
    });
  }

  /* ── 사이트 내 구독 폼 ─────────────────────────────────────────────
   * 구독 전용 Google Form에 직접 POST해 새 탭 이동을 없앤다.
   * Forms는 CORS 헤더를 안 주므로 no-cors로 보낸다 → 응답을 읽을 수 없어
   * 성공은 낙관적으로 표시하고, 실패 대비 폼 링크를 항상 남겨둔다.
   * 미설정(formId 빈 값)이면 폼을 숨기고 기존 외부 버튼만 노출한다. */
  var subForm = null;
  /* 같은 브라우저에서 반복 신청하면 시트에 중복 행이 쌓인다.
   * 발송은 메일러가 이메일 기준으로 dedup하므로 메일이 두 번 가지는 않지만,
   * 구독자 수 집계가 부풀고 사용자도 신청이 됐는지 알 수 없다.
   * 기기·브라우저를 넘는 완전한 차단은 서버가 없으면 불가능하므로,
   * 실제로 발생하는 경우(같은 사람이 다시 눌러봄)만 막는다. */
  var SUB_KEY = "bsl-subscribed";
  function subStored() { try { return localStorage.getItem(SUB_KEY) || ""; } catch (e) { return ""; } }
  function subStore(v) { try { v ? localStorage.setItem(SUB_KEY, v) : localStorage.removeItem(SUB_KEY); } catch (e) {} }
  /* 신청 완료 화면: 입력줄을 감추고 안내 + '다른 주소로' 버튼을 보인다. */
  function subDoneView(msgKey) {
    subForm.querySelector(".sub__row").hidden = true;
    subForm.querySelector(".sub__consent").hidden = true;
    subForm.querySelector(".sub__again").hidden = false;
    subMsg(msgKey, false);
  }
  function subResetView() {
    subStore("");
    subForm.querySelector(".sub__row").hidden = false;
    subForm.querySelector(".sub__consent").hidden = false;
    subForm.querySelector(".sub__again").hidden = true;
    var btn = subForm.querySelector(".sub__submit");
    btn.dataset.busy = "";
    subMsg("", false);
    subText();
    subForm.querySelector(".sub__email").focus({ preventScroll: true });
  }
  function subConfigured() {
    return typeof SUBSCRIBE_FORM === "object" && SUBSCRIBE_FORM &&
      !!SUBSCRIBE_FORM.formId && !!SUBSCRIBE_FORM.emailEntry && !!SUBSCRIBE_FORM.consentEntry;
  }
  function subText() {
    if (!subForm) return;
    subForm.querySelector(".sub__email").placeholder = t(node("cta.emailPlaceholder"));
    subForm.querySelector(".sub__consent span").textContent = t(node("cta.consent"));
    subForm.querySelector(".sub__again").textContent = t(node("cta.again"));
    var btn = subForm.querySelector(".sub__submit");
    if (btn.dataset.busy !== "1") btn.textContent = t(node("cta.submit"));
  }
  function subMsg(key, isErr) {
    var el = subForm.querySelector(".sub__msg");
    el.textContent = key ? t(node("cta." + key)) : "";
    el.dataset.err = isErr ? "1" : "";
  }
  /* 무료 구독 버튼(nav·히어로)을 인라인 폼으로 보낸다.
   * 폼은 index.html에만 있으므로 다른 페이지에서는 index.html#subscribe로 넘긴다.
   * 미설정이면 손대지 않아 기존 외부 폼 링크가 그대로 남는다(폴백). */
  function wireSubscribeLinks(hasForm) {
    document.querySelectorAll('[data-link="freeForm"]').forEach(function (el) {
      if (el.hidden) return;
      el.removeAttribute("target");
      el.removeAttribute("rel");
      // 퍼널 계측: 구독 버튼 클릭 → (폼) sign_up. GA 는 assets/analytics.js.
      el.addEventListener("click", function () {
        if (window.bslTrack) window.bslTrack("subscribe_click", { page: location.pathname });
      });
      if (!hasForm) { el.setAttribute("href", "index.html#subscribe"); return; }
      el.setAttribute("href", "#subscribe");
      el.addEventListener("click", function (e) {
        e.preventDefault();
        focusSubscribe();
      });
    });
  }
  function focusSubscribe() {
    if (!subForm || subForm.hidden) return;
    var input = subForm.querySelector(".sub__email");
    // 이미 신청을 마친 상태(입력줄 숨김)면 포커스할 대상이 없다.
    if (input && !subForm.querySelector(".sub__row").hidden) input.focus({ preventScroll: true });
    subForm.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function initSubscribe() {
    subForm = document.getElementById("subscribe");
    if (!subConfigured()) return;   // 미설정 → hidden 유지, 외부 버튼 폴백
    if (!subForm) { wireSubscribeLinks(false); return; }   // 폼 없는 페이지(랜딩 외)
    subForm.hidden = false;
    // 인라인 폼이 살아있으면 같은 자리의 '무료로 구독하기' 버튼은 중복이라 감춘다.
    // 유료 문의 버튼은 성격이 달라 유지.
    var actions = document.querySelector(".cta__actions");
    var freeBtn = actions && actions.querySelector('[data-link="freeForm"]');
    if (freeBtn) freeBtn.hidden = true;
    wireSubscribeLinks(true);
    subForm.querySelector(".sub__again").addEventListener("click", subResetView);
    subText();
    if (subStored()) subDoneView("already");   // 이 브라우저에서 이미 신청함
    // 다른 페이지에서 index.html#subscribe로 넘어온 경우
    if (location.hash === "#subscribe") setTimeout(focusSubscribe, 0);
    subForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = subForm.querySelector(".sub__submit");
      if (btn.dataset.busy === "1") return;
      var email = (subForm.querySelector(".sub__email").value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { subMsg("errEmail", true); return; }
      if (!subForm.querySelector('input[name="consent"]').checked) { subMsg("errConsent", true); return; }
      btn.dataset.busy = "1";
      btn.textContent = t(node("cta.sending"));
      subMsg("", false);
      var body = new URLSearchParams();
      body.append(SUBSCRIBE_FORM.emailEntry, email);
      body.append(SUBSCRIBE_FORM.consentEntry, SUBSCRIBE_FORM.consentValue || "동의합니다");
      if (SUBSCRIBE_FORM.keywordEntry) body.append(SUBSCRIBE_FORM.keywordEntry, "");
      fetch("https://docs.google.com/forms/d/e/" + SUBSCRIBE_FORM.formId + "/formResponse",
            { method: "POST", mode: "no-cors", body: body })
        .then(function () {
          subStore(email);
          subDoneView("done");
          if (window.bslTrack) window.bslTrack("sign_up", { method: "inline_form" });
        })
        .catch(function () {
          btn.dataset.busy = "";
          btn.textContent = t(node("cta.submit"));
          subMsg("errSend", true);
        });
    });
  }

  /* 스파크라인 path (values → viewBox 0..100 x 0..40) */
  function sparkPath(values) {
    if (!values || !values.length) return "";
    var max = Math.max.apply(null, values), min = Math.min.apply(null, values);
    var span = max - min || 1;
    var w = 100, h = 40, pad = 4;
    return values.map(function (v, i) {
      var x = (i / (values.length - 1)) * w;
      var y = h - pad - ((v - min) / span) * (h - pad * 2);
      return (i === 0 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1);
    }).join(" ");
  }

  function tickSvg() {
    return '<svg class="point__tick" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  }
  function markSvg(on) {
    return on
      ? '<svg class="mk mk--on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>'
      : '<svg class="mk mk--off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 12h14"/></svg>';
  }
  function discSvg() {
    return '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>';
  }

  /* WHAT 포인트 */
  function renderPoints() {
    var el = document.getElementById("points");
    if (!el) return;
    el.innerHTML = UI.what.points.map(function (p) {
      return '<li class="point">' + tickSvg() + "<span>" + t(p) + "</span></li>";
    }).join("");
  }

  /* 샘플 브리핑 카드 — 랜딩 티저: 카테고리별 대표 1건(최신) */
  function renderBriefings() {
    var host = document.getElementById("briefings");
    if (!host) return;
    var s = UI.samples;
    var reps = ["tech", "finance", "economy"].map(function (c) {
      return BRIEFINGS.filter(function (b) { return b.category === c; })[0];
    }).filter(Boolean);
    host.innerHTML = reps.map(function (b) {
      var summary = b.summary[lang].map(function (line) { return "<li>" + line + "</li>"; }).join("");
      var tags = b.tags.map(function (x) { return '<span class="tag">#' + x + "</span>"; }).join("");
      var srcNames = b.sources.map(function (x) { return x.name; }).join(" · ");
      var disc = b.disclaimer
        ? '<span class="disclaimer-inline">' +
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>' +
          (lang === "ko" ? "정보 제공 · 투자 조언 아님" : "Info only · not advice") + "</span>"
        : "";
      return (
        '<article class="card reveal">' +
          '<div class="card__top"><span class="chip">' + t(b.label) + '</span>' +
            '<span class="badge-sample">' + t(s.sampleBadge) + "</span></div>" +
          '<svg class="card__spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="' + sparkPath(b.spark) + '"/></svg>' +
          '<h3 class="card__title">' + b.title[lang] + "</h3>" +
          '<ul class="card__summary">' + summary + "</ul>" +
          disc +
          '<div class="card__meta">' + tags + "</div>" +
          '<p class="card__sources">' + t(s.sourcesLabel) + ": " + srcNames + "</p>" +
          // 자물쇠 배지였다(2026-08-18 교체). 전부 무료로 바뀌었는데 카드마다 잠금 아이콘이
          // 붙어 있으면 정반대 신호를 준다 — 메일 아이콘 + 구독 안내로 바꿨다.
          '<div class="card__note">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>' +
            t(s.deliveryLabel) + "</div>" +
        "</article>"
      );
    }).join("");
  }

  /* 무료/유료 비교 */
  function renderCompare() {
    var host = document.getElementById("compare");
    if (!host) return;
    var c = UI.compare;
    /* 무료는 받는 것을 전부 체크로, 유료는 로드맵 카드로 그레이 처리한다(2026-08-18).
       옛 2열 비교표는 잠긴 항목을 나열했고 '이메일 발송'을 유료 전용으로 적어 사실과도
       달랐다. 지금은 일일·주간·스페셜이 전부 무료 구독자에게 나간다. */
    var rows = c.rows.map(function (r) {
      return '<div class="plan__row">' + markSvg(true) + "<span>" + t(r.label) + "</span></div>";
    }).join("");
    var freeCta = LINKS.freeForm
      ? '<a class="btn btn--primary" href="' + LINKS.freeForm + '" target="_blank" rel="noopener">' +
        t(c.freeCta) + "</a>"
      : "";
    /* ⚠️ 유료 폼이 비어 있으면 **링크가 아닌** 비활성 표시로 그린다. 옛 결함이
       "유료 문의를 눌렀더니 브리핑과 무관한 컨설팅 설문이 열린다" 였으므로, 갈 곳이
       없을 때는 아예 이동할 수 없어야 한다(span 이라 탭 이동·클릭 대상이 아니다).
       나중에 LINKS.paidForm 에 URL 을 넣으면 그대로 진짜 버튼이 된다. */
    var paidCta = LINKS.paidForm
      ? '<a class="btn btn--ghost" href="' + LINKS.paidForm + '" target="_blank" rel="noopener">' +
        t(c.paidCta) + "</a>"
      : '<span class="btn btn--ghost plan__cta--soon" aria-disabled="true">' + t(c.paidCta) + "</span>";
    host.innerHTML =
      '<div class="plan">' +
        '<div class="plan__name">' + t(c.freeTitle) + "</div>" +
        '<div class="plan__price">' + t(c.freePrice) + "</div>" +
        '<div class="plan__list">' + rows + "</div>" +
        freeCta +
      "</div>" +
      '<div class="plan plan--soon">' +
        '<div class="plan__name">' + t(c.paidTitle) +
          '<span class="plan__badge">' + t(c.paidBadge) + "</span></div>" +
        '<div class="plan__price">' + t(c.paidPrice) + "</div>" +
        '<p class="plan__body">' + t(c.paidBody) + "</p>" +
        paidCta +
      "</div>";
  }

  /* ── 서재(Library): manifest 기반 목록 ─────────────────── */
  var libState = { items: [], filter: "all", loaded: false };

  function catLabel(cat) {
    var m = UI.libraryPage.cats[cat];
    return m ? t(m) : (cat || "");
  }
  function libCard(it) {
    var tags = (it.tags || []).map(function (x) { return '<span class="tag">#' + x + "</span>"; }).join("");
    var top = it.type === "note" ? ""
      : '<div class="lib-card__top"><span class="lib-card__cat">' + catLabel(it.category) +
        '</span><span class="lib-card__date">' + (it.date || "") + "</span></div>";
    return (
      '<a class="lib-card reveal is-in" href="read.html?r=' + encodeURIComponent(it.id) + '">' +
        top +
        '<h3 class="lib-card__title">' + it.title + "</h3>" +
        (it.abstract ? '<p class="lib-card__abstract">' + it.abstract + "</p>" : "") +
        (tags ? '<div class="card__meta">' + tags + "</div>" : "") +
        '<span class="lib__more">' + t(it.type === "note" ? UI.libraryPage.noteRead : UI.libraryPage.read) + "</span>" +
      "</a>"
    );
  }

  /* 랜딩 티저: 최근 리포트 3개 */
  function renderLibrary() {
    var host = document.getElementById("library-list");
    if (!host) return;
    var reports = libState.items.filter(function (x) { return x.type === "report"; }).slice(0, 3);
    host.innerHTML = reports.length ? reports.map(libCard).join("")
      : '<p class="section-sub">' + t(UI.library.empty) + "</p>";
  }

  /* 서재 캐러셀 — 3장 창을 고정하고 나머지는 옆으로 민다.
     항목이 늘수록 카드가 세로로 쌓여 페이지가 끝없이 길어지던 문제를 없앤다.

     위치는 스크롤이 진실이다. 별도 인덱스를 두면 리사이즈·스와이프·탭 이동으로
     실제 스크롤과 어긋나 버튼이 엉뚱하게 동작한다. scrollLeft 만 읽고 쓴다. */
  function mountRail(grid) {
    if (!grid || grid.parentElement.classList.contains("lib-rail")) return refreshRail(grid);
    if (!grid.querySelector(".lib-card")) return;   // 빈 상태 문구뿐이면 레일이 필요 없다

    var rail = document.createElement("div");
    rail.className = "lib-rail";
    grid.parentNode.insertBefore(rail, grid);
    rail.appendChild(grid);

    [["prev", "이전", "M15 5 L8 12 L15 19"], ["next", "다음", "M9 5 L16 12 L9 19"]].forEach(function (spec) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "lib-rail__nav lib-rail__nav--" + spec[0];
      b.setAttribute("aria-label", spec[1] + " 자료 보기");
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + spec[2] + '"/></svg>';
      b.addEventListener("click", function () {
        grid.scrollBy({ left: (spec[0] === "next" ? 1 : -1) * railStep(grid), behavior: "smooth" });
      });
      rail.appendChild(b);
    });

    grid.addEventListener("scroll", function () { refreshRail(grid); });
    window.addEventListener("resize", function () { refreshRail(grid); });
    refreshRail(grid);
  }

  /* 카드 1장 + 간격. 반응형으로 카드 폭이 바뀌므로 매번 실측한다. */
  function railStep(grid) {
    var card = grid.querySelector(".lib-card");
    if (!card) return grid.clientWidth;
    var gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    return card.getBoundingClientRect().width + gap;
  }

  function refreshRail(grid) {
    var rail = grid && grid.closest(".lib-rail");
    if (!rail) return;
    var max = grid.scrollWidth - grid.clientWidth;
    var prev = rail.querySelector(".lib-rail__nav--prev");
    var next = rail.querySelector(".lib-rail__nav--next");
    // 1px 여유 — 브라우저가 소수점 스크롤을 남겨 '끝'인데 끝이 아닌 것으로 읽히는 것을 막는다.
    if (prev) prev.hidden = grid.scrollLeft <= 1;
    if (next) next.hidden = grid.scrollLeft >= max - 1;
  }

  /* 서재 페이지(library.html): 필터 칩 + 리포트 그리드 + 노트 스트립 */
  function renderLibraryPage() {
    var repHost = document.querySelector("[data-lib-reports]");
    if (!repHost) return;
    var LP = UI.libraryPage;
    var reports = libState.items.filter(function (x) { return x.type === "report"; });
    var cats = [];
    reports.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
    var chipHost = document.querySelector("[data-lib-filter]");
    if (chipHost) {
      var chips = [["all", t(LP.filterAll)]].concat(cats.map(function (c) { return [c, catLabel(c)]; }));
      chipHost.innerHTML = chips.map(function (c) {
        return '<button class="tech-chip" type="button" data-filter="' + c[0] + '" aria-pressed="' + (c[0] === libState.filter) + '">' + c[1] + "</button>";
      }).join("");
    }
    var shown = libState.filter === "all" ? reports : reports.filter(function (r) { return r.category === libState.filter; });
    repHost.innerHTML = shown.length ? shown.map(libCard).join("") : '<p class="section-sub">' + t(LP.emptyReports) + "</p>";
    // 필터를 바꾸면 목록이 통째로 바뀐다 — 보던 위치를 유지하면 엉뚱한 카드가 앞에 온다.
    repHost.scrollLeft = 0;
    mountRail(repHost);
    var noteHost = document.querySelector("[data-lib-notes]");
    if (noteHost) {
      var notes = libState.items.filter(function (x) { return x.type === "note"; });
      noteHost.innerHTML = notes.length ? notes.map(libCard).join("") : '<p class="section-sub">' + t(LP.emptyNotes) + "</p>";
      noteHost.scrollLeft = 0;
      mountRail(noteHost);
    }
  }

  /* 카테고리 페이지(tech/finance/economy) 하단 "이 분야 심층 리포트" 스트립 */
  function renderLibraryStrip() {
    document.querySelectorAll("[data-lib-strip]").forEach(function (host) {
      var cat = host.getAttribute("data-lib-strip");
      var reports = libState.items.filter(function (x) {
        return x.type === "report" && (!cat || x.category === cat);
      }).slice(0, 3);
      host.innerHTML = reports.map(libCard).join("");
      var sec = host.closest("[data-lib-strip-section]");
      if (sec) sec.style.display = reports.length ? "" : "none";
    });
  }

  /* 서재 시트(CSV) 행 → library 항목. 본문 md를 셀에 담아 인라인 렌더(.md 파일 불필요).
   * 열: id · 유형 · 분류 · 발행일 · 제목 · 요약 · 태그 · 본문 · access (헤더 소문자 매핑=mktRows) */
  function parseLibSheet(txt) {
    var rows = mktRows(txt), out = [];
    rows.forEach(function (o) {
      var id = (o["id"] || "").trim(), title = (o["제목"] || o["title"] || "").trim();
      if (!id || !title) return;
      out.push({
        id: id, title: title,
        type: ((o["유형"] || o["type"] || "report").trim().toLowerCase() === "note") ? "note" : "report",
        category: (o["분류"] || o["category"] || "").trim(),
        tags: (o["태그"] || o["tags"] || "").split(/[,·]/).map(function (s) { return s.trim(); }).filter(Boolean),
        date: (o["발행일"] || o["date"] || "").trim(),
        abstract: (o["요약"] || o["abstract"] || "").trim(),
        access: (o["access"] || "free").trim(),
        body: (o["본문"] || o["body"] || "").trim()   // 인라인 md(있으면 .md 대신 이걸 렌더)
      });
    });
    return out;
  }
  /* library.json(.md) + 서재 시트(CSV) 병합 → 발행일 내림차순. 같은 id는 시트 우선. */
  function fetchLibraryItems() {
    var base = fetch("assets/data/library.json?cb=" + Date.now())
      .then(function (r) { return r.json(); }).then(function (j) { return j.items || []; })
      .catch(function () { return []; });
    var sheet = (typeof LIBRARY_SHEET_CSV === "string" && LIBRARY_SHEET_CSV)
      ? fetch(LIBRARY_SHEET_CSV).then(function (r) { return r.text(); }).then(parseLibSheet).catch(function () { return []; })
      : Promise.resolve([]);
    return Promise.all([base, sheet]).then(function (a) {
      var byId = {};
      a[0].forEach(function (it) { byId[it.id] = it; });
      a[1].forEach(function (it) {                          // 시트 우선
        var md = byId[it.id];                              // 콘솔에서 .md 항목의 제목·요약만 고친 행은
        if (md && !it.body && md.file) it.file = md.file;  // 본문이 비어 있다 → .md 파일 본문을 계속 쓴다
        byId[it.id] = it;
      });
      return Object.keys(byId).map(function (k) { return byId[k]; })
        .sort(function (x, y) { return (y.date || "").localeCompare(x.date || ""); });
    });
  }
  function loadLibrary() {
    if (!document.getElementById("library-list") && !document.querySelector("[data-lib-reports]") &&
        !document.querySelector("[data-lib-strip]")) return;
    fetchLibraryItems().then(function (items) {
      libState.items = items;
      libState.loaded = true;
      renderLibrary();
      renderLibraryPage();
      renderLibraryStrip();
    }).catch(function () {});
  }

  /* ── 경제 캘린더 (calendar.html) ── */
  var calState = { view: "grid", y: null, m: null, region: "all", category: "all", importance: "all", bound: false };
  var calData = (typeof CAL_EVENTS !== "undefined") ? CAL_EVENTS.slice() : [];

  /* 구글 시트(CSV) 연동 — CAL_SHEET_URL 있으면 시트가 소스, 실패/공백이면 샘플 유지 */
  function calParseCSV(text) {
    var rows = [], row = [], cur = "", i = 0, inQ = false;
    for (; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += c;
      } else if (c === '"') inQ = true;
      else if (c === ",") { row.push(cur); cur = ""; }
      else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
      else if (c !== "\r") cur += c;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function calMap(v, map, dflt) { v = (v || "").trim(); return map[v] || v.toLowerCase() || dflt; }
  function loadCalSheet() {
    if (typeof CAL_SHEET_URL !== "string" || !CAL_SHEET_URL) return;
    var REG = { "한국": "kr", "미국": "us", "중국": "cn", "유럽": "eu", "기타": "etc" };
    var CAT = { "경제지표": "indicator", "통화정책": "policy", "채권·입찰": "bond", "채권입찰": "bond", "실적": "earnings", "컨퍼런스·이벤트": "event", "이벤트": "event", "내 일정": "mine", "내일정": "mine" };
    var IMP = { "높음": "high", "보통": "mid", "낮음": "low" };
    fetch(CAL_SHEET_URL).then(function (r) { return r.text(); }).then(function (text) {
      var rows = calParseCSV(text);
      if (rows.length < 2) return;
      var H = rows[0].map(function (h) { return h.trim().toLowerCase(); });
      var idx = function (names) { for (var i = 0; i < H.length; i++) if (names.indexOf(H[i]) >= 0) return i; return -1; };
      var iD = idx(["날짜", "date"]), iR = idx(["지역", "region"]), iC = idx(["분류", "category"]),
        iI = idx(["영향도", "impact", "importance"]), iT = idx(["제목", "title", "title_ko"]),
        iN = idx(["설명", "note", "note_ko"]), iTe = idx(["title_en"]), iNe = idx(["note_en"]);
      if (iD < 0 || iT < 0) return;
      var out = [];
      for (var r = 1; r < rows.length; r++) {
        var row = rows[r];
        if (!row || !(row[iD] || "").trim()) continue;
        var rawCat = iC >= 0 ? (row[iC] || "").trim() : "";
        var cat = calMap(rawCat.split("(")[0], CAT, "event"); // 괄호 앞 기본 분류로 매핑
        var tk = (row[iT] || "").trim(), nk = iN >= 0 ? (row[iN] || "").trim() : "";
        out.push({
          date: (row[iD] || "").trim(),
          region: calMap(iR >= 0 ? row[iR] : "", REG, "etc"),
          category: cat,
          catRaw: rawCat,
          importance: calMap(iI >= 0 ? row[iI] : "", IMP, "mid"),
          mine: cat === "mine",
          title: { ko: tk, en: (iTe >= 0 && (row[iTe] || "").trim()) || tk },
          note: { ko: nk, en: (iNe >= 0 && (row[iNe] || "").trim()) || nk },
        });
      }
      // 중복 방어: 같은 날짜+제목은 1건만 (시트 중복행/게시 캐시 대비)
      var seen = {}, deduped = [];
      out.forEach(function (e) { var k = e.date + "|" + e.title.ko; if (!seen[k]) { seen[k] = 1; deduped.push(e); } });
      if (deduped.length) { calData = deduped; renderCalendar(); }
    }).catch(function () { /* 실패 시 샘플 유지 */ });
  }

  /* ── 시장(주식) 탭: 구글 시트(CSV) — 캘린더 파서 재사용 ─── */
  var marketState = { daily: [], tickers: [], cat: "경제", bound: false };

  function mktRows(text) {
    var rows = calParseCSV(text);
    if (rows.length < 2) return [];
    var H = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var out = [];
    for (var r = 1; r < rows.length; r++) {
      var o = {};
      for (var c = 0; c < H.length; c++) o[H[c]] = (rows[r][c] || "").trim();
      out.push(o);
    }
    return out;
  }
  function mktCol(o, names) { for (var i = 0; i < names.length; i++) if (o[names[i]]) return o[names[i]]; return ""; }

  /* 종목코드 정규화. 국내 코드는 6자리인데 시트가 숫자로 인식해 앞자리 0을 떨어뜨린다
   * ("005930" → 5930). 그래서 같은 종목이 옛 행은 005930, 새 행은 5930 으로 남아
   * 중복 제거 키가 갈리고 **7월 카드가 8월 카드와 나란히 영원히 떴다**(2026-08-18 제보).
   * 숫자로만 된 코드만 6자리로 채운다 — 미국 티커(문자)는 그대로 둔다. */
  function mktTicker(o) {
    var t = String(mktCol(o, ["티커", "ticker"]) || "").trim();
    return /^\d+$/.test(t) ? ("000000" + t).slice(-6) : t;
  }

  /* 일일 시황 정렬용 시간대 순위. 시간대는 제목 접두사 "[장전] …"에 이미 들어 있어
   * 별도 컬럼을 두지 않는다. 접두사 없는 레거시 행은 0으로 그 날짜의 맨 뒤. */
  var MKT_PERIOD_RANK = { "장전": 1, "장중": 2, "마감": 3 };
  function mktPeriodRank(o) {
    var m = /^\s*\[([^\]]+)\]/.exec(mktCol(o, ["제목", "title"]) || "");
    return (m && MKT_PERIOD_RANK[m[1].trim()]) || 0;
  }
  /* 최신순: 날짜 내림차순, 같은 날은 마감 → 장중 → 장전.
   * 종전에는 날짜만 비교해서 같은 날 안에서는 시트 입력 순서(장전이 먼저)가 남아
   * 날짜끼리는 최신순인데 하루 안에서는 오래된 순으로 뒤집혀 있었다. */
  function mktDailySort(a, b) {
    var da = mktCol(a, ["날짜", "date"]) || "", db = mktCol(b, ["날짜", "date"]) || "";
    if (da !== db) return db.localeCompare(da);
    return mktPeriodRank(b) - mktPeriodRank(a);
  }

  function renderMarket() {
    if (!document.querySelector("[data-market]")) return;
    var M = UI.marketPage;
    // 일일 시황 카테고리 탭(경제/금융/기술) — 분류 컬럼으로 필터
    var CATS = [
      { key: "경제", label: M.catEcon },
      { key: "금융", label: M.catFin },
      { key: "기술", label: M.catTech },
    ];
    var ct = document.querySelector("[data-market-cattabs]");
    if (ct) {
      ct.innerHTML = CATS.map(function (c) {
        return '<button type="button" class="tech-chip" data-market-cat="' + c.key +
          '" aria-pressed="' + (marketState.cat === c.key) + '">' + t(c.label) + "</button>";
      }).join("");
      if (!marketState.bound) {
        marketState.bound = true;
        ct.addEventListener("click", function (e) {
          var el = e.target.closest("[data-market-cat]");
          if (!el || !ct.contains(el)) return;
          marketState.cat = el.getAttribute("data-market-cat");
          renderMarket();
        });
      }
    }
    var dh = document.querySelector("[data-market-daily]");
    if (dh) {
      var all = marketState.daily.filter(function (o) { return mktCol(o, ["제목", "title"]); });
      // 분류 컬럼이 있으면 활성 카테고리로 필터, 없으면(레거시 행) 전부 표시
      var hasCat = all.some(function (o) { return mktCol(o, ["분류", "category"]); });
      var d = (hasCat ? all.filter(function (o) { return mktCol(o, ["분류", "category"]) === marketState.cat; }) : all)
        .sort(mktDailySort)
        .slice(0, 45);  // 카테고리당 하루 최대 9행(3시간대 × 3건) 기준 약 5일분
      dh.innerHTML = d.length ? d.map(function (o) {
        var src = mktCol(o, ["출처url", "출처", "source"]);
        if (src && !/^https?:\/\//i.test(src)) src = "";
        var srcLink = src ? ' · <a href="' + src + '" target="_blank" rel="noopener">' + t(M.source) + "</a>" : "";
        return '<article class="mkt-sig">' +
          '<h3 class="mkt-sig__title">' + mktCol(o, ["제목", "title"]) + "</h3>" +
          '<p class="mkt-sig__line">' + mktCol(o, ["한줄", "요약", "summary"]) + "</p>" +
          '<div class="mkt-sig__meta">' + mktCol(o, ["날짜", "date"]) + srcLink + "</div>" +
        "</article>";
      }).join("") : '<p class="section-sub">' + t(M.empty) + "</p>";
    }
    var th = document.querySelector("[data-market-tickers]");
    if (th) {
      var tk = marketState.tickers.filter(function (o) { return mktCol(o, ["이름", "name", "티커", "ticker"]); });
      var byT = {};  // 종목별 최신 1건만(마지막 등장=최신)
      tk.forEach(function (o) { byT[mktTicker(o)] = o; });
      tk = Object.keys(byT).map(function (k) { return byT[k]; }).sort(function (a, b) {
        return (mktCol(b, ["날짜", "date"]) || "").localeCompare(mktCol(a, ["날짜", "date"]) || "");
      });
      th.innerHTML = tk.length ? tk.map(function (o) {
        var src = mktCol(o, ["출처url", "출처", "source"]);
        if (src && !/^https?:\/\//i.test(src)) src = "";
        var srcLink = src ? '<a class="lib__more" href="' + src + '" target="_blank" rel="noopener">' + t(M.source) + " →</a>" : "";
        var basis = mktCol(o, ["근거"]);
        return '<div class="lib-card">' +
          '<div class="lib-card__top"><span class="lib-card__cat">' + mktTicker(o) + '</span><span class="lib-card__date">' + mktCol(o, ["날짜", "date"]) + "</span></div>" +
          '<h3 class="lib-card__title">' + mktCol(o, ["이름", "name"]) + "</h3>" +
          '<p class="lib-card__abstract">' + mktCol(o, ["요약", "summary"]) + "</p>" +
          (basis ? '<p class="section-sub">' + basis + "</p>" : "") +
          srcLink +
        "</div>";
      }).join("") : '<p class="section-sub">' + t(M.empty) + "</p>";
    }
  }

  function loadMarket() {
    if (!document.querySelector("[data-market]")) return;
    renderMarket();
    if (typeof MARKET_DAILY_CSV === "string" && MARKET_DAILY_CSV) {
      fetch(MARKET_DAILY_CSV).then(function (r) { return r.text(); }).then(function (txt) { marketState.daily = mktRows(txt); renderMarket(); }).catch(function () {});
    }
    if (typeof MARKET_TICKERS_CSV === "string" && MARKET_TICKERS_CSV) {
      fetch(MARKET_TICKERS_CSV).then(function (r) { return r.text(); }).then(function (txt) { marketState.tickers = mktRows(txt); renderMarket(); }).catch(function () {});
    }
  }

  function calYmd(d) {
    var mm = ("0" + (d.getMonth() + 1)).slice(-2), dd = ("0" + d.getDate()).slice(-2);
    return d.getFullYear() + "-" + mm + "-" + dd;
  }
  function calFiltered() {
    return calData.filter(function (e) {
      if (calState.region !== "all" && e.region !== calState.region) return false;
      if (calState.category !== "all" && e.category !== calState.category) return false;
      if (calState.importance !== "all" && e.importance !== calState.importance) return false;
      return true;
    });
  }
  function calChip(group, val, label, active) {
    return '<button class="cal-chip" type="button" data-cal-' + group + '="' + val + '" aria-pressed="' + active + '">' + label + "</button>";
  }
  function calFilterRow(labelText, group, current, options) {
    var chips = calChip(group, "all", t(UI.calendarPage.all), current === "all");
    chips += Object.keys(options).map(function (k) {
      return calChip(group, k, t(options[k]), current === k);
    }).join("");
    return '<div class="cal-filter-row"><span class="cal-lbl">' + labelText + '</span><div class="cal-chips">' + chips + "</div></div>";
  }
  function calPill(e) {
    return '<span class="cal-ev cal-ev--' + e.importance + '" title="' + e.title[lang] + '">' + e.title[lang] + "</span>";
  }
  function renderCalGrid(events) {
    var cp = UI.calendarPage, wds = cp.weekdays[lang];
    var startDow = new Date(calState.y, calState.m, 1).getDay();
    var todayYmd = calYmd(new Date());
    var byDate = {};
    events.forEach(function (e) { (byDate[e.date] = byDate[e.date] || []).push(e); });
    var head = wds.map(function (w) { return '<div class="cal-weekday">' + w + "</div>"; }).join("");
    var cells = "";
    for (var i = 0; i < 42; i++) {
      var d = new Date(calState.y, calState.m, 1 - startDow + i);
      var ymd = calYmd(d);
      var evs = byDate[ymd] || [];
      var pills = evs.slice(0, 3).map(calPill).join("");
      var more = evs.length > 3 ? '<div class="cal-more">+' + (evs.length - 3) + " " + t(cp.moreSuffix) + "</div>" : "";
      cells += '<div class="cal-cell' + (d.getMonth() === calState.m ? "" : " cal-cell--out") + (ymd === todayYmd ? " cal-cell--today" : "") + '">' +
        '<div class="cal-cell__num">' + d.getDate() + "</div>" + pills + more + "</div>";
    }
    return '<div class="cal-grid">' + head + cells + "</div>";
  }
  function renderCalAgenda(events) {
    var cp = UI.calendarPage;
    var list = events.filter(function (e) {
      var p = e.date.split("-");
      return parseInt(p[0], 10) === calState.y && parseInt(p[1], 10) === calState.m + 1;
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    if (!list.length) return '<p class="cal-empty">' + t(cp.empty) + "</p>";
    return '<div class="cal-agenda">' + list.map(function (e) {
      var rtag = cp.regions[e.region] ? '<span class="tag">' + t(cp.regions[e.region]) + "</span>" : "";
      var catLabel = (lang === "ko" && e.catRaw) ? e.catRaw : (cp.categories[e.category] ? t(cp.categories[e.category]) : "");
      var ctag = catLabel ? '<span class="tag">' + catLabel + "</span>" : "";
      var itag = '<span class="cal-imp cal-imp--' + e.importance + '">' + t(cp.importances[e.importance]) + "</span>";
      return '<article class="cal-item">' +
        '<div class="cal-item__date">' + e.date.slice(5) + "</div>" +
        '<div class="cal-item__body">' +
          '<h3 class="cal-item__title">' + e.title[lang] + "</h3>" +
          '<p class="cal-item__note">' + e.note[lang] + "</p>" +
          '<div class="card__meta">' + rtag + ctag + itag + "</div>" +
        "</div>" +
      "</article>";
    }).join("") + "</div>";
  }
  function renderCalendar() {
    var host = document.getElementById("calendar");
    if (!host) return;
    var cp = UI.calendarPage;
    if (calState.y === null) { var now = new Date(); calState.y = now.getFullYear(); calState.m = now.getMonth(); }
    var months = cp.months[lang];
    var monthLabel = lang === "ko" ? (calState.y + "년 " + months[calState.m]) : (months[calState.m] + " " + calState.y);
    var events = calFiltered();
    var toolbar =
      '<div class="cal-toolbar">' +
        '<div class="cal-nav">' +
          '<button class="cal-btn" type="button" data-cal-nav="prev" aria-label="' + t(cp.prev) + '">‹</button>' +
          '<span class="cal-month">' + monthLabel + "</span>" +
          '<button class="cal-btn" type="button" data-cal-nav="next" aria-label="' + t(cp.next) + '">›</button>' +
          '<button class="cal-btn cal-btn--today" type="button" data-cal-nav="today">' + t(cp.today) + "</button>" +
        "</div>" +
        '<div class="cal-viewtoggle">' +
          '<button type="button" data-cal-view="grid" aria-pressed="' + (calState.view === "grid") + '">' + t(cp.viewGrid) + "</button>" +
          '<button type="button" data-cal-view="list" aria-pressed="' + (calState.view === "list") + '">' + t(cp.viewList) + "</button>" +
        "</div>" +
      "</div>";
    var filters =
      '<div class="cal-filters">' +
        calFilterRow(t(cp.lblRegion), "region", calState.region, cp.regions) +
        calFilterRow(t(cp.lblCategory), "category", calState.category, cp.categories) +
        calFilterRow(t(cp.lblImportance), "importance", calState.importance, cp.importances) +
      "</div>";
    host.innerHTML = toolbar + filters + (calState.view === "grid" ? renderCalGrid(events) : renderCalAgenda(events));
    if (!calState.bound) {
      calState.bound = true;
      host.addEventListener("click", function (e) {
        var el = e.target.closest("[data-cal-view],[data-cal-nav],[data-cal-region],[data-cal-category],[data-cal-importance]");
        if (!el || !host.contains(el)) return;
        if (el.hasAttribute("data-cal-view")) calState.view = el.getAttribute("data-cal-view");
        else if (el.hasAttribute("data-cal-nav")) {
          var n = el.getAttribute("data-cal-nav");
          if (n === "prev") { calState.m--; if (calState.m < 0) { calState.m = 11; calState.y--; } }
          else if (n === "next") { calState.m++; if (calState.m > 11) { calState.m = 0; calState.y++; } }
          else { var now = new Date(); calState.y = now.getFullYear(); calState.m = now.getMonth(); }
        }
        else if (el.hasAttribute("data-cal-region")) calState.region = el.getAttribute("data-cal-region");
        else if (el.hasAttribute("data-cal-category")) calState.category = el.getAttribute("data-cal-category");
        else if (el.hasAttribute("data-cal-importance")) calState.importance = el.getAttribute("data-cal-importance");
        renderCalendar();
      });
    }
  }

  /* ── 주간 브리핑 렌더 — tech/finance=분야 모델, economy=단일 다이제스트. 공용. ── */
  var weeklyState = {};
  var weeklySheet = {};  /* published 발행항목 스냅샷. raw approved는 읽지 않는다. */
  /* 렌더된 호·리비전의 published 항목을 (issue_key|revision|출처URL) 로 색인한 것.
   * 딥다이브 조인의 유일한 근거이자 미공개 호 유출을 막는 장치다. */
  var weeklyPublished = {};
  var weeklyDeep = {};   /* 카테고리(tech/finance/economy) → 카드 배열(최대 3) */
  function weeklyCfgs() {
    var cfgs = [];
    if (typeof TECH_DOMAINS !== "undefined")
      cfgs.push({ key: "tech", ui: UI.techPage, mode: "domains", domains: TECH_DOMAINS, weekly: TECH_WEEKLY, badge: UI.techPage.freeBadge, menuSel: "[data-tech-menu]", hostSel: "[data-tech-weekly]", deepSel: "[data-tech-deepdive]" });
    if (typeof FINANCE_DOMAINS !== "undefined")
      cfgs.push({ key: "finance", ui: UI.financePage, mode: "domains", domains: FINANCE_DOMAINS, weekly: FINANCE_WEEKLY, badge: UI.samples.sampleBadge, menuSel: "[data-finance-menu]", hostSel: "[data-finance-weekly]", deepSel: "[data-finance-deepdive]" });
    if (typeof ECONOMY_WEEKLY !== "undefined")
      cfgs.push({ key: "economy", ui: UI.economyPage, mode: "single", single: ECONOMY_WEEKLY, sheetDomain: "macro", badge: UI.samples.sampleBadge, hostSel: "[data-economy-weekly]", deepSel: "[data-economy-deepdive]" });
    return cfgs;
  }
  function weeklyDomainById(cfg, id) { return (cfg.domains || []).filter(function (d) { return d.id === id; })[0] || null; }
  function weeklyFirstLive(cfg) { var d = (cfg.domains || []).filter(function (x) { return x.status === "live"; })[0]; return d ? d.id : null; }
  function weeklyIssueOf(cfg, id) { return (cfg.weekly || []).filter(function (w) { return w.domain === id; })[0] || null; }
  /* ISO 발행주 "2026-W29" → {ko:"2026년 29주 (7월 13일)", en:"2026 · Week 29 (Jul 13)"}.
   *   괄호 안 날짜 = 그 ISO주의 월요일. 매칭 안 되면 원문 유지. */
  function weeklyWeekLabel(w) {
    var mw = /^(\d{4})-W(\d{2})$/.exec(w || "");
    if (!mw) return { ko: w, en: w };
    var y = parseInt(mw[1], 10), wk = parseInt(mw[2], 10);
    var jan4 = new Date(Date.UTC(y, 0, 4)), dow = jan4.getUTCDay() || 7;  // 일=0→7
    var mon = new Date(jan4);
    mon.setUTCDate(jan4.getUTCDate() - (dow - 1) + (wk - 1) * 7);          // 해당 주 월요일
    var d = mon.getUTCDate(), m = mon.getUTCMonth() + 1;
    var en = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][mon.getUTCMonth()];
    return { ko: y + "년 " + wk + "주 (" + m + "월 " + d + "일)", en: y + " · Week " + wk + " (" + en + " " + d + ")" };
  }
  /* 카테고리의 "이번 호 주(issue week)" = 그 카테고리 도메인들 중 시트 승인된 최신 발행주(max). 없으면 null.
   *   전 도메인을 이 한 주로 정렬해 발행주 혼재(도메인별 다른 주 표시)를 원천 차단한다. */
  function categoryIssueWeek(cfg) {
    var weeks = [];
    (cfg.domains || []).forEach(function (d) { var sh = weeklySheet[d.id]; if (sh && sh.week) weeks.push(sh.week); });
    weeks.sort();
    return weeks.length ? weeks[weeks.length - 1] : null;
  }
  /* ⑤ + 이번 호 주 정렬: 이 도메인이 '이번 호 주'로 승인돼 있으면 시트 이슈, 아니면
   *   카테고리에 시트 콘텐츠가 전무하면 정적 폴백, 그 외엔 null(→ "준비 중"). 옛 주 콘텐츠는 섞어 보이지 않음. */
  function weeklyResolveIssue(cfg, id) {
    var base = weeklyIssueOf(cfg, id), sh = weeklySheet[id];
    var issueWk = categoryIssueWeek(cfg);
    if (!issueWk) return base;                                                          // 시트 콘텐츠 전무 → 정적 폴백
    if (!sh || ((!sh.signals || !sh.signals.length) && !sh.headliner) || sh.week !== issueWk) return null; // published 항목 없음 → 준비 중
    var merged = {}; if (base) for (var k in base) merged[k] = base[k];
    merged.domain = id;
    merged.signals = sh.signals;
    if (sh.headliner) merged.headliner = sh.headliner;  // 시트 헤드라이너 우선(없으면 base 것 유지, base도 없으면 undefined=신호만)
    merged.week = weeklyWeekLabel(sh.week);
    merged.release = sh.release;
    return merged;
  }
  /* single 모드(경제): 정적 단일 이슈에 cfg.sheetDomain(예: "macro") 승인 신호가 있으면 교체. */
  function weeklyResolveSingle(cfg) {
    var base = cfg.single, sh = weeklySheet[cfg.sheetDomain];
    if (!sh || ((!sh.signals || !sh.signals.length) && !sh.headliner)) return base;
    var merged = {}; for (var k in base) merged[k] = base[k];
    merged.signals = sh.signals;
    if (sh.headliner) merged.headliner = sh.headliner;
    merged.week = weeklyWeekLabel(sh.week);
    merged.release = sh.release;
    return merged;
  }
  function weeklyMenuHtml(cfg) {
    var st = weeklyState[cfg.key], ui = cfg.ui;
    return cfg.domains.map(function (d) {
      if (d.status === "live") {
        return '<button class="tech-chip" type="button" data-weekly-domain="' + d.id + '" aria-pressed="' + (d.id === st.domain) + '">' + t(d.label) + "</button>";
      }
      return '<button class="tech-chip tech-chip--soon" type="button" disabled aria-disabled="true">' +
        t(d.label) + '<span class="tech-chip__soon">' + t(ui.soonBadge) + "</span></button>";
    }).join("");
  }
  function weeklyIssueHtml(cfg, issue, headLabel, tagline) {
    var ui = cfg.ui, s = UI.samples;
    var sigs = issue.signals.map(function (sig) {
      return '<li class="sig"><div class="sig__main">' +
        '<span class="sig__title">' + sig.title[lang] + "</span>" +
        '<span class="sig__lede">' + sig.lede[lang] + "</span></div>" +
        (sig.tag ? '<span class="tag">#' + sig.tag + "</span>" : "") + "</li>";
    }).join("");
    var digest =
      '<h3 class="tech-sub">' + t(ui.digestHeading) + " · " + issue.signals.length + "</h3>" +
      '<ul class="sig-list">' + sigs + "</ul>" +
      '<div class="card__note">' + t(ui.digestNote) + "</div>";
    var h = issue.headliner, head = "";
    if (h) {
      var summary = ((h.summary && h.summary[lang]) || []).map(function (l) { return "<li>" + l + "</li>"; }).join("");
      var tags = (h.tags || []).map(function (x) { return '<span class="tag">#' + x + "</span>"; }).join("");
      var srcNames = (h.sources || []).map(function (x) { return x.name; }).join(" · ");
      var sparkHtml = h.spark ? '<svg class="card__spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="' + sparkPath(h.spark) + '"/></svg>' : "";
      var watchHtml = (h.watch && h.watch[lang]) ? '<div class="deep-row deep-row--open"><span class="deep-row__k">' + t(ui.watchLabel) + '</span><span class="deep-row__v">' + h.watch[lang] + "</span></div>" : "";
      var vcHtml = (h.valueChain && h.valueChain[lang]) ? '<div class="deep-row deep-row--open"><span class="deep-row__k">' + t(ui.valueChainLabel) + '</span><span class="deep-row__v">' + h.valueChain[lang] + "</span></div>" : "";
      head =
        '<article class="card headliner">' +
          '<div class="card__top"><span class="badge-head">' + t(ui.headBadge) + "</span>" +
            '<span class="badge-sample">' + t(cfg.badge) + "</span></div>" +
          sparkHtml +
          '<h3 class="card__title">' + h.title[lang] + "</h3>" +
          '<ul class="card__summary">' + summary + "</ul>" +
          '<span class="disclaimer-inline">' + discSvg() + (lang === "ko" ? "정보 제공 · 투자 조언 아님" : "Info only · not advice") + "</span>" +
          (tags ? '<div class="card__meta">' + tags + "</div>" : "") +
          (srcNames ? '<p class="card__sources">' + t(s.sourcesLabel) + ": " + srcNames + "</p>" : "") +
          // 자물쇠 상자를 걷었다 — 잔기지 않은 것을 잠금으로 포장하고 있었다.
          // 내용이 없으면(밸류체인·관전포인트 둘 다 빈 호) 줄 자체를 내지 않는다.
          ((vcHtml || watchHtml) ? '<div class="head-facts">' + vcHtml + watchHtml + "</div>" : "") +
        "</article>";
    }
    var releaseMeta = "";
    if (issue.release) {
      var revised = Number(issue.release.revision || 1) > 1;
      releaseMeta = '<span class="badge-sample">rev.' + issue.release.revision + (revised ? (lang === "ko" ? " · 업데이트" : " · updated") : "") + "</span>" +
        '<span class="tech-issue__week">' + (revised ? (lang === "ko" ? "초판 " : "Published ") + issue.release.initialPublishedAt + " · " + (lang === "ko" ? "최종 " : "Updated ") + issue.release.updatedAt : (lang === "ko" ? "발행 " : "Published ") + issue.release.publishedAt) + "</span>";
    }
    var head2 = '<div class="tech-issue__head"><span class="chip">' + headLabel + "</span>" +
      '<span class="tech-issue__week">' + t(issue.week) + " " + t(ui.weekSuffix) + "</span>" + releaseMeta + "</div>";
    var tl = tagline ? '<p class="tech-tagline section-sub">' + tagline + "</p>" : "";
    return '<div class="tech-issue">' + head2 + tl + digest + head + "</div>";
  }
  /* 선택 도메인에 이슈가 없을 때: live면 "준비 중"(개방됐으나 승인 신호 없음), 그 외 soonBody */
  function weeklyEmptyHtml(cfg, dom) {
    var msg = (dom && dom.status === "live")
      ? (lang === "ko" ? "이번 주 신호를 준비 중입니다." : "This week's signals are coming soon.")
      : t(cfg.ui.soonBody);
    return '<p class="section-sub" style="margin-top:var(--s-xl)">' + msg + "</p>";
  }
  /* 기본 선택 도메인 = 이번 호 주 콘텐츠가 있는 첫 live 도메인(없으면 첫 live) — 기본 탭이 "준비 중"으로 뜨지 않게. */
  function weeklyBestDomain(cfg) {
    var live = (cfg.domains || []).filter(function (d) { return d.status === "live"; });
    return live.filter(function (d) { return weeklyResolveIssue(cfg, d.id); })[0] || live[0] || null;
  }
  function renderWeekly(cfg) {
    var host = document.querySelector(cfg.hostSel);
    if (!host) return;
    if (!weeklyState[cfg.key]) weeklyState[cfg.key] = { domain: null, bound: false, userSelected: false };
    var st = weeklyState[cfg.key];
    if (cfg.mode === "single") {
      var iss = weeklyResolveSingle(cfg);
      host.innerHTML = weeklyIssueHtml(cfg, iss, t(iss.label), iss.tagline ? t(iss.tagline) : "");
      return;
    }
    if (!st.userSelected) { var best = weeklyBestDomain(cfg); if (best) st.domain = best.id; }  // 사용자 클릭 전엔 최적 기본
    else if (st.domain === null) st.domain = weeklyFirstLive(cfg);
    var menu = document.querySelector(cfg.menuSel);
    if (menu) menu.innerHTML = weeklyMenuHtml(cfg);
    var dom = weeklyDomainById(cfg, st.domain), issue = weeklyResolveIssue(cfg, st.domain);
    host.innerHTML = (dom && issue)
      ? weeklyIssueHtml(cfg, issue, t(dom.label), t(dom.tagline))
      : weeklyEmptyHtml(cfg, dom);
    if (menu && !st.bound) {
      st.bound = true;
      menu.addEventListener("click", function (e) {
        var el = e.target.closest("[data-weekly-domain]");
        if (!el || !menu.contains(el)) return;
        st.userSelected = true;
        st.domain = el.getAttribute("data-weekly-domain");
        menu.innerHTML = weeklyMenuHtml(cfg);
        var d2 = weeklyDomainById(cfg, st.domain), i2 = weeklyResolveIssue(cfg, st.domain);
        host.innerHTML = (d2 && i2)
          ? weeklyIssueHtml(cfg, i2, t(d2.label), t(d2.tagline))
          : weeklyEmptyHtml(cfg, d2);
      });
    }
  }
  function renderAllWeekly() { weeklyCfgs().forEach(function (cfg) { renderWeekly(cfg); }); }
  /* 공개 사이트는 '주간-발행항목'의 published 스냅샷만 읽는다. */
  function loadWeeklySheet() {
    if (typeof WEEKLY_RELEASE_ITEMS_CSV !== "string" || !WEEKLY_RELEASE_ITEMS_CSV) return;
    fetch(WEEKLY_RELEASE_ITEMS_CSV).then(function (r) { return r.text(); }).then(function (txt) {
      var rows = mktRows(txt), issues = {}, pubIndex = {};
      rows.forEach(function (o) {
        if ((o["상태"] || o["state"] || "").toLowerCase() !== "published") return;
        var issue = (o["issue_key"] || o["발행주"] || "").trim(), revision = parseInt(o["revision"] || "1", 10);
        var dom = (o["분야"] || o["domain"] || "").trim(), titleKo = (o["제목ko"] || "").trim();
        if (!issue || !dom || !titleKo) return;
        var revs = (issues[issue] = issues[issue] || {}), domains = (revs[revision] = revs[revision] || {});
        var bucket = domains[dom] = domains[dom] || { signals: [], headliner: null, publishedAt: "", updatedAt: "" };
        // ⚠ mktRows 가 헤더를 toLowerCase 한다 — '출처URL' 은 '출처url' 로 들어온다.
        //   대문자로 읽으면 undefined 라 조인이 통째로 빈다(에러 없음).
        var srcUrl = (o["출처url"] || o["source_url"] || "").trim();
        if (srcUrl) {
          var pubKey = issue + "|" + revision + "|" + srcUrl;
          (pubIndex[pubKey] = pubIndex[pubKey] || { dom: dom, title: { ko: titleKo, en: titleEn }, url: srcUrl });
        }
        var titleEn = (o["제목en"] || titleKo).trim(), lineKo = (o["한줄ko"] || "").trim(), lineEn = (o["한줄en"] || o["한줄ko"] || "").trim();
        bucket.publishedAt = bucket.publishedAt || (o["published_at"] || "").trim();
        bucket.updatedAt = (o["updated_at"] || bucket.publishedAt || "").trim();
        // 헤드라이너는 분야당 1개만 렌더된다. 두 번째부터는 **버리지 말고 신호로 강등**한다 —
        // 종전에는 이 분기에 막혀 signals 에도 안 들어가 통째로 사라졌고, 경고도 없었다
        // (2026-08-27 발견: W35 semicon 에 headliner 2건이 있어 실제로 1건이 소실 중이었다).
        var isHead = (o["유형"] || o["type"] || "").toLowerCase() === "headliner";
        if (isHead && !bucket.headliner) {
          bucket.headliner = { title: { ko: titleKo, en: titleEn }, summary: { ko: [lineKo], en: [lineEn] }, valueChain: { ko: (o["밸류체인"] || "").trim(), en: (o["밸류체인"] || "").trim() } };
        } else if (!bucket.signals.some(function (s) { return s.title.ko === titleKo; })) {
          bucket.signals.push({ title: { ko: titleKo, en: titleEn }, lede: { ko: lineKo, en: lineEn }, tag: "" });
        }
      });
      var issueKeys = Object.keys(issues).sort(); if (!issueKeys.length) return;
      var issueKey = issueKeys[issueKeys.length - 1], revisions = Object.keys(issues[issueKey]).map(Number).sort(function (a, b) { return a - b; });
      var revision = revisions[revisions.length - 1], selected = issues[issueKey][revision], initial = issues[issueKey][1] || selected, out = {};
      var initialDomains = Object.keys(initial), initialPublishedAt = initialDomains.length ? initial[initialDomains[0]].publishedAt : "";
      Object.keys(selected).forEach(function (dom) {
        var b = selected[dom];
        out[dom] = { week: issueKey, signals: b.signals, headliner: b.headliner, release: { revision: revision, publishedAt: b.publishedAt, initialPublishedAt: initialPublishedAt || b.publishedAt, updatedAt: b.updatedAt } };
      });
      weeklySheet = out;
      // 조인 대상을 **실제로 렌더되는 호·리비전**으로 좁힌다. 전체를 남기면
      // 지난 호의 딥다이브가 이번 호 섹션에 섞여 들어온다.
      var keep = {}, prefix = issueKey + "|" + revision + "|";
      Object.keys(pubIndex).forEach(function (k) { if (k.indexOf(prefix) === 0) keep[k] = pubIndex[k]; });
      weeklyPublished = keep;
      renderAllWeekly();
      loadWeeklyDeepdive();   // published 색인이 준비된 뒤에만 불러야 조인이 성립한다
    }).catch(function () { /* 실패 시 정적 유지 */ });
  }

  /* 도메인 → 카테고리. score_weekly_deepdive.py 의 CATEGORIES 를 복사하지 않고
   * weeklyCfgs() 에서 도출한다 — 한쪽만 고치면 어긋나는 표를 하나 더 만들지 않기 위해. */
  function deepDomainCategory() {
    var map = {};
    weeklyCfgs().forEach(function (cfg) {
      (cfg.domains || []).forEach(function (d) { map[d.id] = cfg.key; });
      if (cfg.sheetDomain) map[cfg.sheetDomain] = cfg.key;
    });
    return map;
  }

  /* 주간-딥다이브 CSV → published 조인 → 카테고리별 상위 3건. */
  function loadWeeklyDeepdive() {
    if (typeof WEEKLY_DEEPDIVE_CSV !== "string" || !WEEKLY_DEEPDIVE_CSV) return;
    fetch(WEEKLY_DEEPDIVE_CSV).then(function (r) { return r.text(); }).then(function (txt) {
      var cat = deepDomainCategory(), buckets = {};
      mktRows(txt).forEach(function (o) {
        // 헤더는 전부 소문자로 들어온다('출처URL'→'출처url', '딥다이브ko' 는 원래 소문자).
        var issue = (o["issue_key"] || "").trim();
        var revision = parseInt(o["revision"] || "1", 10);
        var url = (o["출처url"] || "").trim();
        var body = (o["딥다이브ko"] || "").trim();
        if (!issue || !url || !body) return;
        // ⭐ 유출 방지: published 색인에 없으면 그리지 않는다.
        var hit = weeklyPublished[issue + "|" + revision + "|" + url];
        if (!hit) return;
        var domain = (o["분야"] || hit.dom || "").trim(), key = cat[domain];
        if (!key) return;
        (buckets[key] = buckets[key] || []).push({
          domain: domain,
          title: hit.title,
          url: url,
          body: body,
          watch: (o["관전포인트"] || "").trim(),
          basis: (o["근거"] || "").trim(),
          impact: parseFloat(o["영향도"] || "0") || 0,
          lead: parseFloat(o["선행성"] || "0") || 0,
          reach: parseFloat(o["파급범위"] || "0") || 0,
        });
      });
      // 영향도 내림차순 상위 3건. 동률은 시트 순서 유지(안정정렬).
      Object.keys(buckets).forEach(function (k) {
        buckets[k].sort(function (a, b) { return b.impact - a.impact; });
        buckets[k] = buckets[k].slice(0, 3);
      });
      weeklyDeep = buckets;
      renderAllDeepdive();
    }).catch(function () { /* 실패 시 섹션 생략 — 발행은 정상 */ });
  }

  function deepCardHtml(cfg, it) {
    var ui = cfg.ui, D = UI.deepdive;
    var dom = weeklyDomainById(cfg, it.domain);
    var domLabel = dom ? t(dom.label) : it.domain;
    var row = function (k, v) {
      return v ? '<div class="deep-row deep-row--open"><span class="deep-row__k">' + k +
        '</span><span class="deep-row__v">' + v + "</span></div>" : "";
    };
    return '<article class="card deep-card">' +
        '<div class="card__top"><span class="badge-head">' + t(D.heading) + "</span>" +
          '<span class="tag">#' + domLabel + "</span></div>" +
        '<h3 class="card__title">' + it.title[lang] + "</h3>" +
        '<p class="deep-card__body">' + it.body + "</p>" +
        row(t(D.leadLabel), it.lead ? String(Math.round(it.lead)) : "") +
        row(t(D.reachLabel), it.reach ? String(Math.round(it.reach)) : "") +
        row(t(ui.watchLabel), it.watch) +
        row(t(D.basisLabel), it.basis) +
        '<span class="disclaimer-inline">' + discSvg() + (lang === "ko" ? "정보 제공 · 투자 조언 아님" : "Info only · not advice") + "</span>" +
        (it.url ? '<p class="card__sources"><a class="lib__more" href="' + it.url + '" target="_blank" rel="noopener">' + t(D.sourceLabel) + "</a></p>" : "") +
      "</article>";
  }

  /* 딥다이브가 없는 카테고리는 섹션을 통째로 감춘다 — 빈 상자를 남기지 않는다. */
  function renderDeepdive(cfg) {
    if (!cfg.deepSel) return;
    var host = document.querySelector(cfg.deepSel);
    if (!host) return;
    var sec = host.closest("[data-deepdive-section]") || host;
    var items = weeklyDeep[cfg.key] || [];
    if (!items.length) { sec.hidden = true; host.innerHTML = ""; return; }
    sec.hidden = false;
    host.innerHTML = '<div class="grid-3">' + items.map(function (it) { return deepCardHtml(cfg, it); }).join("") + "</div>";
  }
  function renderAllDeepdive() { weeklyCfgs().forEach(function (cfg) { renderDeepdive(cfg); }); }

  /* ── 서재: 리포트 읽기(read.html) ─────────────────────── */
  var readState = { item: null, bodyHtml: null, error: null };

  function stripFrontMatter(md) {
    return md.replace(/^﻿?---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  }
  function renderMarkdown(md) {
    var body = stripFrontMatter(md).replace(/^\s*#\s+.*(\r?\n|$)/, ""); // 선두 H1 제거(페이지 헤더가 제목 표시)
    if (typeof marked !== "undefined" && marked.parse) return marked.parse(body);
    return '<pre class="read__raw">' + body.replace(/[&<>]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c];
    }) + "</pre>";
  }
  function renderReport() {
    var host = document.querySelector("[data-read]");
    if (!host) return;
    var R = UI.readPage;
    if (readState.error) {
      host.innerHTML = '<p class="section-sub">' + t(readState.error === "notFound" ? R.notFound : R.error) + "</p>";
      return;
    }
    if (!readState.item) { host.innerHTML = '<p class="section-sub">' + t(R.loading) + "</p>"; return; }
    var it = readState.item;
    var meta = [it.date, it.category].filter(Boolean).join(" · ");
    var tags = (it.tags || []).map(function (x) { return '<span class="tag">#' + x + "</span>"; }).join("");
    var enNote = lang === "en" ? '<p class="read__langnote">' + discSvg() + "<span>" + t(R.koOnly) + "</span></p>" : "";
    host.innerHTML =
      '<article class="read">' +
        '<a class="nav__link read__back" href="library.html">' + t(R.back) + "</a>" +
        (it.category ? '<p class="eyebrow">' + it.category + "</p>" : "") +
        '<h1 class="read__title">' + it.title + "</h1>" +
        '<p class="read__meta">' + meta + "</p>" +
        (tags ? '<div class="card__meta read__tags">' + tags + "</div>" : "") +
        (it.abstract ? '<p class="read__abstract">' + it.abstract + "</p>" : "") +
        '<p class="read__disc">' + discSvg() + "<span>" + t(R.disclaimer) + "</span></p>" +
        enNote +
        '<div class="read__body">' + (readState.bodyHtml || "") + "</div>" +
      "</article>";
  }
  function loadReport() {
    if (!document.querySelector("[data-read]")) return;
    var id = new URLSearchParams(location.search).get("r");
    if (!id) { readState.error = "notFound"; renderReport(); return; }
    fetchLibraryItems().then(function (items) {
      var it = items.filter(function (x) { return x.id === id; })[0];
      if (!it) { readState.error = "notFound"; renderReport(); return; }
      readState.item = it;
      document.title = it.title + " — Briefing Signal Lab";
      if (it.body) {                       // 시트 인라인 본문 → .md fetch 없이 바로 렌더
        readState.bodyHtml = renderMarkdown(it.body);
        renderReport();
        return;
      }
      return fetch(it.file + "?cb=" + Date.now()).then(function (r) { return r.text(); }).then(function (md) {
        readState.bodyHtml = renderMarkdown(md);
        renderReport();
      });
    }).catch(function () { readState.error = "error"; renderReport(); });
  }

  function renderAll() {
    applyStaticI18n();
    subText();          // 구독 폼은 data-i18n이 아니라 placeholder/버튼이라 별도 갱신
    renderPoints();
    renderBriefings();
    renderCompare();
    renderLibrary();
    renderLibraryPage();
    renderLibraryStrip();
    renderAllWeekly();
    renderAllDeepdive();
    renderCalendar();
    renderReport();
    renderMarket();
    renderVisits();
    observeReveals();
  }

  /* 언어 전환 */
  function setLang(next) {
    lang = next;
    document.documentElement.setAttribute("lang", next);
    document.querySelectorAll(".lang button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === next));
    });
    renderAll();
    try { localStorage.setItem("bsl-lang", next); } catch (e) {}
  }

  /* 스크롤 리빌 */
  var io = null;
  function observeReveals() {
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var els = document.querySelectorAll(".reveal:not(.is-in)");
    if (reduce || !("IntersectionObserver" in window)) {
      els.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    }
    els.forEach(function (el) { io.observe(el); });
  }

  /* 방문 기록 비콘: VISITS_WEBAPP_URL 설정 시 이미지 비콘(GET)으로 방문 1건 기록.
   * 쿠키 없음·PII 없음. 방문자ID=localStorage 익명 난수(대략적 순방문 추정). 실패는 무시. */
  function logVisit() {
    if (typeof VISITS_WEBAPP_URL !== "string" || !VISITS_WEBAPP_URL) return;
    try {
      var id = localStorage.getItem("bsl-vid");
      if (!id) { id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem("bsl-vid", id); }
      var q = "?p=" + encodeURIComponent(location.pathname) +
              "&r=" + encodeURIComponent((document.referrer || "").slice(0, 120)) +
              "&id=" + encodeURIComponent(id) + "&t=" + Date.now();
      new Image().src = VISITS_WEBAPP_URL + q;
    } catch (e) { /* 무시 */ }
  }

  /* 방문 카운터(메인 페이지 푸터): visitCount를 현재 언어로 표시. lang 토글에도 반영. */
  var visitCount = null;
  function renderVisits() {
    var el = document.querySelector("[data-visits]");
    if (!el || visitCount == null) return;
    el.hidden = false;
    el.textContent = lang === "ko"
      ? " · 누적 방문 " + visitCount.toLocaleString() + "회"
      : " · " + visitCount.toLocaleString() + " visits";
  }
  /* 카운트 조회는 JSONP(Apps Script는 CORS로 fetch 불가). [data-visits] 있는 페이지에서만. */
  function loadVisitCount() {
    if (typeof VISITS_WEBAPP_URL !== "string" || !VISITS_WEBAPP_URL) return;
    if (!document.querySelector("[data-visits]")) return;
    window.__bslVisits = function (d) {
      if (d && typeof d.views === "number") { visitCount = d.views; renderVisits(); }
    };
    var s = document.createElement("script");
    s.src = VISITS_WEBAPP_URL + "?count=1&callback=__bslVisits&t=" + Date.now();
    s.onerror = function () { /* 무시 */ };
    (document.body || document.documentElement).appendChild(s);
  }

  /* 히어로 라인 draw-in: 실제 길이로 dasharray 설정 */
  function initSignalLine() {
    document.querySelectorAll(".hero__signal .signal-line").forEach(function (p) {
      try {
        var len = Math.ceil(p.getTotalLength());
        p.style.setProperty("--len", len);
      } catch (e) {}
    });
  }

  /* init */
  function init() {
    document.documentElement.classList.add("js");
    try { var saved = localStorage.getItem("bsl-lang"); if (saved === "en" || saved === "ko") lang = saved; } catch (e) {}
    applyLinks();
    initSubscribe();
    hideEmptyActions();   // initSubscribe가 중복 무료 버튼을 감춘 뒤라야 정확하다
    setLang(lang);
    if (document.getElementById("calendar")) loadCalSheet();
    loadReport();
    loadLibrary();
    loadMarket();
    loadWeeklySheet();
    logVisit();
    loadVisitCount();
    initSignalLine();
    document.querySelectorAll(".lang button").forEach(function (b) {
      b.addEventListener("click", function () { setLang(b.getAttribute("data-lang")); });
    });
    var libFilter = document.querySelector("[data-lib-filter]");
    if (libFilter) libFilter.addEventListener("click", function (e) {
      var b = e.target.closest("[data-filter]");
      if (!b) return;
      libState.filter = b.getAttribute("data-filter");
      renderLibraryPage();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
