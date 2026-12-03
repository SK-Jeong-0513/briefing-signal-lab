#!/usr/bin/env python3
"""ChartConvert: AI 가 만든 .md 의 ```mermaid 블록을 PNG 로 바꿔 서재 리포트로 만든다.

사이트(read.html)에는 Mermaid 가 없어 블록이 코드 텍스트로 보인다. 이 도구는 로컬
헤드리스 Chromium 으로 그려 public/library/assets/ 에 PNG 를 두고, 블록을 이미지 링크로
바꾼 리포트를 public/library/reports/ 에 쓴다. 사용법은 README.md.

실패 정책: 블록 0건·렌더 실패·대상 파일 존재는 전부 오류로 멈추고 아무것도 쓰지 않는다.
"""
import argparse
import datetime
import os
import pathlib
import re
import subprocess
import sys
from urllib.parse import unquote
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parent
MERMAID_JS = HERE / "node_modules" / "mermaid" / "dist" / "mermaid.min.js"
ASSETS = REPO / "public" / "library" / "assets"
REPORTS = REPO / "public" / "library" / "reports"
NOTES = REPO / "public" / "library" / "notes"
CATEGORIES = ("기술", "금융", "경제")
DOC_TYPES = ("report", "note")
BOM = chr(0xFEFF)
BROKEN_CHAR = chr(0xFFFD)  # UTF-8 이 아닌 파일을 UTF-8 로 읽으면 나오는 문자
SCALE = 2  # 고해상도 화면에서 흐려지지 않게 2배로 찍는다

# 코드 블록을 쌍으로 읽는다. 닫는 ``` 를 여는 것으로 오인하지 않기 위해서다.
FENCE_RE = re.compile(r"^```([^\n]*)\n(.*?)^```[ \t]*$", re.M | re.S)
# AI 앱이 내보낸 원고는 mermaid 표시가 빠져 있기도 하다. 첫 줄이 차트 문법이면 차트로 본다.
BARE_CHART_RE = re.compile(r"\s*(xychart(-beta)?|sankey(-beta)?|pie|flowchart|graph)\b")
SANKEY_COMMA_RE = re.compile(r',(?=(?:[^"]*"[^"]*")*[^"]*$)(?![^()]*\))')
IMAGE_RE = re.compile(r"""!\[[^\]]*\]\(\s*<?([^)\s>]+)|<img\b[^>]*\bsrc=["']([^"']+)""", re.I)
# 원고 옆 폴더에서 함께 올릴 수 있는 그림. SVG 는 스크립트를 품을 수 있어 받지 않는다.
IMAGE_MAGIC = {".png": (b"\x89PNG\r\n\x1a\n",), ".jpg": (b"\xff\xd8\xff",), ".jpeg": (b"\xff\xd8\xff",),
               ".gif": (b"GIF87a", b"GIF89a"), ".webp": (b"RIFF",)}
CODE_RE = re.compile(r"^```.*?^```[ \t]*$|`[^`\n]+`", re.M | re.S)

# 색은 public/assets/style.css 토큰(--surface·--text·--primary·--primary-soft·--border)
RENDER_JS = """
async ([src, id, labels]) => {
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'strict', theme: 'base',
    fontFamily: 'Pretendard, "Malgun Gothic", sans-serif',
    themeVariables: {
      background: '#FFFFFF', primaryColor: '#E8EEFF', primaryTextColor: '#17202A',
      primaryBorderColor: '#2454D6', lineColor: '#5F6B7A', fontSize: '16px',
      fontFamily: 'Pretendard, "Malgun Gothic", sans-serif',
      xyChart: { plotColorPalette: '#2454D6, #17202A' }
    },
    sankey: { width: 640, height: 680, linkColor: '#2454D6', nodeAlignment: 'justify',
              showValues: false, useMaxWidth: false }
  });
  const { svg } = await mermaid.render(id, src);
  const host = document.getElementById('host');
  host.innerHTML = svg;
  host.querySelectorAll('text').forEach(t => {
    if (labels[t.textContent]) t.textContent = labels[t.textContent];
  });
  host.querySelectorAll('.node rect').forEach(r => r.setAttribute('fill', '#2454D6'));
  host.querySelectorAll('.link path').forEach(p => p.setAttribute('stroke-opacity', '0.22'));
  return true;
}
"""


