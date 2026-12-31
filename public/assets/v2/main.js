/* BSL 2.0 메인 (public/v2/index.html). 설계: docs/bsl-2.0-plan.md §2
 * 위쪽 = 데이터 고르기(순수 함수, tests/test_v2_main.js 가 잠근다) · 아래쪽 = 화면.
 * 현행 script.js 는 쓰지 않는다 — 방문 비콘·실제 구독 전송이 함께 켜지기 때문이다. */
var BSLV2 = (function () {
  "use strict";
  var DAY = 86400000;
  var CATS = ["기술", "금융", "경제"];
  var PERIODS = { "장전": { rank: 1, time: "07:00" }, "장중": { rank: 2, time: "13:00" }, "마감": { rank: 3, time: "19:00" } };

  function parseCsv(text) {
    var rows = [], row = [], cur = "", inQ = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c !== '"') cur += c;
        else if (text[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else if (c === '"') inQ = true;
      else if (c === ",") { row.push(cur); cur = ""; }
      else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
      else if (c !== "\r") cur += c;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  /* 헤더 이름 그대로의 객체 배열. 필요한 열이 없으면(오류 HTML·헤더 변경) 빈 목록이 아니라 실패로 던진다. */
  function records(text, required) {
    var rows = parseCsv(text.replace(/^\uFEFF/, ""));
    var head = (rows.shift() || []).map(function (h) { return h.trim(); });
    required.forEach(function (k) { if (head.indexOf(k) < 0) throw new Error("CSV 열 없음: " + k); });
    return rows.map(function (r) {
      var o = {};
      head.forEach(function (h, i) { o[h] = (r[i] || "").trim(); });
      return o;
    });
  }

  function kstDate(ms) { return new Date(ms + 9 * 3600000).toISOString().slice(0, 10); }

  /* 가장 최근 회차에서 분야별 1장. 그 회차에 없는 분야는 item=null(다른 회차로 몰래 채우지 않는다). */
  function pickRound(rows, nowMs) {
    var today = kstDate(nowMs), best = null;
    var list = rows.map(function (o) {
      var m = /^\s*\[([^\]]+)\]\s*/.exec(o["제목"] || ""), name = m ? m[1].trim() : "";
      var p = PERIODS[name];
      return { date: o["날짜"], cat: o["분류"], period: p ? name : "", rank: p ? p.rank : 0,
        title: p ? o["제목"].slice(m[0].length) : o["제목"], line: o["한줄"] || "", url: o["출처URL"] || "" };
    }).filter(function (o) {
      return /^\d{4}-\d{2}-\d{2}$/.test(o.date) && o.date <= today && o.title && CATS.indexOf(o.cat) >= 0;
    });
    list.forEach(function (o) {
      if (!best || o.date > best.date || (o.date === best.date && o.rank > best.rank)) best = o;
    });
    if (!best) return null;
    var heading = best.date === today ? "오늘의 시황"
      : best.date === kstDate(nowMs - DAY) ? "어제 " + (best.period ? best.period + " " : "") + "시황"
      : "최근 시황";
    return {
      heading: heading,
      round: best.date.slice(5) + (best.period ? " " + PERIODS[best.period].time + " " + best.period : "") + " 회차",
      cards: CATS.map(function (cat) {
        return { cat: cat, item: list.filter(function (o) { return o.cat === cat && o.date === best.date && o.rank === best.rank; })[0] || null };
      })
    };
  }

  function sourceOf(url) {
    if (!/^https?:\/\//i.test(url || "")) return null;
    try { var u = new URL(url); return { href: u.href, host: u.hostname.replace(/^www\./, "") }; } catch (e) { return null; }
  }

  /* 최신 published 호의 가장 높은 revision. */
  function latestWeekly(rows) {
    var pub = rows.filter(function (o) { return o["상태"].toLowerCase() === "published" && /^\d{4}-W\d{2}$/.test(o["issue_key"]) && o["제목ko"]; });
    if (!pub.length) return null;
    var issue = pub.reduce(function (a, o) { return o["issue_key"] > a ? o["issue_key"] : a; }, "");
    pub = pub.filter(function (o) { return o["issue_key"] === issue; });
    var rev = Math.max.apply(null, pub.map(function (o) { return parseInt(o["revision"], 10) || 1; }));
    var items = pub.filter(function (o) { return (parseInt(o["revision"], 10) || 1) === rev; }).map(function (o) {
      return { domain: o["분야"], head: o["유형"].toLowerCase() === "headliner", title: o["제목ko"], line: o["한줄ko"], url: o["출처URL"] || "" };
    });
    return { issue: issue, label: weekLabel(issue), items: items };
  }
  /* "2026-W53" → "2026년 53주 (12월 28일)" — 괄호는 그 ISO 주의 월요일 */
  function weekLabel(key) {
    var y = +key.slice(0, 4), w = +key.slice(6);
    var jan4 = Date.UTC(y, 0, 4), dow = new Date(jan4).getUTCDay() || 7;
    var mon = new Date(jan4 + (1 - dow + (w - 1) * 7) * DAY);
    return y + "년 " + w + "주 (" + (mon.getUTCMonth() + 1) + "월 " + mon.getUTCDate() + "일)";
  }
  /* 분야마다 대표 1건: 헤드라이너 우선, 없으면 첫 신호. */
  function leadOf(weekly, domain) {
    var its = weekly.items.filter(function (i) { return i.domain === domain; });
    return its.filter(function (i) { return i.head; })[0] || its[0] || null;
  }

  function plain(s) {
    return String(s || "").replace(/^\s*#+\s*/, "").replace(/\*\*|`/g, "").replace(/\\([\\~*_\-.()\[\]])/g, "$1").trim();
  }
  /* library.json + 서재 시트, 같은 id 는 시트 우선(현행 fetchLibraryItems 와 같은 규칙) → 최신 리포트 n건. */
  function latestReports(files, sheet, n) {
    var by = {};
    files.concat(sheet).forEach(function (it) { if (it.id && it.title) by[it.id] = it; });
    return Object.keys(by).map(function (k) { return by[k]; })
      .filter(function (it) { return it.type !== "note"; })
      .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); }).slice(0, n);
  }
  function sheetReports(rows) {
    return rows.map(function (o) {
      return { id: o["id"], title: o["제목"], type: o["유형"].toLowerCase() === "note" ? "note" : "report", category: o["분류"], date: o["발행일"], abstract: o["요약"] };
    });
  }

  /* 첫 시리즈의 최근 n거래일 구간에 나머지를 날짜로 맞춘다(한국·미국 휴장일이 달라 순번으로 겹치면 날짜가 어긋난다). */
  function alignSeries(series, keys, n) {
    var pts = keys.map(function (k) {
      var s = series[k];
      return { name: s.name, pts: s.t.map(function (t, i) { return [t, s.v[i]]; }).filter(function (p) { return typeof p[1] === "number"; }) };
    });
    pts[0].pts = pts[0].pts.slice(-n);
    var t0 = pts[0].pts[0][0], t1 = t0;
    pts.forEach(function (s) {
      s.pts = s.pts.filter(function (p) { return p[0] >= t0; });
      t1 = Math.max(t1, s.pts[s.pts.length - 1][0]);
    });
    return { t0: t0, t1: t1, lines: pts };
  }
  /* 시각 t 에 가장 가까운 첫 시리즈 거래일과, 그날까지의 나머지 최근 값. */
  function valuesAt(al, t) {
    var base = al.lines[0].pts, j = 0;
    base.forEach(function (p, i) { if (Math.abs(p[0] - t) < Math.abs(base[j][0] - t)) j = i; });
    var tj = base[j][0];
    return { t: tj, date: new Date(tj * 1000).toISOString().slice(0, 10), vals: al.lines.map(function (s) {
      var v = null;
      s.pts.forEach(function (p) { if (p[0] <= tj) v = p[1]; });
      return { name: s.name, v: v };
    }) };
  }

  return { records: records, pickRound: pickRound, sourceOf: sourceOf, latestWeekly: latestWeekly, weekLabel: weekLabel, leadOf: leadOf,
    plain: plain, latestReports: latestReports, sheetReports: sheetReports, alignSeries: alignSeries, valuesAt: valuesAt };
})();

