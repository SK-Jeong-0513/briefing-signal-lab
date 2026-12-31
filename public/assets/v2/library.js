/* BSL 2.0 서재 자료실 (public/library/index.html · 미리보기 public/v2/library.html). 설계: docs/bsl-2.0-plan.md §4
 * 상태는 주소가 원본이다 — 새로고침·링크 공유·읽기 화면에서 «뒤로» 와도 같은 목록이 나온다. */
(function () {
  "use strict";
  var B = BSLV2, esc = B.esc, $ = function (id) { return document.getElementById(id); };
  var TYPES = { report: "리포트", note: "노트" }, COLS = [["date", "발행일"], ["cat", "분류"], ["title", "제목"], ["type", "유형"]];
  var form = $("lib-filter"), items = null, pages = null, st = B.libState(location.search);

  function options(name, all, list, label) {
    /* 주소로 들어온 값이 데이터에 없어도 고른 상태가 보이게 남긴다 */
    if (st[name] && !list.some(function (o) { return o.v === st[name]; })) list = list.concat({ v: st[name], n: 0 });
    form.elements[name].innerHTML = '<option value="">' + all + "</option>" + list.map(function (o) {
      return '<option value="' + esc(o.v) + '">' + esc(label ? label(o.v) : o.v) + " (" + o.n + ")</option>";
    }).join("");
  }
  function row(it) {
    return '<tr><td class="v2-td--date">' + esc(it.date || "—") + '</td><td class="v2-td--cat">' + esc(it.category || "—") + '</td>' +
      '<td class="v2-td--title"><a href="' + esc(B.readHref(it.id, pages)) + '">' + esc(it.title) + "</a>" +
      (it.abstract ? '<p class="v2-lib__abs">' + esc(it.abstract) + "</p>" : "") +
      (it.tags.length ? '<div class="v2-lib__tags">' + it.tags.map(function (t) {
        return '<button type="button" class="v2-link" data-tag="' + esc(t) + '">#' + esc(t) + "</button>";
      }).join("") + "</div>" : "") +
      '</td><td class="v2-td--type">' + TYPES[it.type] + "</td></tr>";
  }
  function render() {
    var v = B.libView(items, st), filtered = !!(st.q.trim() || st.type || st.cat || st.tag);
    st.page = v.page;
    history.replaceState(null, "", location.pathname + B.libQuery(st));
    ["q", "type", "cat", "tag"].forEach(function (k) { if (form.elements[k].value !== st[k]) form.elements[k].value = st[k]; });
    $("lib-head").innerHTML = COLS.map(function (c) {
      var on = st.sort === c[0];
      return '<th scope="col" class="v2-th--' + c[0] + '" aria-sort="' + (on ? st.dir + "ending" : "none") + '"><button type="button" data-sort="' + c[0] + '">' + c[1] +
        ' <span class="v2-sort' + (on ? " is-on" : "") + '" aria-hidden="true">' + (on ? (st.dir === "asc" ? "▲" : "▼") : "⇅") + "</span></button></th>";
    }).join("");
    $("lib-rows").innerHTML = v.rows.length ? v.rows.map(row).join("")
      : '<tr><td colspan="4">' + B.state(filtered ? "조건에 맞는 글이 없습니다." : "아직 올라온 글이 없습니다.") + "</td></tr>";
    $("lib-count").textContent = (v.count ? v.from + 1 + "–" + (v.from + v.rows.length) + " / " : "") + v.count + "건" + (filtered ? " · 전체 " + v.total + "건 중" : "");
    $("lib-reset").hidden = !filtered;
    $("lib-unsort").hidden = st.sort === "date" && st.dir === "desc";
    var pager = $("lib-pager"), h = "";
    pager.hidden = v.pages < 2;
    for (var i = 1; i <= v.pages; i++) h += '<button type="button" data-page="' + i + '"' + (i === v.page ? ' aria-current="page"' : "") + ">" + i + "</button>";
    pager.innerHTML = '<button type="button" data-page="' + (v.page - 1) + '"' + (v.page === 1 ? " disabled" : "") + ">이전</button>" + h +
      '<button type="button" data-page="' + (v.page + 1) + '"' + (v.page === v.pages ? " disabled" : "") + ">다음</button>";
  }
  function set(patch) {
    if (!items) return;
    st.page = 1;
    Object.keys(patch).forEach(function (k) { st[k] = patch[k]; });
    render();
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); });
  form.addEventListener("input", function (e) { var p = {}; p[e.target.name] = e.target.value; set(p); });
  $("lib-reset").addEventListener("click", function () { set({ q: "", type: "", cat: "", tag: "" }); });
  $("lib-unsort").addEventListener("click", function () { set({ sort: "date", dir: "desc" }); });
  $("lib-head").addEventListener("click", function (e) {
    var b = e.target.closest("[data-sort]"); if (!b) return;
    var k = b.getAttribute("data-sort");
    set({ sort: k, dir: st.sort !== k ? B.SORTS[k] : st.dir === "asc" ? "desc" : "asc" });
    document.querySelector('[data-sort="' + k + '"]').focus({ preventScroll: true });
  });
  $("lib-rows").addEventListener("click", function (e) {
    var b = e.target.closest("[data-tag]"); if (!b) return;
    set({ tag: b.getAttribute("data-tag") });
    toTop();
  });
  $("lib-pager").addEventListener("click", function (e) {
    var b = e.target.closest("[data-page]"); if (!b) return;
    set({ page: +b.getAttribute("data-page") });
    toTop();
  });
  function toTop() { scrollTo({ top: Math.max(0, $("lib-table").getBoundingClientRect().top + scrollY - $("hdr").offsetHeight - form.offsetHeight - 40) }); }

  /* 2단 고정: 표 머리는 필터 줄 바로 아래(높이는 실측) */
  function measure() { document.documentElement.style.setProperty("--v2-filter", form.offsetHeight + "px"); }
  measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe(form);

  Promise.all([B.fetchLibrary(), B.fetchPages()]).then(function (r) {
    var a = r[0];
    pages = r[1];
    if (!a[0] && !a[1]) {
      $("lib-rows").innerHTML = '<tr><td colspan="4">' + B.state("서재를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.") + "</td></tr>";
      return;
    }
    if (!a[0] || !a[1]) {
      $("lib-warn").textContent = "일부 자료를 불러오지 못해 목록이 완전하지 않습니다. 잠시 뒤 새로고침해 주세요.";
      $("lib-warn").hidden = false;
    }
    items = B.mergeLibrary(a[0] || [], a[1] || []);
    options("type", "전체", B.facet(items, function (i) { return i.type; }), function (t) { return TYPES[t] || t; });
    options("cat", "전체", B.facet(items, function (i) { return i.category; }));
    options("tag", "전체", B.facet(items, function (i) { return i.tags; }));
    render();
  });
})();
