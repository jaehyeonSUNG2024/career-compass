"""OpenDART에서 대표 기업의 매출을 모아 산업별 성장률을 계산합니다.

python -m collect.dart --check   회사 목록의 종목코드, 공식 이름, 결산월 확인
python -m collect.dart           수집해서 sources/industry-growth/data.json 쓰기
"""

import argparse
import io
import json
import statistics
import sys
import xml.etree.ElementTree as ET
import zipfile
from datetime import date

from collect.common import ROOT, CollectError, fetch, load_key, write_data

MODULE = "industry-growth"
API = "https://opendart.fss.or.kr/api"
REPORTS = {1: "11013", 2: "11012", 3: "11014", 4: "11011"}  # 분기 -> 보고서 코드
REVENUE_NAMES = ("매출액", "수익(매출액)", "영업수익")
PERIODS = 8
MAX_COMPANIES_PER_CALL = 100

Rows = list[dict]
Growth = dict[str, dict[str, float]]  # 종목코드 -> {"2026-Q3": 증가율}


def parse_amount(text: str | None) -> int | None:
    cleaned = (text or "").replace(",", "").strip()
    try:
        return int(cleaned)
    except ValueError:
        return None


def cumulative_revenue(rows: Rows, quarter: int, basis: str) -> tuple[int, int] | None:
    """한 회사의 한 보고서에서 (당기, 전기) 연초 이후 누적 매출을 찾습니다."""
    for name in REVENUE_NAMES:
        for row in rows:
            if row["fs_div"] != basis or row["sj_div"] != "IS" or row["account_nm"] != name:
                continue
            current = parse_amount(row.get("thstrm_add_amount"))
            prior = parse_amount(row.get("frmtrm_add_amount"))
            # 1분기와 사업보고서는 기간 전체가 곧 누적입니다.
            # 반기와 3분기의 thstrm_amount는 3개월치라서 누적 금액 대신 쓰지 않습니다.
            if quarter in (1, 4):
                current = parse_amount(row.get("thstrm_amount")) if current is None else current
                prior = parse_amount(row.get("frmtrm_amount")) if prior is None else prior
            if current is not None and prior is not None:
                return current, prior
    return None


def quarterly_growth(reports: dict[int, Rows]) -> dict[int, float]:
    """한 회사, 한 해의 보고서들로 분기별 전년 동기 대비 증가율(%)을 구합니다.

    누적 금액의 차이로 분기 매출을 만들고, 전년 값은 같은 보고서의 전기 금액을 써서
    회계 기준 변경으로 다시 작성된 수치와 비교되게 합니다.
    """
    growth = {}
    for quarter in REPORTS:
        for basis in ("CFS", "OFS"):  # 연결 우선, 없으면 개별
            now = cumulative_revenue(reports.get(quarter, []), quarter, basis)
            before = (
                (0, 0)
                if quarter == 1
                else cumulative_revenue(reports.get(quarter - 1, []), quarter - 1, basis)
            )
            if now is None or before is None:
                continue
            current, prior = now[0] - before[0], now[1] - before[1]
            if prior > 0 and current >= 0:
                growth[quarter] = (current / prior - 1) * 100
                break
    return growth


def build_series(companies: dict[str, list[dict]], growth: Growth) -> tuple[list[dict], list[str]]:
    """산업별 중앙값 시계열과, 사람이 확인할 경고를 돌려줍니다.

    평균 대신 중앙값을 써서 초대형 기업이나 급증한 한 곳이 산업 전체를 대표하지 않게 합니다.
    """
    counts: dict[str, int] = {}
    for by_period in growth.values():
        for period in by_period:
            counts[period] = counts.get(period, 0) + 1
    if not counts:
        return [], ["매출 성장률을 계산할 수 있는 회사가 없습니다."]
    # 공시가 덜 올라온 최신 분기는 일부 회사만의 값이므로 제외합니다.
    enough = max(counts.values()) / 2
    periods = sorted(p for p, n in counts.items() if n >= enough)[-PERIODS:]

    series, warnings = [], []
    for industry, members in companies.items():
        values = [
            [growth[c["stock"]][p] for c in members if p in growth.get(c["stock"], {})]
            for p in periods
        ]
        missing = [c["name"] for c in members if not growth.get(c["stock"])]
        if missing:
            warnings.append(f"{industry}: 매출 자료 없음 - {', '.join(missing)}")
        if not all(values):
            warnings.append(f"{industry}: 값이 빈 분기가 있어 제외합니다.")
            continue
        series.append(
            {
                "industry": industry,
                "sampleSize": min(len(v) for v in values[-4:]),
                "points": [
                    {"period": p, "value": round(statistics.median(v), 1)}
                    for p, v in zip(periods, values)
                ],
            }
        )
    return series, warnings