class ConvertError(Exception):
    pass


def split_front_matter(text):
    """(프런트매터 블록 또는 None, 본문)."""
    m = re.match(r"---\n.*?\n---\n?", text, re.S)
    return (m.group(0), text[m.end():]) if m else (None, text)


def front_value(front, key):
    m = re.search(r"^%s:[ \t]*(.*)$" % key, front or "", re.M)
    return m.group(1).strip().strip("\"'") if m else ""


def local_images(body):
    """사이트에 없는 이미지 경로. 앱은 .md 만 받으므로 이런 그림은 공개하면 깨진다."""
    found = []
    for m in IMAGE_RE.finditer(CODE_RE.sub("", body)):
        src = m.group(1) or m.group(2)
        if re.match(r"(https?:|data:)", src, re.I):
            continue
        if src.startswith("library/assets/") and (ASSETS / src[len("library/assets/"):]).exists():
            continue
        found.append(src)
    return found


def norm_path(src):
    return re.sub(r"^(\./)+", "", unquote(src).replace("\\", "/"))


def attach(body, files):
    """원고의 로컬 그림을 함께 받은 파일과 짝짓는다. {원고 속 경로: (확장자, 바이트)}.

    files 는 {상대 경로: 바이트}. 폴더째 받으면 앞에 폴더 이름이 더 붙어 있으므로 끝이 맞는 것을 찾고,
    파일만 골라 받았으면 이름으로 찾는다. 하나로 정해지지 않거나 그림이 아니면 멈춘다.
    """
    files = {norm_path(k): v for k, v in (files or {}).items()}
    found, missing = {}, []
    for src in dict.fromkeys(local_images(body)):
        want = norm_path(src)
        hits = [k for k in files if k == want or k.endswith("/" + want)]
        if not hits:
            name = want.rsplit("/", 1)[-1]
            hits = [k for k in files if k.rsplit("/", 1)[-1] == name]
        if len(hits) != 1:
            missing.append(src)
            continue
        ext = pathlib.PurePosixPath(want).suffix.lower()
        data = files[hits[0]]
        if not any(data.startswith(m) for m in IMAGE_MAGIC.get(ext, ())):
            raise ConvertError("그림 파일이 아니거나 받지 않는 형식입니다(PNG·JPG·GIF·WEBP만): %s" % src)
        found[src] = (ext, data)
    if missing:
        raise ConvertError("원고의 그림을 찾지 못했습니다: %s. "
                           "원고와 이미지 폴더를 함께 올리거나, 그림을 인터넷 주소로 바꿔 주세요." % ", ".join(missing))
    return found


def relink(body, mapping):
    """그림 경로를 사이트 경로로 바꾼다. 코드 블록 속 예시는 그대로 둔다."""
    def swap(m):
        g = 1 if m.group(1) else 2
        if m.group(g) not in mapping:
            return m.group(0)
        return m.group(0)[:m.start(g) - m.start()] + mapping[m.group(g)] + m.group(0)[m.end(g) - m.start():]

    parts = re.split("(%s)" % CODE_RE.pattern, body, flags=re.M | re.S)
    return "".join(p if i % 2 else IMAGE_RE.sub(swap, p) for i, p in enumerate(parts))


def check_draft(text, files=None):
    """공개하면 망가지는 원고를 멈춘다. (프런트매터, 본문) 반환."""
    text = text.lstrip(BOM).replace("\r\n", "\n")
    if BROKEN_CHAR in text:
        raise ConvertError("글자가 깨진 파일입니다. UTF-8로 다시 저장해 주세요.")
    front, body = split_front_matter(text)
    if front is not None:
        doc_type = front_value(front, "type") or "report"
        category = front_value(front, "category")
        if doc_type not in DOC_TYPES:
            raise ConvertError("프런트매터의 type 은 report 또는 note 여야 합니다: %s" % doc_type)
        if category not in CATEGORIES and (category or doc_type == "report"):
            raise ConvertError("프런트매터의 category 는 %s 중 하나여야 합니다." % " / ".join(CATEGORIES))
    attach(body, files)
    return front, body


