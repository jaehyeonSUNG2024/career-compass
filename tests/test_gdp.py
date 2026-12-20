import json
import unittest
from unittest import mock

from collect import gdp, kosis
from collect.common import CollectError


def values_for(periods):
    """금융 100 -> 110, 전문기술 300 -> 300처럼 해마다 다르게 크는 가짜 부가가치"""
    start = {"1114": 1000.0, "1103": 2000.0, "1108": 1000.0, "11501": 3000.0}
    yearly = {"1114": 1.02, "1103": 1.05, "1108": 1.10, "11501": 1.0}
    return {
        account: {p: start[account] * yearly[account] ** (int(p[:4]) - 2023) for p in periods}
        for account in gdp.ACCOUNTS
    }


def quarters(first_year, last_year):
    return [f"{y}-Q{q}" for y in range(first_year, last_year + 1) for q in range(1, 5)]


def row(**changes):
    base = {"C1_NM": "제조업", "UNIT_NM": "십억원", "PRD_DE": "202603", "DT": "175747.4"}
    return {**base, **changes}


class BuildSeries(unittest.TestCase):
    def test_같은_분기끼리_비교하고_묶음은_금액을_더해_계산한다(self):
        series = gdp.build_series(values_for(quarters(2023, 2024)))
        latest = {s["industry"]: s["points"][-1] for s in series}
        self.assertEqual(latest["it"], {"period": "2024-Q4", "value": 2.0})
        self.assertEqual(latest["manufacturing"]["value"], 5.0)
        # (1100 + 3000) / (1000 + 3000) = 2.5%. 두 성장률의 평균인 5%가 아닙니다.
        self.assertEqual(latest["finance"]["value"], 2.5)

    def test_최근_8개_분기와_조원_단위_규모를_남긴다(self):
        series = gdp.build_series(values_for(quarters(2023, 2026)))
        periods = [p["period"] for p in series[0]["points"]]
        self.assertEqual(periods, quarters(2025, 2026))
        finance = next(s for s in series if s["industry"] == "finance")
        self.assertEqual(finance["sampleSize"], 4)  # 1331 + 3000 십억원

    def test_한_산업이라도_값이_없는_분기는_모두에서_뺀다(self):
        values = values_for(quarters(2023, 2024))
        del values["1108"]["2024-Q4"]
        for s in gdp.build_series(values):
            self.assertEqual(s["points"][-1]["period"], "2024-Q3")

    def test_전년_값이_없으면_빈_목록이다(self):
        self.assertEqual(gdp.build_series(values_for(quarters(2024, 2024))), [])


class ParseRows(unittest.TestCase):
    def test_기간의_끝_두_자리를_분기로_읽는다(self):
        rows = [row(), row(PRD_DE="202604", DT="-"), row(PRD_DE="202701", DT=None)]
        self.assertEqual(gdp.parse_rows(rows, "1103"), {"2026-Q3": 175747.4})

    def test_분류나_단위가_바뀌면_멈춘다(self):
        for changed in ({"C1_NM": "광공업"}, {"UNIT_NM": "억원"}):
            with self.assertRaises(CollectError):
                gdp.parse_rows([row(**changed)], "1103")

    def test_계정마다_한_번씩_요청한다(self):
        def fake_fetch(url, params):
            account = params["objL1"].removeprefix(gdp.ACCOUNT_CODE)
            return json.dumps([row(C1_NM=gdp.ACCOUNTS[account])]).encode()

        with mock.patch.object(kosis, "fetch", side_effect=fake_fetch) as fetch:
            values = gdp.collect_values("k")
        self.assertEqual(fetch.call_count, 4)
        self.assertEqual(values["11501"], {"2026-Q3": 175747.4})


if __name__ == "__main__":
    unittest.main()