def call(path: str, key: str, **params) -> dict:
    data = json.loads(fetch(f"{API}/{path}.json", {"crtfc_key": key, **params}))
    if data["status"] not in ("000", "013"):  # 013: 조회된 데이터 없음
        raise CollectError(f"OpenDART 오류 {data['status']}: {data['message']}")
    return data


def corp_codes(key: str) -> dict[str, tuple[str, str]]:
    """종목코드 -> (고유번호, 공식 회사명)"""
    body = fetch(f"{API}/corpCode.xml", {"crtfc_key": key})
    if not zipfile.is_zipfile(io.BytesIO(body)):  # 오류일 때는 ZIP 대신 XML이 옵니다.
        root = ET.fromstring(body)
        raise CollectError(f"OpenDART 오류 {root.findtext('status')}: {root.findtext('message')}")
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        root = ET.fromstring(archive.read(archive.namelist()[0]))
    found = {}
    for item in root.iter("list"):
        stock = (item.findtext("stock_code") or "").strip()
        if stock:
            found[stock] = (item.findtext("corp_code"), item.findtext("corp_name"))
    return found


def collect_growth(key: str, stocks: dict[str, str], years: range) -> Growth:
    """stocks: 종목코드 -> 고유번호"""
    codes = list(stocks.values())
    growth: Growth = {stock: {} for stock in stocks}
    for year in years:
        reports: dict[str, dict[int, Rows]] = {stock: {} for stock in stocks}
        for quarter, report in REPORTS.items():
            for start in range(0, len(codes), MAX_COMPANIES_PER_CALL):
                batch = ",".join(codes[start : start + MAX_COMPANIES_PER_CALL])
                data = call(
                    "fnlttMultiAcnt", key, corp_code=batch, bsns_year=year, reprt_code=report
                )
                for row in data.get("list", []):
                    if row["stock_code"] in reports:
                        reports[row["stock_code"]].setdefault(quarter, []).append(row)
        for stock, by_quarter in reports.items():
            for quarter, value in quarterly_growth(by_quarter).items():
                growth[stock][f"{year}-Q{quarter}"] = value
    return growth


def check_companies(key: str, companies: dict[str, list[dict]]) -> None:
    codes = corp_codes(key)
    for industry, members in companies.items():
        print(f"[{industry}] {len(members)}곳")
        for company in members:
            corp_code, official = codes.get(company["stock"], (None, None))
            if corp_code is None:
                print(f"  확인 필요: {company['stock']} {company['name']} - 종목코드를 찾을 수 없음")
                continue
            info = call("company", key, corp_code=corp_code)
            notes = []
            if official != company["name"]:
                notes.append(f"공식 이름: {official}")
            if info.get("acc_mt") != "12":
                notes.append(f"결산월이 12월이 아님: {info.get('acc_mt')}")
            print(f"  {company['stock']} {company['name']}" + "".join(f" / {n}" for n in notes))


def main() -> None:
    parser = argparse.ArgumentParser(description="OpenDART 매출 성장률 수집")
    parser.add_argument("--check", action="store_true", help="회사 목록만 확인")
    args = parser.parse_args()

    companies = json.loads((ROOT / "sources" / MODULE / "companies.json").read_text("utf-8"))
    key = load_key("DART_API_KEY")
    if args.check:
        check_companies(key, companies)
        return

    codes = corp_codes(key)
    wanted = [c for members in companies.values() for c in members]
    unknown = [f"{c['stock']} {c['name']}" for c in wanted if c["stock"] not in codes]
    if unknown:  # 상장 폐지 한 곳 때문에 매주 수집이 모두 멈추지 않게 건너뜁니다.
        print(f"주의: 종목코드를 찾을 수 없어 제외합니다 - {', '.join(unknown)}")
    stocks = {c["stock"]: codes[c["stock"]][0] for c in wanted if c["stock"] in codes}

    # 연초에는 최근 8개 분기가 3년 전까지 걸칩니다.
    this_year = date.today().year
    growth = collect_growth(key, stocks, range(this_year - 3, this_year + 1))
    series, warnings = build_series(companies, growth)
    for warning in warnings:
        print(f"주의: {warning}")
    print(f"저장: {write_data(MODULE, series).relative_to(ROOT)}")
    for s in series:
        last = s["points"][-1]
        print(f"  {s['industry']}: {last['period']} {last['value']}% (기업 {s['sampleSize']}곳)")


if __name__ == "__main__":
    try:
        main()
    except CollectError as error:
        sys.exit(f"오류: {error}")