def is_chart(fence):
    lang = fence.group(1).strip()
    return lang == "mermaid" or (not lang and bool(BARE_CHART_RE.match(fence.group(2))))


def find_blocks(body):
    return [m.group(2).strip() for m in FENCE_RE.finditer(body) if is_chart(m)]


def nearest_heading(body, pos):
    heads = re.findall(r"^#{1,6}\s+(.+)$", body[:pos], re.M)
    return heads[-1].strip() if heads else ""


def rewrite_blocks(body, stem):
    """블록을 이미지 링크로 바꾼다. 이미지를 누르면 원본 크기로 열린다(모바일 확대용)."""
    count = [0]

    def repl(m):
        if not is_chart(m):
            return m.group(0)
        count[0] += 1
        src = "library/assets/%s-%d.png" % (stem, count[0])
        alt = nearest_heading(body, m.start()).replace("[", "").replace("]", "") or "차트"
        return "[![%s](%s)](%s)" % (alt, src, src)

    return FENCE_RE.sub(repl, body)


def auto_abstract(body):
    """H1 아래 첫 일반 문단을 한 줄로. 서재 카드는 요약을 그대로 찍으므로 굵게 표시(**)와
    문장 끝에 붙은 각주 번호(`입니다1.`)는 뺀다. 줄 끝 공백 두 칸(하드브레이크)도 문단 끝으로 본다."""
    title = re.search(r"^#\s+(.+)$", body, re.M)
    for para in re.split(r"\n\s*\n|[ \t]{2,}\n", body[title.end():] if title else body):
        para = para.strip()
        if para and not re.match(r"[#\-*|>`!\[]", para):
            para = re.sub(r"(?<=[가-힣])\d{1,3}(?=[.,](?:\s|$))", "", para.replace("**", ""))
            return " ".join(para.split())
    return ""


def add_abstract(front, body):
    """프런트매터에 abstract 가 비었으면 본문 첫 문단으로 채운다(앱 미리보기와 같은 값)."""
    if front_value(front, "abstract"):
        return front
    abstract = auto_abstract(body)
    if not abstract:
        return front
    front = re.sub(r"^abstract:[ \t]*$\n?", "", front, flags=re.M)
    return re.sub(r"\n---\n?$", "\nabstract: %s\n---\n" % abstract, front)


def build_front_matter(body, category, date, tags, doc_type="report"):
    """프런트매터가 없는 원고용. 제목은 H1, 초록은 첫 일반 문단에서 가져온다."""
    title = re.search(r"^#\s+(.+)$", body, re.M)
    if not title:
        raise ConvertError("프런트매터도 H1 제목도 없습니다. 원고 맨 위에 # 제목 을 넣어 주세요.")
    if category not in CATEGORIES and (category or doc_type == "report"):
        raise ConvertError("프런트매터가 없어 --category 가 필요합니다: %s" % " / ".join(CATEGORIES))
    abstract = auto_abstract(body)
    lines =["---", "title: %s" % title.group(1).strip(), "type: %s" % doc_type]
    if category:
        lines.append("category: %s" % category)
    lines += ["tags: [%s]" % ", ".join(tags), "date: %s" % date, "abstract: %s" % abstract,
              "access: free", "---", ""]
    return "\n".join(lines)


def encode_sankey(src):
    """Mermaid 의 sankey 문법은 라벨에 ASCII 만 받는다(따옴표로 묶어도 한글은 실패).
    라벨을 N0, N1… 로 바꿔 그린 뒤 SVG 에서 되돌린다. (바꾼 원문, {코드: 라벨}) 반환."""
    lines = src.strip().splitlines()
    if not lines[0].strip().startswith("sankey"):
        return src, {}
    codes, out = {}, [lines[0]]
    for line in filter(str.strip, lines[1:]):
        # 라벨의 "($1,052B)" 처럼 괄호·따옴표 안 쉼표는 구분자가 아니다.
        row = [x.strip().strip('"') for x in SANKEY_COMMA_RE.split(line)]
        if len(row) != 3:
            raise ConvertError("sankey 행은 출발,도착,값 3칸이어야 합니다: %s" % ",".join(row))
        a, b = (codes.setdefault(x.strip(), "N%d" % len(codes)) for x in row[:2])
        out.append("%s,%s,%s" % (a, b, row[2].strip()))
    return chr(10).join(out), {code: label for label, code in codes.items()}


