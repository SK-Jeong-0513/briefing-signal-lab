#!/usr/bin/env node
/* 서재 정적 페이지 빌더 — BSL 2.0 이행 1단계(docs/bsl-2.0-plan.md §6 · §9 D3).
 *
 * public/library/{reports,notes}/*.md 와 서재 시트(공개 CSV)를 read.html 과 같은 규칙으로 합쳐
 * 글마다 public/library/<id>.html 을 만든다. 검색엔진이 JS 없이 본문을 읽게 하는 것이 목적이다.
 *   - 같은 id 는 시트 우선. 시트 행의 «본문» 이 비어 있으면 .md 파일 본문을 쓴다(script.js fetchLibraryItems).
 *   - Markdown 은 read.html 이 CDN 으로 쓰는 것과 같은 marked 12.0.2(scripts/vendor/)로 바꾼다.
 *   - 생성 파일(<id>.html · pages.json · sitemap.xml 덮어쓰기)은 배포 사본에만 쓰고 커밋하지 않는다(seo-adsense-plan §6 결정 2).
 *   - 시트를 못 받으면 .md 글만 만들고 WARNING. 만든 글이 0개여도 WARNING(전역 §18) — 배포는 막지 않는다.
 *     페이지가 없는 글은 목록·read.html 이 pages.json 을 보고 read.html?r= 로 연다.
 *
 * 사용: node scripts/build_library_pages.js [public 폴더]   (기본 public)
 * 시험: LIBRARY_SHEET_FILE=<csv 파일> 이면 시트를 내려받지 않고 그 파일을 읽는다. */
"use strict";
const fs = require("fs");
const path = require("path");
const { marked } = require("./vendor/marked-12.0.2.min.js");
/* 취소선은 ~~…~~ 만. 기본 규칙은 홑 ~…~ 도 취소선이라 «6,000억~7,800억» 같은 범위 표시가 줄로 그어진다
 * (read.html 실측, 2026-12-31). undefined 를 돌려주면 원래 규칙으로 돌아가지 않는다. */
marked.use({ tokenizer: { del(src) {
  const m = /^~~(?=[^\s~])([\s\S]*?[^\s~])~~(?!~)/.exec(src);
  if (m) return { type: "del", raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) };
} } });
const B = require("../public/assets/v2/core.js");

const SITE = "https://brevislab.com";
const DIRS = [["reports", "report"], ["notes", "note"]];
const ID_OK = /^[^\\/:*?"<>|\x00-\x1f.][^\\/:*?"<>|\x00-\x1f]*$/;   // 파일 이름으로 쓸 수 있는가(한글·공백 허용, 주소는 인코딩)
function pageUrl(id) { return SITE + "/library/" + encodeURIComponent(id) + ".html"; }
const RESERVED = ["index", "pages"];
const DISCLAIMER = "정보 제공을 위한 리서치이며 투자 조언이 아닙니다. 밸류체인 기업 언급은 관찰이며 매수·매도·목표가 판단이 아닙니다.";
const FAVICON = "<link rel=\"icon\" type=\"image/svg+xml\" href=\"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PHJlY3Qgd2lkdGg9IjI0IiBoZWlnaHQ9IjI0IiByeD0iNSIgZmlsbD0iIzI0NTRENiIvPjxnIHRyYW5zZm9ybT0idHJhbnNsYXRlKDQgNCkgc2NhbGUoMC42NjY3KSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjRkZGRkZGIiBzdHJva2Utd2lkdGg9IjIuMjUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBhdGggZD0iTTE1IDE4aC01Ii8+PHBhdGggZD0iTTE4IDE0aC04Ii8+PHBhdGggZD0iTTQgMjJoMTZhMiAyIDAgMCAwIDItMlY0YTIgMiAwIDAgMC0yLTJIOGEyIDIgMCAwIDAtMiAydjE2YTIgMiAwIDAgMS00IDB2LTlhMiAyIDAgMCAxIDItMmgyIi8+PHJlY3Qgd2lkdGg9IjgiIGhlaWdodD0iNCIgeD0iMTAiIHk9IjYiIHJ4PSIxIi8+PC9nPjwvc3ZnPgo=\">";

