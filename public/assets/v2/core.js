/* BSL 2.0 공통 — 데이터 고르기(순수 함수, tests/test_v2_*.js 가 잠근다)와 모든 v2 화면이 쓰는 헤더 동작.
 * 설계: docs/bsl-2.0-plan.md */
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
    return String(s || "").replace(/^\s*#+\s*/, "").replace(/\*\*|`|#{2,}/g, "").replace(/\\([\\~*_\-.()\[\]])/g, "$1").replace(/\s+/g, " ").trim();
  }
  /* library.json + 서재 시트 → 같은 id 는 시트 우선(현행 fetchLibraryItems 와 같은 규칙), 최신순.
   * 태그는 «#AI» 와 «AI» 가 섞여 있어 # 을 떼고, 시트 태그는 현행처럼 쉼표·가운뎃점으로 나눈다. */
  function mergeLibrary(files, sheet) {
    var by = {};
    files.concat(sheet).forEach(function (it) {
      if (!it.id || !it.title) return;
      by[it.id] = { id: it.id, title: plain(it.title), type: it.type === "note" ? "note" : "report", category: it.category || "", date: it.date || "", abstract: plain(it.abstract),
        tags: (it.tags || []).map(function (t) { return t.trim().replace(/^#+\s*/, ""); }).filter(function (t, i, a) { return t && a.indexOf(t) === i; }) };
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.date.localeCompare(a.date); });
  }
  /* 글 링크: 배포 빌드가 만든 정적 페이지(library/pages.json 의 ids)가 있으면 그 주소, 없으면 read.html.
   * 둘 다 /v2/ 와 /library/ 처럼 한 단계 아래 페이지에서 부른다. */
  function readHref(id, pages) {
    return pages && pages.indexOf(id) >= 0 ? "../library/" + encodeURIComponent(id) + ".html" : "../read.html?r=" + encodeURIComponent(id);
  }
  function latestReports(files, sheet, n) {
    return mergeLibrary(files, sheet).filter(function (it) { return it.type !== "note"; }).slice(0, n);
  }
  function sheetReports(rows) {
    return rows.map(function (o) {
      return { id: o["id"], title: o["제목"], type: o["유형"].toLowerCase(), category: o["분류"], date: o["발행일"], abstract: o["요약"], tags: (o["태그"] || "").split(/[,·]/) };
    });
  }

  /* ── 자료실 목록: 주소(?q=&type=&cat=&tag=&sort=&dir=&page=) ↔ 상태, 필터 → 정렬 → 15줄 페이지 ── */
  var PAGE = 15, SORTS = { date: "desc", title: "asc", cat: "asc", type: "asc" };   // 값 = 처음 눌렀을 때 방향
  function libState(search) {
    var p = new URLSearchParams(search), sort = SORTS.hasOwnProperty(p.get("sort")) ? p.get("sort") : "date", dir = p.get("dir");
    return { q: p.get("q") || "", type: p.get("type") || "", cat: p.get("cat") || "", tag: p.get("tag") || "",
      sort: sort, dir: dir === "asc" || dir === "desc" ? dir : SORTS[sort], page: Math.max(1, parseInt(p.get("page"), 10) || 1) };
  }
  function libQuery(st) {
    var p = new URLSearchParams();
    ["q", "type", "cat", "tag"].forEach(function (k) { if (st[k]) p.set(k, st[k]); });
    if (st.sort !== "date" || st.dir !== "desc") { p.set("sort", st.sort); p.set("dir", st.dir); }
    if (st.page > 1) p.set("page", st.page);
    var s = p.toString();
    return s ? "?" + s : "";
  }
  function libView(items, st) {
    var q = st.q.trim().toLowerCase(), f = { date: "date", title: "title", cat: "category", type: "type" }[st.sort], sign = st.dir === "desc" ? -1 : 1;
    var hit = items.filter(function (it) {
      return (!st.type || it.type === st.type) && (!st.cat || it.category === st.cat) && (!st.tag || it.tags.indexOf(st.tag) >= 0) &&
        (!q || [it.title, it.abstract, it.tags.join(" ")].join(" ").toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) {
      if (!a[f] || !b[f]) return (a[f] ? 0 : 1) - (b[f] ? 0 : 1);   // 빈 값은 방향과 무관하게 뒤로
      return sign * a[f].localeCompare(b[f], "ko");
    });
    var pages = Math.max(1, Math.ceil(hit.length / PAGE)), page = Math.min(st.page, pages), from = (page - 1) * PAGE;
    return { rows: hit.slice(from, from + PAGE), from: from, count: hit.length, total: items.length, page: page, pages: pages };
  }
  /* 드롭다운 값: 실제 데이터에 있는 것만, 많은 순 */
  function facet(items, get) {
    var n = {};
    items.forEach(function (it) { [].concat(get(it)).forEach(function (v) { if (v) n[v] = (n[v] || 0) + 1; }); });
    return Object.keys(n).map(function (v) { return { v: v, n: n[v] }; }).sort(function (a, b) { return b.n - a.n || a.v.localeCompare(b.v, "ko"); });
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

  /* ── 대시보드 «시장 개요»: 최근 값과 직전 값 대비. 금리(단위 % · %p)는 bp, 나머지는 %. ── */
  var TICKER = ["kospi_kr", "kosdaq_kr", "gspc", "ixic", "dji", "sox", "dxy", "wti", "gold", "btc"];
  var RATES = ["dgs2", "dgs10", "kr10y", "krus10"], ASSETS = ["usdkrw", "dxy", "wti", "gold", "btc"], FLOW = "frgn_net";
  function numPts(s) {
    return (s.t || []).map(function (t, i) { return [t, s.v[i]]; }).filter(function (p) { return typeof p[1] === "number" && isFinite(p[1]); });
  }
  function isoDay(t) { return new Date(t * 1000).toISOString().slice(0, 10); }
  /* 값이 2개 미만이거나 키가 없으면 null — 화면이 «수집 실패»로 보인다(0 으로 채우지 않는다). */
  function quote(series, key, n) {
    var s = series && series[key];
    if (!s) return null;
    var pts = numPts(s);
    if (pts.length < 2) return null;
    var a = pts[pts.length - 2][1], b = pts[pts.length - 1][1], bp = s.unit === "%" || s.unit === "%p";
    return { key: key, name: s.name, unit: s.unit, v: b, date: isoDay(pts[pts.length - 1][0]), chgUnit: bp ? "bp" : "%",
      chg: bp ? Math.round((b - a) * 1000) / 10 : (a ? (b - a) / Math.abs(a) * 100 : null),
      spark: pts.slice(-(n || 60)).map(function (p) { return p[1]; }) };
  }
  /* 최근 거래일 값과 최근 n거래일 합계. days 가 n 보다 작으면 화면이 그 수를 그대로 적는다. */
  function flowSum(series, key, n) {
    var s = series && series[key];
    if (!s) return null;
    var pts = numPts(s);
    if (!pts.length) return null;
    var win = pts.slice(-n);
    return { key: key, name: s.name, unit: s.unit, v: pts[pts.length - 1][1], date: isoDay(pts[pts.length - 1][0]), days: win.length,
      sum: win.reduce(function (a, p) { return a + p[1]; }, 0), spark: pts.slice(-60).map(function (p) { return p[1]; }) };
  }
  function asOf(list) {
    return list.reduce(function (d, q) { return q && q.date > d ? q.date : d; }, "");
  }
  function comma(v, dec) { return v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function fmtVal(v, unit) {
    if (unit === "%") return v.toFixed(2) + "%";
    if (unit === "%p") return (v > 0 ? "+" : "") + v.toFixed(2) + "%p";
    if (unit === "ADR") return v.toFixed(1);
    if (unit === "종목") return comma(Math.round(v), 0) + "종목";
    if (unit === "원") return comma(v, 1) + "원";
    if (unit === "억원") return (v > 0 ? "+" : "") + comma(Math.round(v), 0) + "억원";
    var s = comma(v, Math.abs(v) >= 10000 ? 0 : 2);
    return unit === "$" ? "$" + s : s;
  }
  /* ── 코스피 업종(dashboard.json krsectors): 당일 · 20거래일 · 52주 위치. 계산 못 하는 값은 null(0 으로 채우지 않는다). ── */
  var KSEC_SORTS = { flt: 1, chg20: 1, pos: 1, name: 1 }, KSEC_DEFAULT = { sort: "flt", dir: "desc" };
  function sectorRows(ks) {
    return ((ks && ks.items) || []).map(function (it) {
      var v = it.v || [];
      return { name: it.name, close: it.close, flt: typeof it.flt === "number" ? it.flt : null,
        chg20: v.length >= 21 && v[v.length - 21] ? (v[v.length - 1] / v[v.length - 21] - 1) * 100 : null,
        pos: it.hi > it.lo ? (it.close - it.lo) / (it.hi - it.lo) * 100 : null, w: it.w, spark: v };
    });
  }
  /* 안정 정렬, null 은 방향과 무관하게 뒤로. 정렬 키는 KSEC_SORTS 만(주소로 들어온 임의 값 차단). */
  function sortSectors(rows, sort, dir) {
    if (!KSEC_SORTS[sort]) { sort = KSEC_DEFAULT.sort; dir = KSEC_DEFAULT.dir; }
    var m = dir === "asc" ? 1 : -1;
    return rows.map(function (r, i) { return [r, i]; }).sort(function (a, b) {
      var x = a[0][sort], y = b[0][sort];
      if (x === null || y === null) return x === y ? a[1] - b[1] : x === null ? 1 : -1;
      var c = sort === "name" ? x.localeCompare(y, "ko") : x - y;
      return c ? c * m : a[1] - b[1];
    }).map(function (p) { return p[0]; });
  }
  function ksecState(search) {
    var p = new URLSearchParams(search || ""), s = p.get("ks"), d = p.get("kd");
    return KSEC_SORTS[s] ? { sort: s, dir: d === "asc" ? "asc" : "desc" } : { sort: KSEC_DEFAULT.sort, dir: KSEC_DEFAULT.dir };
  }

  /* 한국식: 오르면 up(빨강 ▲), 내리면 down(파랑 ▼). */
  function fmtChg(chg, unit) {
    if (chg === null || !isFinite(chg)) return { text: "—", dir: "flat" };
    var dec = unit === "bp" ? 1 : 2, r = +chg.toFixed(dec);
    if (r === 0) return { text: "0" + (unit === "bp" ? "bp" : ".00%"), dir: "flat" };
    return { text: (r > 0 ? "▲ " : "▼ ") + Math.abs(r).toFixed(dec) + (unit === "bp" ? "bp" : "%"), dir: r > 0 ? "up" : "down" };
  }

  return { KSEC_DEFAULT: KSEC_DEFAULT, sectorRows: sectorRows, sortSectors: sortSectors, ksecState: ksecState,
    TICKER: TICKER, RATES: RATES, ASSETS: ASSETS, FLOW: FLOW, quote: quote, flowSum: flowSum, asOf: asOf, fmtVal: fmtVal, fmtChg: fmtChg,
    records: records, pickRound: pickRound, sourceOf: sourceOf, latestWeekly: latestWeekly, weekLabel: weekLabel, leadOf: leadOf,
    plain: plain, readHref: readHref, mergeLibrary: mergeLibrary, libState: libState, libQuery: libQuery, libView: libView, facet: facet, SORTS: SORTS, latestReports: latestReports, sheetReports: sheetReports, alignSeries: alignSeries, valuesAt: valuesAt };
})();

if (typeof module !== "undefined" && module.exports) module.exports = BSLV2;
else (function (B) {
  "use strict";
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function getText(url) {
    if (!url) return Promise.reject(new Error("주소 미설정"));
    return fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); });
  }
  function fail(what) { return function (e) { console.error("[v2] " + what + " 실패:", e); return null; }; }
  function state(msg) { return '<p class="v2-state">' + esc(msg) + "</p>"; }

  B.esc = esc; B.getText = getText; B.fail = fail; B.state = state;
  /* 서재 두 소스를 함께 받는다. 실패한 소스는 null — 화면이 «일부만 보인다»고 알릴 수 있게. */
  B.fetchLibrary = function () {
    return Promise.all([
      getText("../assets/data/library.json").then(function (t) { return JSON.parse(t).items; }).catch(fail("library.json")),
      getText(LIBRARY_SHEET_CSV).then(function (t) { return sheetRows(t); }).catch(fail("서재 시트"))
    ]);
  };
  /* 정적 글 목록 — 없거나 못 받으면 null(링크가 read.html 로 간다). 로컬·미리보기에는 원래 없다. */
  B.fetchPages = function () {
    return getText("../library/pages.json").then(function (t) { return JSON.parse(t).ids; }).catch(function () { return null; });
  };
  function sheetRows(t) { return B.sheetReports(B.records(t, ["id", "유형", "분류", "발행일", "제목", "요약", "태그"])); }

  /* ── 헤더 ── */
  var hdr = document.getElementById("hdr");
  function measure() { document.documentElement.style.setProperty("--v2-hdr", hdr.offsetHeight + "px"); }
  measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe(hdr);
  function stuck() { hdr.classList.toggle("is-stuck", scrollY > 0); }
  addEventListener("scroll", stuck, { passive: true });
  stuck();
})(BSLV2);