def render_png(blocks):
    """블록마다 PNG 바이트를 돌려준다. 하나라도 실패하면 ConvertError."""
    if not MERMAID_JS.exists():
        raise ConvertError("Mermaid 가 없습니다. ChartConvert 폴더에서 npm install 을 먼저 실행하세요.")
    from playwright.sync_api import Error as PlaywrightError, sync_playwright

    pngs = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1000, "height": 900}, device_scale_factor=SCALE)
        # 렌더 중 외부 요청을 전부 막는다: 오프라인 동작을 보장하고 원고가 밖으로 나가지 않는다.
        page.route("**/*", lambda route: route.abort())
        page.set_content('<!doctype html><meta charset="utf-8">'
                         '<body style="margin:0;background:#FFFFFF">'
                         '<div id="host" style="display:inline-block;padding:16px;background:#FFFFFF"></div>')
        page.add_script_tag(content=MERMAID_JS.read_text(encoding="utf-8"))
        for i, src in enumerate(blocks, 1):
            try:
                ascii_src, labels = encode_sankey(src)
                page.evaluate(RENDER_JS, [ascii_src, "chart%d" % i, labels])
                pngs.append(page.locator("#host").screenshot())
            except PlaywrightError as e:
                raise ConvertError("%d번째 차트 렌더 실패: %s" % (i, str(e).splitlines()[0]))
        browser.close()
    return pngs


def git(*args):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")  # 앱에서 인증 프롬프트로 멈추지 않게
    done = subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, env=env,
                          encoding="utf-8", errors="replace", timeout=120)
    if done.returncode:
        raise ConvertError("git %s 실패: %s" % (args[0], done.stderr.strip() or done.stdout.strip()))
    return done.stdout


def preflight():
    """원격이 내 미커밋 파일을 바꿨다면 autostash 가 그 작업을 충돌 상태로 남긴다. 쓰기 전에 멈춘다."""
    git("fetch", "origin", "main")
    dirty = set(git("diff", "--name-only", "HEAD").splitlines())
    overlap = dirty & set(git("diff", "--name-only", "HEAD", "origin/main").splitlines())
    if overlap:
        raise ConvertError("미커밋 파일을 원격도 바꿨습니다. 먼저 정리하세요(공개 안 함): %s"
                           % ", ".join(sorted(overlap)))


def publish(paths, title):
    """이 도구가 만든 파일만 커밋해 올린다. 다른 미커밋 변경은 건드리지 않는다."""
    rel = [str(p.relative_to(REPO)) for p in paths]
    if not git("status", "--porcelain", "--", *rel).strip():
        raise ConvertError("이미 공개된 내용과 같습니다. 바뀐 것이 없어 공개하지 않았습니다.")
    git("add", "--", *rel)
    git("commit", "-m", "feat(library): %s" % title,
        "-m", "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>", "--", *rel)
    try:
        git("pull", "--rebase", "--autostash", "origin", "main")
        git("push", "origin", "HEAD:main")
    except ConvertError as e:
        raise ConvertError("%s (로컬 커밋은 만들어졌고 푸시는 안 됐습니다)" % e)


def prepare(text, slug, category, tags, allow_no_charts=False, doc_type="report", files=None):
    """원고를 검사해 결과물 계획을 돌려준다. 아무것도 쓰지 않는다."""
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug or ""):
        raise ConvertError("파일 이름은 영문 소문자·숫자·하이픈만 씁니다: %s" % slug)
    if doc_type not in DOC_TYPES:
        raise ConvertError("유형은 report 또는 note 여야 합니다: %s" % doc_type)
    front, body = check_draft(text, files)
    if front is not None:
        doc_type = front_value(front, "type") or "report"
    found = attach(body, files)
    blocks = find_blocks(body)
    if not blocks and not allow_no_charts:
        raise ConvertError("mermaid 블록이 0건입니다. 변환할 차트가 없습니다.")
    today = datetime.datetime.now(ZoneInfo("Asia/Seoul")).date()
    stem = "%s-%s" % (today.strftime("%Y-%m"), slug)
    if front is None:
        front = build_front_matter(body, category, today.isoformat(), tags, doc_type) + "\n"
    else:
        front = add_abstract(front, body)
    pictures = [(ASSETS / ("%s-img%d%s" % (stem, i, ext)), data)
                for i, (ext, data) in enumerate(found.values(), 1)]
    body = relink(body, {src: "library/assets/" + p.name for src, (p, _) in zip(found, pictures)})
    return {
        "stem": stem, "front": front, "body": body, "blocks": blocks,
        "report": (NOTES if doc_type == "note" else REPORTS) / (stem + ".md"),
        "images": [ASSETS / ("%s-%d.png" % (stem, i)) for i in range(1, len(blocks) + 1)],
        "pictures": pictures,
    }


