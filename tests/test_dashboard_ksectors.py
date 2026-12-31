"""코스피 업종 지수(2026-12-31) — 금융위원회 지수시세정보.

조용히 틀리는 지점을 잠근다: 겹치는 업종(제조 · 금융 ⊃ 보험 · 증권), 다른 시리즈의 같은 이름(KOSDAQ «화학»),
일부 페이지만 받은 채 계산, 최신일이 빠진 업종의 낡은 값, 52주 창.
"""
import importlib.util
import pathlib
import sys
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location("fetch_dashboard", ROOT / "scripts" / "fetch_dashboard.py")
fd = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fd)


def days(n):
    import datetime
    d0 = datetime.date(2025, 1, 1)
    return [(d0 + datetime.timedelta(days=i)).strftime("%Y%m%d") for i in range(n)]


class ListTests(unittest.TestCase):
    def test_no_overlapping_aggregates(self):
        for agg in ("제조", "보험", "증권", "코스피"):
            self.assertNotIn(agg, fd.KOSPI_SECTORS)
        self.assertEqual(len(fd.KOSPI_SECTORS), 21)
        self.assertEqual(len(set(fd.KOSPI_SECTORS)), 21)


class ScoreTests(unittest.TestCase):
    def test_score_line_reports_sectors(self):
        src = (ROOT / "scripts" / "fetch_dashboard.py").read_text(encoding="utf-8")
        self.assertIn("코스피업종 %d/%d", src, "업종만 실패해도 커밋 제목에 드러나야 한다")


class SectorTests(unittest.TestCase):
    def test_close_flt_and_52w_window(self):
        ds = days(6)
        rows = [(d, "화학", 100.0 + i, 1.0) for i, d in enumerate(ds)]
        rows[0] = (ds[0], "화학", 500.0, 0.0)       # 창(w52=3) 밖 고점 - 무시
        out = fd.kospi_sectors(rows, w52=3, keep=4)
        it = out["items"][0]
        self.assertEqual(out["asOf"], "2025-01-06")
        self.assertEqual((it["close"], it["flt"], it["hi"], it["lo"], it["w"]), (105.0, 1.0, 105.0, 103.0, 3))
        self.assertEqual(it["v"], [102.0, 103.0, 104.0, 105.0])
        self.assertEqual(len(it["t"]), 4)

    def test_sector_missing_latest_day_is_dropped(self):
        ds = days(3)
        rows = [(d, "화학", 10.0, 0.0) for d in ds] + [(d, "건설", 10.0, 0.0) for d in ds[:2]]
        names = [i["name"] for i in fd.kospi_sectors(rows, w52=3)["items"]]
        self.assertEqual(names, ["화학"])

    def test_zero_close_is_no_value_and_order_follows_list(self):
        d = days(1)[0]
        rows = [(d, "부동산", 5.0, 0.1), (d, "전기전자", 9.0, 0.2), (d, "금융", 0.0, 0.0)]
        self.assertEqual([i["name"] for i in fd.kospi_sectors(rows)["items"]], ["전기전자", "부동산"])
        self.assertIsNone(fd.kospi_sectors([]))


class FetchTests(unittest.TestCase):
    def _page(self, total, items):
        return {"response": {"body": {"totalCount": total, "items": {"item": items}}}}

    def _it(self, csf, nm):
        return {"basDt": "20261229", "idxCsf": csf, "idxNm": nm, "clpr": "1,000.5", "fltRt": "-0.5"}

    def test_filters_class_and_whitelist(self):
        items = [self._it("KOSPI시리즈", "화학"), self._it("KOSDAQ시리즈", "화학"),
                 self._it("KOSPI시리즈", "제조"), self._it("KRX시리즈", "KRX 반도체")]
        with patch.object(fd, "get", side_effect=[self._page(4, items)]):
            rows = fd.fsc_index_rows("k")
        self.assertEqual(rows, [("20261229", "화학", 1000.5, -0.5)])

    def test_partial_fetch_is_rejected(self):
        pages = [self._page(3, [self._it("KOSPI시리즈", "화학")]), self._page(3, [])]
        with patch.object(fd, "get", side_effect=pages):
            with self.assertRaises(RuntimeError):
                fd.fsc_index_rows("k")

    def test_fetch_failure_returns_none_and_hides_key(self):
        with patch.dict(fd.os.environ, {"DATA_GO_KR_KEY": "SECRETKEY"}), \
             patch.object(fd, "get", side_effect=Exception("boom SECRETKEY")), \
             patch.object(fd.time, "sleep"), patch("builtins.print") as pr:
            self.assertIsNone(fd.kospi_sectors_fetch())
        self.assertNotIn("SECRETKEY", " ".join(str(c) for c in pr.call_args_list))


if __name__ == "__main__":
    unittest.main()
