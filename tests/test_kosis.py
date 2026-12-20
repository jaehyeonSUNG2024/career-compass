import json
import unittest
from unittest import mock

from collect import kosis
from collect.common import CollectError

# KOSIS DT_118N_MON066의 2026년 8월 공표값: (빈 일자리, 상용, 임시일용), 공표 비율
PUBLISHED = {
    "C": ((38908, 3622371, 111928), 1.0),
    "J": ((4611, 734023, 24480), 0.6),
    "K": ((1279, 482533, 13156), 0.3),
    "M": ((6020, 1313825, 42586), 0.4),
}


def counts_for(months, published=PUBLISHED):
    return {
        (section, item): {month: float(value) for month in months}
        for section, (values, _) in published.items()
        for item, value in zip(kosis.ITEMS, values)
    }


def row(**changes):
    base = {
        "C1_NM": "C.제조업(10~34)",
        "C2_NM": "전체",
        "ITM_NM": "빈일자리_전체",
        "PRD_DE": "202608",
        "DT": "38908",
    }
    return {**base, **changes}


class BuildSeries(unittest.TestCase):
    def test_인원수로_계산한_비율이_공표값과_같다(self):
        for section, (values, rate) in PUBLISHED.items():
            counts = counts_for(["202607", "202608", "202609"], {section: (values, rate)})
            with mock.patch.object(kosis, "INDUSTRIES", {"x": section}):
                value = kosis.build_series(counts)[0]["points"][0]["value"]
            self.assertEqual(round(value, 1), rate, section)

    def test_묶음_산업은_인원수를_합쳐_계산한다(self):
        series = kosis.build_series(counts_for(["202607", "202608", "202609"]))
        finance = next(s for s in series if s["industry"] == "finance")
        self.assertEqual(finance["points"], [{"period": "2026-Q3", "value": 0.39}])
        self.assertEqual(finance["sampleSize"], 482533 + 13156 + 1313825 + 42586)

    def test_세_달이_모두_있는_분기만_쓴다(self):
        months = ["202603", "202604", "202605", "202606", "202607", "202608"]
        series = kosis.build_series(counts_for(months))
        self.assertEqual([p["period"] for p in series[0]["points"]], ["2026-Q2"])
        self.assertEqual(kosis.build_series(counts_for(["202607"])), [])

    def test_한_산업이라도_값이_없는_분기는_모두에서_뺀다(self):
        counts = counts_for([f"2026{m:02d}" for m in range(1, 7)])
        del counts["K", kosis.VACANCIES]["202605"]
        for s in kosis.build_series(counts):
            self.assertEqual([p["period"] for p in s["points"]], ["2026-Q1"])


class ParseRows(unittest.TestCase):
    def test_숫자가_아닌_값은_빼고_읽는다(self):
        rows = [row(), row(PRD_DE="202609", DT="-"), row(PRD_DE="202610", DT=None)]
        self.assertEqual(kosis.parse_rows(rows, "C", kosis.VACANCIES), {"202608": 38908.0})

    def test_분류가_바뀌면_멈춘다(self):
        for changed in ({"C1_NM": "B.광업(05~08)"}, {"C2_NM": "300인미만"}, {"ITM_NM": "채용_전체"}):
            with self.assertRaises(CollectError):
                kosis.parse_rows([row(**changed)], "C", kosis.VACANCIES)

    def test_산업과_항목마다_한_번씩_요청한다(self):
        names = {"C": "C.제조업(10~34)", "J": "J.정보통신업(58~63)", "K": "K.금융", "M": "M.전문"}

        def fake_fetch(url, params):
            section = params["objL1"].removeprefix(kosis.INDUSTRY_CODE)
            found = row(C1_NM=names[section], ITM_NM=kosis.ITEMS[params["itmId"]])
            return json.dumps([found]).encode()

        with mock.patch.object(kosis, "fetch", side_effect=fake_fetch) as fetch:
            counts = kosis.collect_counts("k")
        self.assertEqual(fetch.call_count, 12)
        self.assertEqual(counts["M", kosis.REGULAR], {"202608": 38908.0})

    def test_오류_응답을_알린다(self):
        error = json.dumps({"err": "10", "errMsg": "인증 KEY값이 누락되었습니다."}).encode()
        with mock.patch.object(kosis, "fetch", return_value=error):
            with self.assertRaisesRegex(CollectError, "누락"):
                kosis.request("", kosis.TABLE)


if __name__ == "__main__":
    unittest.main()
