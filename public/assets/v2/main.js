/* BSL 2.0 메인 (public/v2/index.html). 설계: docs/bsl-2.0-plan.md §2
 * 현행 script.js 는 쓰지 않는다 — 방문 비콘·실제 구독 전송이 함께 켜지기 때문이다. */
(function () {
  "use strict";
  var B = BSLV2, $ = function (id) { return document.getElementById(id); };
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.add("js");

  var esc = B.esc, getText = B.getText, fail = B.fail, state = B.state;

  /* ── 구독 버튼 → 오늘의 시황 구독 칸 (개발 중에는 어떤 폼도 전송하지 않는다) ── */
  document.querySelectorAll("[data-subscribe]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var input = $("today-email");
      input.focus({ preventScroll: true });
      input.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    });
  });
  document.querySelectorAll("[data-test-form]").forEach(function (f) {
    f.addEventListener("submit", function (e) { e.preventDefault(); });
  });

  /* ── 띠 떠오름(20%) ── */
  document.querySelectorAll(".reveal").forEach(function (el) {
    if (reduce || !window.IntersectionObserver) { el.classList.add("is-in"); return; }
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (x) { return x.isIntersecting; })) { el.classList.add("is-in"); io.disconnect(); }
    }, { threshold: 0.2 });
    io.observe(el);
  });

  /* ── 히어로 시그널 ── */
  var hero = $("hero"), bg = $("signal"), al = null, geo = null, drawn = false;
  var OP = [0.33, 0.2, 0.12];
  function drawSignal() {
    var W = hero.clientWidth, H = hero.clientHeight;
    var defs = al.lines.map(function (s, i) {
      var vs = s.pts.map(function (p) { return p[1]; }), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
      var top = H * (0.733 + i * 0.042), bot = H * (0.983 - i * 0.017);
      return { x: function (t) { return (t - al.t0) / (al.t1 - al.t0) * W; }, y: function (v) { return bot - (v - lo) / (hi - lo || 1) * (bot - top); } };
    });
    var d = al.lines.map(function (s, i) {
      return s.pts.map(function (p, j) { return (j ? "L" : "M") + defs[i].x(p[0]).toFixed(1) + " " + defs[i].y(p[1]).toFixed(1); }).join("");
    });
    var last = al.lines[0].pts[al.lines[0].pts.length - 1];
    /* 최신 점이 화면 끝에서 잘리지 않게 안쪽으로 */
    var lx = Math.min(defs[0].x(last[0]), W - 8), ly = defs[0].y(last[1]);
    bg.innerHTML =
      '<svg width="' + W + '" height="' + H + '" class="' + (drawn ? "" : "v2-draw") + '">' +
        '<defs><linearGradient id="v2ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--primary)" stop-opacity=".2"/><stop offset="1" stop-color="var(--primary)" stop-opacity="0"/></linearGradient></defs>' +
        '<path class="v2-fade v2-fade--area" fill="url(#v2ag)" d="' + d[0] + "L" + defs[0].x(last[0]).toFixed(1) + " " + H + "L0 " + H + 'Z"/>' +
        d.map(function (p, i) {
          /* 투명도는 <g> 에 — path 의 opacity 는 등장 애니메이션이 쓴다 */
          return '<g opacity="' + OP[i] + '"><path class="v2-line v2-line--' + (i + 1) + (i === 2 ? " v2-fade" : "") + '"' + (i < 2 && !drawn ? ' pathLength="1"' : "") + ' d="' + p + '"/></g>';
        }).join("") +
      "</svg>" +
      '<span class="v2-dot" style="left:' + lx + "px;top:" + ly + 'px"></span><span class="v2-dot v2-dot--ring" style="left:' + lx + "px;top:" + ly + 'px"></span>';
    geo = { W: W, H: H, y: defs[0].y };
    if (!drawn) setTimeout(function () { drawn = true; }, 2000);
  }
  getText("../assets/data/dashboard.json").then(JSON.parse).then(function (j) {
    al = B.alignSeries(j.series, ["ks11", "ixic", "sox"], 252);
    drawSignal();
    var base = al.lines[0].pts;
    $("signal-cap").textContent = "배경: " + al.lines.map(function (s) { return s.name; }).join(" · ") + " 최근 1년 · " +
      new Date(base[base.length - 1][0] * 1000).toISOString().slice(0, 10) + " 기준";
    if (window.ResizeObserver) new ResizeObserver(function () {
      if (geo.W !== hero.clientWidth || geo.H !== hero.clientHeight) drawSignal();
    }).observe(hero);
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) crosshair();
  }).catch(fail("히어로 시그널"));   // 배경일 뿐이라 화면에는 알리지 않는다

  function crosshair() {
    var xh = $("xh"), tip = $("xtip");
    hero.addEventListener("mousemove", function (e) {
      var x = e.clientX - hero.getBoundingClientRect().left;
      var at = B.valuesAt(al, al.t0 + x / geo.W * (al.t1 - al.t0));
      xh.hidden = tip.hidden = false;
      xh.style.left = x + "px";
      tip.innerHTML = '<div class="v2-xtip__d">' + at.date + "</div>" + at.vals.map(function (o) {
        return "<div><b>" + esc(o.name) + "</b> " + (o.v == null ? "—" : o.v.toLocaleString("ko-KR", { maximumFractionDigits: 2 })) + "</div>";
      }).join("");
      var w = tip.offsetWidth;
      tip.style.left = (x + 12 + w > geo.W ? x - 12 - w : x + 12) + "px";
      tip.style.top = Math.max(8, geo.y(at.vals[0].v) - tip.offsetHeight - 12) + "px";
    });
    hero.addEventListener("mouseleave", function () { xh.hidden = tip.hidden = true; });
  }

  /* ── 오늘의 시황 ── */
  function srcHtml(url) {
    var s = B.sourceOf(url);
    return s ? '<a class="v2-card__src" href="' + esc(s.href) + '" target="_blank" rel="noopener">출처 · ' + esc(s.host) + " ↗</a>"
      : '<span class="v2-card__src">출처 없음</span>';
  }
  getText(MARKET_DAILY_CSV).then(function (txt) {
    return B.pickRound(B.records(txt, ["날짜", "분류", "제목", "한줄", "출처URL"]), Date.now());
  }).catch(fail("시장-일일")).then(function (r) {
    var host = $("today-cards");
    if (!r) {
      $("today-title").textContent = "최근 시황";
      host.innerHTML = state("시황을 불러오지 못했습니다. 잠시 뒤 새로고침하거나 «시황 전체 보기»를 눌러 주세요.");
      return;
    }
    $("today-title").textContent = r.heading;
    $("today-round").textContent = r.round;
    host.innerHTML = r.cards.map(function (c) {
      if (!c.item) return '<article class="v2-card v2-card--empty"><span class="v2-card__cat">' + c.cat + '</span><p class="v2-card__line">이번 회차에는 ' + c.cat + " 소식이 없습니다.</p></article>";
      return '<article class="v2-card"><span class="v2-card__cat">' + c.cat + '</span><h3 class="v2-card__title">' + esc(c.item.title) +
        '</h3><p class="v2-card__line">' + esc(c.item.line) + "</p>" + srcHtml(c.item.url) + "</article>";
    }).join("");
  });

  /* ── 최신 발행물 · 맞춤 구독 — 주간 CSV 가 커서(3MB) 가까이 왔을 때만 받는다 ── */
  var GROUPS = [
    { cat: "기술", page: "../tech.html", domains: TECH_DOMAINS },
    { cat: "금융", page: "../finance.html", domains: FINANCE_DOMAINS },
    { cat: "경제", page: "../economy.html", domains: [{ id: "macro", label: { ko: "경제 매크로" } }] }
  ];
  var picked = { "ai-infra": true, "kr-equity": true, "macro": true }, weekly;   // undefined=받는 중, null=실패·없음

  function pubCard(kind, title, line, href, cta) {
    return '<article class="v2-card"><span class="v2-card__cat">' + esc(kind) + '</span><h3 class="v2-card__title">' + esc(title) +
      '</h3><p class="v2-card__line">' + esc(line) + '</p><a class="v2-card__src" href="' + esc(href) + '">' + cta + " →</a></article>";
  }
  function weeklyCard() {
    var lead, page;
    GROUPS.some(function (g) {
      return g.domains.some(function (d) { lead = B.leadOf(weekly, d.id); page = g.page; return lead && lead.head; });
    });
    if (!lead) { lead = weekly.items[0]; page = GROUPS[0].page; }
    return pubCard("주간 브리핑 · " + weekly.label, lead.title, lead.line, page, "신호 " + weekly.items.length + "건 보기");
  }
  function loadBelow() {
    var w = getText(WEEKLY_RELEASE_ITEMS_CSV).then(function (t) {
      return B.latestWeekly(B.records(t, ["issue_key", "revision", "분야", "유형", "제목ko", "한줄ko", "출처URL", "상태"]));
    }).catch(fail("주간-발행항목")).then(function (r) { weekly = r; renderPreview(); });
    Promise.all([B.fetchLibrary(), w]).then(function (a) {
      var reports = B.latestReports(a[0][0] || [], a[0][1] || [], weekly ? 2 : 3);
      var html = (weekly ? weeklyCard() : "") + reports.map(function (it) {
        return pubCard("서재" + (it.category ? " · " + it.category : "") + " · " + it.date, it.title, it.abstract,
          "../read.html?r=" + encodeURIComponent(it.id), "리포트 읽기");
      }).join("");
      $("latest-cards").innerHTML = html || state("발행물을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.");
    });
  }

  function renderPicker() {
    $("picker").innerHTML = GROUPS.map(function (g) {
      return '<fieldset class="v2-pick"><legend>' + g.cat + '</legend><div class="v2-pick__chips">' + g.domains.map(function (d) {
        return '<button type="button" class="tech-chip" data-domain="' + d.id + '" aria-pressed="' + !!picked[d.id] + '">' + esc(d.label.ko) + "</button>";
      }).join("") + "</div></fieldset>";
    }).join("");
  }
  function renderPreview() {
    var sel = [];
    GROUPS.forEach(function (g) { g.domains.forEach(function (d) { if (picked[d.id]) sel.push(d); }); });
    $("picked").textContent = sel.length ? "선택한 분야 " + sel.length + "개: " + sel.map(function (d) { return d.label.ko; }).join(", ") : "분야를 하나 이상 골라 주세요.";
    if (weekly === undefined) return;
    if (weekly) $("preview-title").textContent = "맞춤 미리보기 · " + weekly.label;
    $("preview").innerHTML = !weekly ? state("주간 브리핑을 불러오지 못해 미리보기를 보여 드릴 수 없습니다.")
      : !sel.length ? state("분야를 고르면 여기에 미리보기가 나타납니다.")
      : sel.map(function (d) {
          var it = B.leadOf(weekly, d.id), n = weekly.items.filter(function (i) { return i.domain === d.id; }).length;
          return '<article class="v2-pv"><span class="v2-pv__dom">' + esc(d.label.ko) + (n ? " · " + n + "건 중 1건" : "") + "</span>" +
            (it ? '<h4 class="v2-pv__title">' + esc(it.title) + '</h4><p class="v2-pv__line">' + esc(it.line) + "</p>"
                : '<p class="v2-pv__line">이번 주에는 이 분야 신호가 없습니다.</p>') + "</article>";
        }).join("");
  }
  $("picker").addEventListener("click", function (e) {
    var b = e.target.closest("[data-domain]");
    if (!b) return;
    var id = b.getAttribute("data-domain");
    picked[id] = !picked[id];
    b.setAttribute("aria-pressed", String(picked[id]));
    renderPreview();
  });
  renderPicker();
  renderPreview();

  if (!window.IntersectionObserver) loadBelow();
  else {
    var near = new IntersectionObserver(function (es) {
      if (es.some(function (x) { return x.isIntersecting; })) { near.disconnect(); loadBelow(); }
    }, { rootMargin: "400px" });
    near.observe($("latest"));
  }
})();