function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"); }
function noBom(s) { return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s; }

/* build_library_manifest.py parse_front_matter 와 같은 규칙: key: value + 인라인 리스트 [a, b] */
function frontMatter(text) {
  text = noBom(text);
  if (!text.startsWith("---")) return {};
  const lines = text.split(/\r?\n/), meta = {};
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) return {};
  for (const line of lines.slice(1, end)) {
    const at = line.indexOf(":");
    if (!line.trim() || at < 0) continue;
    const k = line.slice(0, at).trim(), v = line.slice(at + 1).trim();
    meta[k] = v.startsWith("[") && v.endsWith("]")
      ? v.slice(1, -1).split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean)
      : v.replace(/^["']+|["']+$/g, "");
  }
  return meta;
}

function mdItems(pub) {
  const out = [];
  for (const [sub, type] of DIRS) {
    const dir = path.join(pub, "library", sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
      const text = fs.readFileSync(path.join(dir, f), "utf8"), m = frontMatter(text);
      out.push({ id: f.slice(0, -3), title: m.title || f.slice(0, -3), type: m.type || type, category: m.category || "",
        tags: Array.isArray(m.tags) ? m.tags : [], date: m.date || "", abstract: m.abstract || "", md: text });
    }
  }
  return out;
}

/* script.js parseLibSheet 와 같은 열 */
function sheetItems(csv) {
  return B.records(csv, ["id", "제목"]).map((o) => ({
    id: o["id"], title: o["제목"], type: (o["유형"] || "").toLowerCase() === "note" ? "note" : "report", category: o["분류"] || "",
    tags: (o["태그"] || "").split(/[,·]/).map((s) => s.trim()).filter(Boolean), date: o["발행일"] || "", abstract: o["요약"] || "",
    md: o["본문"] || "",
  })).filter((it) => it.id && it.title);
}

