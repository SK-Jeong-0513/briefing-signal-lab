/* BSL 2.0 대시보드 «시장 개요» 탭 (public/v2/dashboard.html). 설계: docs/bsl-2.0-plan.md §3
 * 데이터는 assets/data/dashboard.json 만 읽는다. 권장 비중·신호등·매수/매도 표현을 넣지 않는다(BSL §6). */
(function () {
  "use strict";
  var B = BSLV2, esc = B.esc, $ = function (id) { return document.getElementById(id); };

  function spark(vs) {
    if (!vs || vs.length < 2) return "";
    var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    var pts = vs.map(function (v, i) { return (i / (vs.length - 1) * 100).toFixed(2) + "," + (22 - (v - lo) / (hi - lo || 1) * 20).toFixed(2); }).join(" ");
    return '<svg class="v2-spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '" vector-effect="non-scaling-stroke"/></svg>';
  }
  function chg(q) {
    var c = B.fmtChg(q.chg, q.chgUnit);
    return '<span class="v2-chg v2-chg--' + c.dir + '">' + c.text + "</span>";
  }
  function failed(key) {
    return '<div class="v2-mi"><p class="v2-mi__name">' + esc(key) + '</p><p class="v2-mi__fail">수집 실패</p></div>';
  }
  /* 카드 기준일과 다른 값(미국 장 D-1 등)은 자기 날짜를 따로 적는다. */
  function item(q, key, asof) {
    if (!q) return failed(key);
    return '<div class="v2-mi"><p class="v2-mi__name">' + esc(q.name) + "</p>" +
      '<p class="v2-mi__val">' + esc(B.fmtVal(q.v, q.unit)) + " " + chg(q) + "</p>" + spark(q.spark) +
      (q.date !== asof ? '<p class="v2-mi__d">' + esc(q.date) + " 기준</p>" : "") + "</div>";
  }
  function card(title, asof, body, cls) {
    return '<section class="v2-mcard' + (cls ? " " + cls : "") + '"><div class="v2-mcard__head"><h2 class="v2-mcard__title">' + esc(title) + "</h2>" +
      (asof ? '<span class="v2-mcard__asof">기준 ' + esc(asof) + "</span>" : "") + "</div>" + body + "</section>";
  }
  function group(series, keys, note) {
    var qs = keys.map(function (k) { return B.quote(series, k); }), asof = B.asOf(qs);
    return { asof: asof, body: '<div class="v2-mgrid">' + qs.map(function (q, i) { return item(q, keys[i], asof); }).join("") + "</div>" +
      (note ? '<p class="v2-mcard__note">' + esc(note) + "</p>" : "") };
  }

  /* 시장 체력: 값·추세선·날짜만(전일 대비 % 는 종목 수에 맞지 않아 넣지 않는다). */
  function health(s) {
    var keys = ["adr_kospi", "hi52_kospi", "lo52_kospi"];
    var qs = keys.map(function (k) { return B.quote(s, k); }), asof = B.asOf(qs);
    var n = qs.reduce(function (a, q) { return a || (q && s[q.key].n) || 0; }, 0);
    return card("시장 체력 (코스피)", asof, '<div class="v2-mgrid">' + qs.map(function (q, i) {
      if (!q) return failed(keys[i]);
      return '<div class="v2-mi"><p class="v2-mi__name">' + esc(q.name) + '</p><p class="v2-mi__val">' + esc(B.fmtVal(q.v, q.unit)) + "</p>" + spark(q.spark) +
        (q.date !== asof ? '<p class="v2-mi__d">' + esc(q.date) + " 기준</p>" : "") + "</div>";
    }).join("") + "</div>" +
      '<p class="v2-mcard__note">출처 금융위원회 주식시세정보(공공데이터포털) · 코스피 보통주' + (n ? " " + n + "종목" : "") +
      " · ADR = 최근 20거래일 상승 종목 수 합 ÷ 하락 종목 수 합 × 100 · 52주 = 직전 250거래일 고가·저가와 비교(상장 52주 미만 제외) · 수정주가가 아니어서 액면분할 종목이 섞일 수 있음 · 기준일 다음 영업일 오후에 공개되어 다른 카드보다 늦음</p>");
  }

  /* 코스피 업종: 사실만 적는다(«강세 업종» 같은 판단 라벨 없음, BSL §6). 정렬 상태는 주소 ?ks=&kd= */
  var KCOLS = [["name", "업종"], ["close", "종가"], ["flt", "당일"], ["chg20", "20거래일"], ["pos", "52주 위치"]];
  var kst = B.ksecState(location.search), ksec = null;
  function pct(v) {
    if (v === null) return '<span class="v2-chg v2-chg--flat">—</span>';
    var c = B.fmtChg(v, "%");
    return '<span class="v2-chg v2-chg--' + c.dir + '">' + c.text + "</span>";
  }
  function sectorCard() {
    var rows = B.sortSectors(B.sectorRows(ksec), kst.sort, kst.dir), def = kst.sort === B.KSEC_DEFAULT.sort && kst.dir === B.KSEC_DEFAULT.dir;
    if (!rows.length) return card("코스피 업종", "", '<p class="v2-mi__fail">수집 실패</p>', "v2-mcard--wide");
    var head = KCOLS.map(function (c) {
      if (c[0] === "close") return '<th scope="col" class="v2-ksec__close">' + c[1] + "</th>";
      var on = kst.sort === c[0];
      return '<th scope="col" aria-sort="' + (on ? kst.dir + "ending" : "none") + '"><button type="button" data-ksort="' + c[0] + '">' + c[1] +
        ' <span class="v2-sort' + (on ? " is-on" : "") + '" aria-hidden="true">' + (on ? (kst.dir === "asc" ? "▲" : "▼") : "⇅") + "</span></button></th>";
    }).join("");
    var body = rows.map(function (r) {
      var pos = r.pos === null ? "—" : '<span class="v2-ksec__bar" aria-hidden="true"><i style="left:' + r.pos.toFixed(1) + '%"></i></span><b>' + Math.round(r.pos) + "</b>";
      return "<tr><th scope=\"row\">" + esc(r.name) + '</th><td class="v2-ksec__close">' + esc(B.fmtVal(r.close, "pt")) + "</td><td>" + pct(r.flt) + "</td><td>" + pct(r.chg20) +
        '</td><td class="v2-ksec__pos">' + pos + "</td></tr>";
    }).join("");
    return card("코스피 업종", ksec.asOf,
      (def ? "" : '<p class="v2-ksec__reset"><button type="button" class="v2-link" data-ksort="">기본 정렬로 되돌리기</button></p>') +
      '<div class="v2-ksec__wrap"><table class="v2-ksec"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>" +
      '<p class="v2-mcard__note">출처 금융위원회 지수시세정보(공공데이터포털, 공공누리 제1유형) · 코스피 업종 지수 ' + rows.length + "개(겹치는 «제조» · «보험» · «증권» 제외 — 보험 · 증권은 «금융»에 포함) · " +
      "당일 = 전 거래일 대비 등락률 · 20거래일 = 20거래일 전 종가 대비 · 52주 위치 = 최근 250거래일 종가 최저 0 ~ 최고 100 · 기준일 다음 영업일 오후에 공개되어 다른 카드보다 늦음 · 개인 · 기관 매매는 공개 API 가 없어 싣지 않음</p>", "v2-mcard--wide");
  }
  function drawSectors() {
    var el = document.getElementById("ksec-card");
    if (el) el.outerHTML = '<div id="ksec-card" class="v2-mcard--wide">' + sectorCard() + "</div>";
    var q = new URLSearchParams(location.search);
    if (kst.sort === B.KSEC_DEFAULT.sort && kst.dir === B.KSEC_DEFAULT.dir) { q.delete("ks"); q.delete("kd"); } else { q.set("ks", kst.sort); q.set("kd", kst.dir); }
    var qs = q.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }
  $("mcards").addEventListener("click", function (e) {
    var b = e.target.closest("[data-ksort]"); if (!b) return;
    var k = b.getAttribute("data-ksort");
    kst = !k ? { sort: B.KSEC_DEFAULT.sort, dir: B.KSEC_DEFAULT.dir } : { sort: k, dir: kst.sort === k ? (kst.dir === "asc" ? "desc" : "asc") : (k === "name" ? "asc" : "desc") };
    drawSectors();
  });

  function ticker(series) {
    var html = B.TICKER.map(function (k) {
      var q = B.quote(series, k);
      if (!q) return '<span class="v2-tick"><b>' + esc(k) + '</b> <span class="v2-mi__fail">수집 실패</span></span>';
      return '<span class="v2-tick"><b>' + esc(q.name) + "</b> " + esc(B.fmtVal(q.v, q.unit)) + " " + chg(q) + "</span>";
    }).join("");
    /* 이음매 없이 돌도록 같은 줄을 한 번 더(읽기 도구에는 숨김) */
    $("ticker-track").innerHTML = '<div class="v2-ticker__set">' + html + '</div><div class="v2-ticker__set" aria-hidden="true">' + html + "</div>";
  }

  function render(j) {
    var s = j.series || {};
    ticker(s);
    var rates = group(s, B.RATES), assets = group(s, B.ASSETS);
    var f = B.flowSum(s, B.FLOW, 20), flow;
    if (!f) flow = card("외국인 순매수(유가증권)", "", '<p class="v2-mi__fail">수집 실패</p>');
    else flow = card("외국인 순매수(유가증권)", f.date,
      '<div class="v2-mgrid">' +
        '<div class="v2-mi"><p class="v2-mi__name">최근 거래일</p><p class="v2-mi__val v2-chg--' + (f.v > 0 ? "up" : f.v < 0 ? "down" : "flat") + '">' + esc(B.fmtVal(f.v, f.unit)) + "</p>" + spark(f.spark) + "</div>" +
        '<div class="v2-mi"><p class="v2-mi__name">최근 ' + f.days + '거래일 합계</p><p class="v2-mi__val v2-chg--' + (f.sum > 0 ? "up" : f.sum < 0 ? "down" : "flat") + '">' + esc(B.fmtVal(f.sum, f.unit)) + "</p></div>" +
      '</div><p class="v2-mcard__note">한국은행 ECOS 802Y001 · 단위 억원 · 추세선은 최근 60거래일 일별 값</p>');
    ksec = j.krsectors || null;
    $("mcards").innerHTML =
      '<div id="ksec-card" class="v2-mcard--wide"></div>' +
      health(s) +
      card("금리", rates.asof, rates.body) +
      card("달러 · 원자재 · 자산", assets.asof, assets.body) +
      flow;
    drawSectors();
    $("dash-updated").textContent = j.updated ? "데이터 갱신 " + j.updated + " · 추세선은 최근 60개 값" : "";
  }

  B.getText("../assets/data/dashboard.json").then(JSON.parse).then(render).catch(function (e) {
    B.fail("dashboard.json")(e);
    $("ticker-track").innerHTML = '<span class="v2-tick v2-mi__fail">시세를 불러오지 못했습니다</span>';
    $("mcards").innerHTML = B.state("지표를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.");
  });
})();
