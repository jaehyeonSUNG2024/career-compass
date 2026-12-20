import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from collect import common, dart


def row(amount, prior, add=None, prior_add=None, name="매출액", basis="CFS", statement="IS"):
    return {
        "account_nm": name,
        "fs_div": basis,
        "sj_div": statement,
        "thstrm_amount": amount,
        "frmtrm_amount": prior,
        "thstrm_add_amount": add,
        "frmtrm_add_amount": prior_add,
    }


# 전년은 분기마다 100, 올해는 110, 120, 130, 140
YEAR = {
    1: [row("110", "100")],
    2: [row("120", "100", "230", "200")],
    3: [row("130", "100", "360", "300")],
    4: [row("500", "400")],
}


class QuarterlyGrowth(unittest.TestCase):
    def test_누적_금액의_차이로_분기_성장률을_구한다(self):
        growth = dart.quarterly_growth(YEAR)
        self.assertEqual({q: round(v) for q, v in growth.items()}, {1: 10, 2: 20, 3: 30, 4: 40})

    def test_누적_금액이_없는_반기보고서는_쓰지_않는다(self):
        growth = dart.quarterly_growth({**YEAR, 2: [row("120", "100")]})
        self.assertEqual(sorted(growth), [1, 4])

    def test_연결과_개별을_섞어_빼지_않는다(self):
        separate_only = [row("120", "100", "230", "200", basis="OFS")]
        self.assertNotIn(2, dart.quarterly_growth({**YEAR, 2: separate_only}))

        both = {
            1: [row("110", "100"), row("50", "50", basis="OFS")],
            2: [row("60", "50", "110", "100", basis="OFS")],
        }
        self.assertEqual(round(dart.quarterly_growth(both)[2]), 20)

    def test_전년_매출이_없으면_성장률을_만들지_않는다(self):
        self.assertEqual(dart.quarterly_growth({1: [row("110", "0")]}), {})
        self.assertEqual(dart.quarterly_growth({1: [row("110", "-")]}), {})

    def test_손익계산서의_매출만_읽고_영업수익도_인정한다(self):
        self.assertEqual(dart.quarterly_growth({1: [row("110", "100", statement="BS")]}), {})
        self.assertEqual(dart.quarterly_growth({1: [row("110", "100", name="영업이익")]}), {})
        bank = {1: [row("1,100", "1,000", name="영업수익")]}
        self.assertEqual(round(dart.quarterly_growth(bank)[1]), 10)


class BuildSeries(unittest.TestCase):
    companies = {
        "it": [{"stock": s, "name": s} for s in ("a", "b", "c")],
        "finance": [{"stock": "d", "name": "d"}],
    }

    def test_중앙값과_표본_수를_쓰고_덜_공시된_분기를_뺀다(self):
        growth = {
            "a": {"2026-Q1": 1.0, "2026-Q2": 2.0, "2026-Q3": 9.0},
            "b": {"2026-Q1": 3.0, "2026-Q2": 4.0},
            "c": {"2026-Q1": 500.0},
            "d": {"2026-Q1": 7.0, "2026-Q2": 8.0},
        }
        series, warnings = dart.build_series(self.companies, growth)
        self.assertEqual(
            series[0],
            {
                "industry": "it",
                "sampleSize": 2,
                "points": [
                    {"period": "2026-Q1", "value": 3.0},
                    {"period": "2026-Q2", "value": 3.0},
                ],
            },
        )
        self.assertEqual(warnings, [])

    def test_자료가_없는_산업은_빼고_알린다(self):
        series, warnings = dart.build_series(self.companies, {"a": {"2026-Q1": 1.0}})
        self.assertEqual([s["industry"] for s in series], ["it"])
        self.assertTrue(any(w.startswith("finance") for w in warnings))