function merge(files, sheet) {
  const by = {};
  files.forEach((it) => { by[it.id] = it; });
  sheet.forEach((it) => {
    if (!it.md && by[it.id]) it.md = by[it.id].md;   // 콘솔에서 제목·요약만 고친 .md 항목
    by[it.id] = it;
  });
  return Object.values(by).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

/* read.html renderMarkdown 과 같게: 프런트매터 · 선두 H1 제거. 페이지가 한 단계 아래(/library/)라
 * 상대 주소(library/assets/… 등)는 ../ 를 붙인다.
 * 취소선 규칙은 파일 머리의 marked.use 참조. */
function bodyHtml(md) {
  const body = noBom(md).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").replace(/^\s*#\s+.*(\r?\n|$)/, "");
  return marked.parse(body).replace(/(<(?:img|a)\b[^>]*?\s(?:src|href)=")(?![a-z][a-z0-9+.-]*:|\/|#)([^"]*")/gi, "$1../$2");
}

function header() {
  return '  <header class="header" id="hdr">\n    <div class="wrap header__inner">\n' +
    '      <a class="brand" href="../" aria-label="Briefing Signal Lab">\n' +
    '        <svg class="brand__mark" viewBox="0 0 26 26" aria-hidden="true">\n' +
    '          <rect class="mark__bg" x="1" y="1" width="24" height="24" rx="6"/>\n' +
    '          <path class="mark__line" d="M4 17 L9 11 L13 14 L17 7 L22 12" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>\n' +
    '          <circle class="mark__dot" cx="17" cy="7" r="2"/>\n        </svg>\n' +
    '        <span class="brand__name">브리핑 시그널 랩</span>\n      </a>\n' +
    '      <nav class="nav" aria-label="주요">\n' +
    [["../tech.html", "기술"], ["../economy.html", "경제"], ["../finance.html", "금융"], ["../market.html", "시장"],
      ["../dashboard.html", "대시보드"], ["./", "서재"], ["../calendar.html", "경제 캘린더"]]
      .map(([h, n]) => '        <a class="nav__link" href="' + h + '"' + (h === "./" ? ' aria-current="page"' : "") + ">" + n + "</a>\n").join("") +
    '      </nav>\n      <div class="header__actions">\n' +
    '        <a class="btn btn--primary btn--sm" href="../index.html#subscribe">무료 구독</a>\n' +
    '      </div>\n    </div>\n  </header>\n';
}
const FOOTER = '  <footer class="footer">\n    <div class="wrap footer__inner">\n' +
  '      <div class="footer__brand">브리핑 시그널 랩</div>\n      <div>\n' +
  '        <p class="footer__disc-title">면책 안내</p>\n' +
  '        <p class="footer__disc">본 서비스의 모든 브리핑은 정보 제공과 관찰 노트를 목적으로 하며 투자 조언이 아닙니다. 특정 종목의 매수·매도를 권유하지 않습니다. 데이터의 실시간성과 정확성을 보장하지 않으며, 투자 판단과 그 결과에 대한 책임은 이용자 본인에게 있습니다.</p>\n' +
  '      </div>\n' +
  '      <p class="footer__disc">기사 전문을 복사하지 않으며 제목·링크·짧은 요약·자체 해석 중심으로 구성합니다.</p>\n' +
  '      <div class="footer__meta">\n        <span>© 2026 Briefing Signal Lab. All rights reserved.</span>\n' +
  '        <span><a href="../about.html">소개</a> · <a href="../privacy.html">개인정보처리방침</a> · <a href="mailto:paun.jeong@gmail.com">paun.jeong@gmail.com</a></span>\n' +
  '      </div>\n    </div>\n  </footer>\n';

function page(it) {
  const title = B.plain(it.title), abs = B.plain(it.abstract);
  const desc = (abs || title).slice(0, 160), url = pageUrl(it.id), full = title + " — Briefing Signal Lab";
  const meta = [it.date, it.category].filter(Boolean).map(esc).join(" · ");
  const tags = it.tags.map((t) => t.replace(/^#+\s*/, "")).filter(Boolean)
    .map((t) => '<a class="tag" href="./?tag=' + encodeURIComponent(t) + '">#' + esc(t) + "</a>").join("");
  return '<!DOCTYPE html>\n<html lang="ko">\n<head>\n' +
    '  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n' +
    "  <title>" + esc(full) + "</title>\n" +
    '  <meta name="description" content="' + esc(desc) + '" />\n' +
    '  <link rel="canonical" href="' + url + '" />\n' +
    '  <meta property="og:type" content="article" />\n  <meta property="og:site_name" content="Briefing Signal Lab" />\n' +
    '  <meta property="og:title" content="' + esc(full) + '" />\n  <meta property="og:description" content="' + esc(desc) + '" />\n' +
    '  <meta property="og:url" content="' + url + '" />\n  <meta property="og:locale" content="ko_KR" />\n' +
    '  <meta property="og:image" content="' + SITE + '/assets/og.png" />\n' +
    (/^\d{4}-\d{2}-\d{2}$/.test(it.date) ? '  <meta property="article:published_time" content="' + it.date + '" />\n' : "") +
    '  <link rel="preconnect" href="https://fonts.googleapis.com" />\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n' +
    '  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" />\n' +
    '  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css" />\n' +
    '  <link rel="stylesheet" href="../assets/style.css" />\n  <link rel="stylesheet" href="../assets/v2/main.css" />\n' +
    "  <!-- favicon: Lucide newspaper (CLAUDE.md App icon) -->" + FAVICON + "\n" +
    '  <script src="../assets/analytics.js"></script>\n</head>\n<body class="v2">\n\n' + header() + "\n" +
    '  <main id="top">\n    <section class="band">\n      <div class="wrap">\n        <article class="read">\n' +
    '          <a class="nav__link read__back" href="./">← 서재로</a>\n' +
    (it.category ? '          <p class="eyebrow">' + esc(it.category) + "</p>\n" : "") +
    '          <h1 class="read__title">' + esc(title) + "</h1>\n" +
    (meta ? '          <p class="read__meta">' + meta + "</p>\n" : "") +
    (tags ? '          <div class="card__meta read__tags">' + tags + "</div>\n" : "") +
    (abs ? '          <p class="read__abstract">' + esc(abs) + "</p>\n" : "") +
    '          <p class="read__disc"><span>' + DISCLAIMER + "</span></p>\n" +
    '          <div class="read__body">\n' + bodyHtml(it.md) + "          </div>\n" +
    "        </article>\n      </div>\n    </section>\n  </main>\n\n" + FOOTER + "\n" +
    '  <script src="../assets/content/site.js"></script>\n  <script src="../assets/v2/visit.js"></script>\n' +
    '  <script src="../assets/v2/core.js"></script>\n</body>\n</html>\n';
}

/* 커밋된 sitemap.xml 의 정적 주소 + 글 페이지. */
function sitemap(staticXml, pages) {
  const locs = [...staticXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => !/\/library\/[^/]+\.html$/.test(u));
  const rows = locs.map((u) => "  <url><loc>" + u + "</loc></url>")
    .concat(pages.map((it) => "  <url><loc>" + esc(pageUrl(it.id)) + "</loc>" +
      (/^\d{4}-\d{2}-\d{2}$/.test(it.date) ? "<lastmod>" + it.date + "</lastmod>" : "") + "</url>"));
  return '<?xml version="1.0" encoding="UTF-8"?>\n<!-- 배포 때 scripts/build_library_pages.js 가 생성(정적 주소 + 서재 글). 저장소 원본은 정적 주소만 있다. -->\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + rows.join("\n") + "\n</urlset>\n";
}

/* 파일 목록 + 시트 CSV(null = 실패) → 쓸 파일과 경고. 디스크에는 쓰지 않는다. */
function build(pub, sheetCsv) {
  const warnings = [], files = mdItems(pub);
  let sheet = [];
  if (sheetCsv == null) warnings.push("서재 시트를 받지 못했다 — .md 글 " + files.length + "개만 만든다");
  else {
    try { sheet = sheetItems(sheetCsv); } catch (e) { warnings.push("서재 시트를 읽지 못했다(" + e.message + ") — .md 글만 만든다"); }
  }
  const pages = [];
  for (const it of merge(files, sheet)) {
    if (!ID_OK.test(it.id) || RESERVED.includes(it.id)) { warnings.push("id 를 파일 이름으로 쓸 수 없어 건너뜀: " + JSON.stringify(it.id)); continue; }
    if (!it.md.trim()) { warnings.push("본문이 없어 건너뜀: " + it.id); continue; }
    pages.push(it);
  }
  if (!pages.length) warnings.push("만든 서재 글이 0개다");
  const out = {};
  pages.forEach((it) => { out["library/" + it.id + ".html"] = page(it); });
  out["library/pages.json"] = JSON.stringify({ ids: pages.map((it) => it.id) });
  out["sitemap.xml"] = sitemap(fs.readFileSync(path.join(pub, "sitemap.xml"), "utf8"), pages);
  return { out, pages, warnings, sheetRows: sheet.length, mdFiles: files.length };
}

async function main() {
  const pub = path.resolve(process.argv[2] || "public");
  let csv = null;
  if (process.env.LIBRARY_SHEET_FILE) csv = fs.readFileSync(process.env.LIBRARY_SHEET_FILE, "utf8");
  else {
    const m = fs.readFileSync(path.join(pub, "assets/content/site.js"), "utf8").match(/LIBRARY_SHEET_CSV\s*=\s*"([^"]+)"/);
    try {
      if (!m) throw new Error("site.js 에 LIBRARY_SHEET_CSV 없음");
      const r = await fetch(m[1], { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      csv = await r.text();
    } catch (e) { console.log("[서재] 시트 다운로드 실패: " + e.message); }
  }
  const res = build(pub, csv);
  for (const [rel, text] of Object.entries(res.out)) fs.writeFileSync(path.join(pub, rel), text);
  console.log("[서재] .md " + res.mdFiles + "개 · 시트 " + res.sheetRows + "행 → 글 페이지 " + res.pages.length + "개");
  res.warnings.forEach((w) => console.log("::warning::[서재] " + w));
}

if (require.main === module) main();
module.exports = { build, frontMatter, merge, bodyHtml, sitemap, pageUrl };