if (typeof module !== "undefined" && module.exports) module.exports = BSLV2;
else (function () {
  "use strict";
  var B = BSLV2, $ = function (id) { return document.getElementById(id); };
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.add("js");

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function getText(url) {
    if (!url) return Promise.reject(new Error("주소 미설정"));
    return fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); });
  }
  function fail(what) { return function (e) { console.error("[v2] " + what + " 실패:", e); return null; }; }
  function state(msg) { return '<p class="v2-state">' + esc(msg) + "</p>"; }

  /* ── 헤더 ── */
  var hdr = $("hdr");
  function measure() { document.documentElement.style.setProperty("--v2-hdr", hdr.offsetHeight + "px"); }
  measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe(hdr);
  function stuck() { hdr.classList.toggle("is-stuck", scrollY > 0); }
  addEventListener("scroll", stuck, { passive: true });
  stuck();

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
    var files = getText("../assets/data/library.json").then(function (t) { return JSON.parse(t).items; }).catch(fail("library.json"));
    var sheet = getText(LIBRARY_SHEET_CSV).then(function (t) {
      return B.sheetReports(B.records(t, ["id", "유형", "분류", "발행일", "제목", "요약"]));
    }).catch(fail("서재 시트"));
    Promise.all([files, sheet, w]).then(function (a) {
      var reports = B.latestReports(a[0] || [], a[1] || [], weekly ? 2 : 3);
      var html = (weekly ? weeklyCard() : "") + reports.map(function (it) {
        return pubCard("서재" + (it.category ? " · " + it.category : "") + " · " + it.date, B.plain(it.title), B.plain(it.abstract),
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