class Responses(unittest.TestCase):
    """공식 개발가이드의 응답 모양을 흉내 낸 값으로, 실제 통신은 하지 않습니다."""

    def test_고유번호_ZIP에서_상장사만_읽는다(self):
        xml = (
            "<result><list><corp_code>00126380</corp_code><corp_name>삼성전자</corp_name>"
            "<stock_code>005930</stock_code></list><list><corp_code>00000001</corp_code>"
            "<corp_name>비상장</corp_name><stock_code> </stock_code></list></result>"
        )
        body = io.BytesIO()
        with zipfile.ZipFile(body, "w") as archive:
            archive.writestr("CORPCODE.xml", xml)
        with mock.patch.object(dart, "fetch", return_value=body.getvalue()):
            self.assertEqual(dart.corp_codes("k"), {"005930": ("00126380", "삼성전자")})

    def test_고유번호_오류는_ZIP이_아닌_XML로_온다(self):
        error = "<result><status>010</status><message>등록되지 않은 키입니다.</message></result>"
        with mock.patch.object(dart, "fetch", return_value=error.encode()):
            with self.assertRaisesRegex(common.CollectError, "010.*등록되지 않은"):
                dart.corp_codes("k")

    def test_보고서를_회사와_분기별로_나눠_계산한다(self):
        quarter_of = {code: quarter for quarter, code in dart.REPORTS.items()}

        def fake_fetch(url, params):
            quarter = quarter_of[params["reprt_code"]]
            if params["bsns_year"] == 2026 and quarter == 4:  # 아직 공시되지 않음
                return json.dumps({"status": "013", "message": "조회된 데이타가 없습니다."}).encode()
            rows = [{**r, "stock_code": s} for s in ("005930", "999999") for r in YEAR[quarter]]
            return json.dumps({"status": "000", "message": "정상", "list": rows}).encode()

        with mock.patch.object(dart, "fetch", side_effect=fake_fetch) as fetch:
            growth = dart.collect_growth("k", {"005930": "00126380"}, range(2025, 2027))
        self.assertEqual(fetch.call_count, 8)
        self.assertEqual(list(growth), ["005930"])
        self.assertEqual(
            sorted(growth["005930"]),
            ["2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2", "2026-Q3"],
        )

    def test_오류_상태를_알린다(self):
        error = {"status": "020", "message": "요청 제한을 초과하였습니다."}
        with mock.patch.object(dart, "fetch", return_value=json.dumps(error).encode()):
            with self.assertRaisesRegex(common.CollectError, "020"):
                dart.call("company", "k", corp_code="00126380")


class CompanyList(unittest.TestCase):
    def test_종목코드가_겹치지_않고_산업마다_최소_표본보다_많다(self):
        folder = common.ROOT / "sources" / dart.MODULE
        companies = json.loads((folder / "companies.json").read_text("utf-8"))
        minimum = json.loads((folder / "manifest.json").read_text("utf-8"))["axis"]["minSample"]
        stocks = [c["stock"] for members in companies.values() for c in members]
        self.assertEqual(len(stocks), len(set(stocks)))
        self.assertTrue(all(len(s) == 6 for s in stocks))
        self.assertTrue(all(len(members) > minimum for members in companies.values()))


class Common(unittest.TestCase):
    def test_키를_파일에서_읽고_비어_있으면_알린다(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.dict("os.environ", clear=True):
            env = Path(folder) / ".env.local"
            env.write_text("DART_API_KEY=abc\nKOSIS_API_KEY=\n", "utf-8")
            self.assertEqual(common.load_key("DART_API_KEY", env), "abc")
            with self.assertRaises(common.CollectError):
                common.load_key("KOSIS_API_KEY", env)

    def test_요청_오류에_인증키가_나오지_않는다(self):
        error = common.urllib.error.HTTPError("https://x/?crtfc_key=SECRET", 403, "SECRET", {}, None)
        with mock.patch.object(common.urllib.request, "urlopen", side_effect=error):
            with self.assertRaises(common.CollectError) as caught:
                common.fetch("https://example.test/api", {"crtfc_key": "SECRET"})
        self.assertNotIn("SECRET", str(caught.exception))

    def test_연결_오류는_실제_원인을_알린다(self):
        for reason, expected in ((TimeoutError("SECRET"), "TimeoutError"), ("SECRET", "URLError")):
            error = common.urllib.error.URLError(reason)
            with mock.patch.object(common.urllib.request, "urlopen", side_effect=error):
                with self.assertRaises(common.CollectError) as caught:
                    common.fetch("https://example.test/api", {}, attempts=1)
            self.assertEqual(str(caught.exception), f"example.test 요청에 실패했습니다 ({expected}).")

    def test_공개가_아닌_모듈과_빈_결과는_쓰지_않는다(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name, level in (("open", "public"), ("secret", "high")):
                (root / "sources" / name).mkdir(parents=True)
                (root / "sources" / name / "manifest.json").write_text(
                    json.dumps({"sensitivity": level}), "utf-8"
                )
            for name, series in (("secret", [{"industry": "it"}]), ("open", [])):
                with self.assertRaises(common.CollectError):
                    common.write_data(name, series, root)
            path = common.write_data("open", [{"industry": "it"}], root)
            self.assertFalse(json.loads(path.read_text("utf-8"))["synthetic"])


if __name__ == "__main__":
    unittest.main()