def output_paths(job):
    return [job["report"]] + job["images"] + [p for p, _ in job["pictures"]]


def taken_files(job):
    return [p.name for p in output_paths(job) if p.exists()]


def files_beside(source, text):
    """명령어용. 원고의 로컬 그림을 원고 폴더 기준으로 읽는다. 원고 폴더 밖은 읽지 않는다."""
    root = source.resolve().parent
    files = {}
    for src in local_images(split_front_matter(text.lstrip(BOM).replace("\r\n", "\n"))[1]):
        path = (root / norm_path(src)).resolve()
        if path.is_file() and root in path.parents:
            files[src] = path.read_bytes()
    return files


def write_outputs(job, pngs):
    for path, data in zip(job["images"], pngs):
        path.write_bytes(data)
    for path, data in job["pictures"]:
        path.write_bytes(data)
    job["report"].write_text(job["front"] + rewrite_blocks(job["body"], job["stem"]),
                             encoding="utf-8", newline="\n")


def main(argv=None):
    ap = argparse.ArgumentParser(description="mermaid 블록이 든 .md 를 서재 리포트로 변환")
    ap.add_argument("source", type=pathlib.Path, help="원고 .md (보통 ChartConvert/input/ 안)")
    ap.add_argument("--slug", required=True, help="영문 소문자 파일명, 예: us-federal-interest")
    ap.add_argument("--category", help="프런트매터가 없을 때 필수: " + " / ".join(CATEGORIES))
    ap.add_argument("--tags", default="", help="쉼표 구분 태그")
    ap.add_argument("--force", action="store_true", help="같은 이름의 결과물을 덮어쓴다")
    ap.add_argument("--publish", action="store_true", help="변환 뒤 커밋·푸시(사이트 공개)")
    args = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")  # 파이프로 받아도 한글 오류문이 깨지지 않게
    sys.stderr.reconfigure(encoding="utf-8")

    try:
        tags = [t.strip() for t in args.tags.split(",") if t.strip()]
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", args.slug):
            raise ConvertError("--slug 는 영문 소문자·숫자·하이픈만 씁니다: %s" % args.slug)
        text = args.source.read_text(encoding="utf-8")
        job = prepare(text, args.slug, args.category, tags, files=files_beside(args.source, text))
        taken = taken_files(job)
        if taken and not args.force:
            raise ConvertError("이미 있습니다(덮어쓰려면 --force): %s" % ", ".join(taken))
        pngs = render_png(job["blocks"])  # 전부 성공한 뒤에만 쓴다
        if args.publish:
            preflight()
        write_outputs(job, pngs)
        print("차트 %d건 변환 -> %s" % (len(pngs), job["report"].relative_to(REPO)))
        for path, data in zip(job["images"], pngs):
            print("  %s (%d KB)" % (path.relative_to(REPO), len(data) // 1024))
        for path, data in job["pictures"]:
            print("  %s (%d KB, 원고 그림)" % (path.relative_to(REPO), len(data) // 1024))
        if args.publish:
            publish(output_paths(job), job["stem"])
            print("푸시 완료. 목록 갱신과 배포는 library-manifest.yml 이 이어서 합니다.")
        else:
            print("아직 공개되지 않았습니다. 확인 후 같은 명령에 --force --publish 를 더해 실행하세요.")
    except UnicodeDecodeError:
        print("[ERROR] UTF-8 파일이 아닙니다. UTF-8로 다시 저장해 주세요.", file=sys.stderr)
        return 1
    except ConvertError as e:
        print("[ERROR] %s" % e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
