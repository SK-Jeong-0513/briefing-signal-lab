"""코스피 시장 체력(ADR · 52주 신고/신저, 2026-12-31) — 금융위원회 주식시세정보.

조용히 틀리는 지점을 잠근다: 우선주 섞임, 일부 페이지만 받은 채 계산, 상장 52주 미만 종목의
'당연한 신고가', 거래정지(가격 0) 종목.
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


class CommonStockTests(unittest.TestCase):
    def test_isin_rule_keeps_common_and_drops_preferred(self):
        self.assertTrue(fd._is_common("KR7000020008"))     # 동화약품
        self.assertFalse(fd._is_common("KR7000101006"))    # 유한양행우
        self.assertFalse(fd._is_common("KR700088K015"))    # 한화3우B
        self.assertFalse(fd._is_common(""))


class AdrTests(unittest.TestCase):
    def test_adr_is_sum_of_ups_over_sum_of_downs(self):
        ds = days(20)
        rows = []
        for d in ds:   # 매일 상승 3 · 하락 2 · 보합 1
            rows += [(d, "A%d" % k, 1.0, 10, 9) for k in range(3)]
            rows += [(d, "B%d" % k, -1.0, 10, 9) for k in range(2)]
            rows += [(d, "C0", 0.0, 10, 9)]
        out = fd.kospi_breadth(rows, adr_n=20, w52=250, keep=60)
        self.assertEqual(out["adr_kospi"]["v"], [150.0])
        self.assertEqual(out["adr_kospi"]["n"], 6)
        self.assertNotIn("hi52_kospi", out, "250거래일이 안 되면 신고/신저를 만들지 않는다")

    def test_fewer_days_than_window_gives_no_adr(self):
        rows = [(d, "A", 1.0, 1, 1) for d in days(19)]
        self.assertEqual(fd.kospi_breadth(rows, adr_n=20), {})


class Week52Tests(unittest.TestCase):
    def test_new_high_low_and_young_listing_and_halt(self):
        ds = days(6)   # w52=3 으로 줄여 본다
        rows = []
        for i, d in enumerate(ds):
            rows.append((d, "OLD", 0.0, 10 + (5 if i == 5 else 0), 5 - (3 if i == 4 else 0)))
            if i >= 4:
                rows.append((d, "NEW", 1.0, 100 + i, 90))   # 상장 2일 - 세지 않는다
            rows.append((d, "HALT", 0.0, 0 if i == 5 else 20, 0 if i == 5 else 15))
        out = fd.kospi_breadth(rows, adr_n=1, w52=3, keep=3)
        self.assertEqual(out["hi52_kospi"]["v"], [0, 0, 1])   # i=5 OLD 고가 15 > 10
        self.assertEqual(out["lo52_kospi"]["v"], [0, 1, 0])   # i=4 OLD 저가 2 < 5
        self.assertEqual(len(out["hi52_kospi"]["t"]), 3)


class FetchTests(unittest.TestCase):
    def _page(self, total, items):
        return {"response": {"body": {"totalCount": total, "items": {"item": items}}}}

    def test_partial_fetch_is_rejected(self):
        it = [{"basDt": "20261229", "isinCd": "KR7000020008", "fltRt": "1", "hipr": "1", "lopr": "1"}]
        pages = [self._page(3, it), self._page(3, [])]
        with patch.object(fd, "get", side_effect=pages):
            with self.assertRaises(RuntimeError):
                fd.fsc_kospi_rows("k")

    def test_preferred_rows_are_dropped_and_pages_followed(self):
        a = {"basDt": "20261229", "isinCd": "KR7000020008", "fltRt": ".77", "hipr": "5,250", "lopr": "5170"}
        b = {"basDt": "20261229", "isinCd": "KR7000101006", "fltRt": "-1", "hipr": "1", "lopr": "1"}
        with patch.object(fd, "get", side_effect=[self._page(2, [a]), self._page(2, b)]):
            rows = fd.fsc_kospi_rows("k")
        self.assertEqual(rows, [("20261229", "KR7000020008", 0.77, 5250.0, 5170.0)])

    def test_failure_message_does_not_leak_the_key(self):
        with patch.object(fd, "get", side_effect=OSError("boom SECRETKEY")), patch.object(fd.time, "sleep"):
            with self.assertRaises(RuntimeError) as cm:
                fd.fsc_kospi_rows("SECRETKEY")
        self.assertNotIn("SECRETKEY", str(cm.exception))

    def test_no_key_is_not_fatal(self):
        with patch.dict(fd.os.environ, {"DATA_GO_KR_KEY": ""}):
            self.assertEqual(fd.kospi_breadth_fetch(), {})

    def test_score_line_counts_breadth(self):
        src = (ROOT / "scripts" / "fetch_dashboard.py").read_text(encoding="utf-8")
        self.assertIn("시장체력 %d/%d", src)


if __name__ == "__main__":
    unittest.main()
