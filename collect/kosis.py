"""KOSIS 사업체노동력조사에서 산업별 빈 일자리율을 계산합니다.

python -m collect.kosis   수집해서 sources/industry-hiring/data.json 쓰기

통계표: 고용노동부, 사업체노동력조사, 산업/규모별 고용 (2024년 이후, 표준산업분류 11차)
https://kosis.kr/statHtml/statHtml.do?orgId=118&tblId=DT_118N_MON066
"""

import json
import sys

from collect.common import ROOT, CollectError, fetch, load_key, write_data

MODULE = "industry-hiring"
URL = "https://kosis.kr/openapi/Param/statisticsParameterData.do?method=getList"
TABLE = {"orgId": "118", "tblId": "DT_118N_MON066", "objL2": "13102732820SIZES.0"}
INDUSTRY_CODE = "260225INDUSTRY_11S"  # 뒤에 산업 대분류 글자가 붙습니다.
VACANCIES, REGULAR, TEMPORARY = "16118MF_5", "16118MF_2", "16118MF_3"
ITEMS = {VACANCIES: "빈일자리_전체", REGULAR: "근로자_상용", TEMPORARY: "근로자_임시일용"}

# C 제조업, J 정보통신업, K 금융 및 보험업, M 전문, 과학 및 기술 서비스업
INDUSTRIES = {"it": "J", "manufacturing": "C", "finance": "KM"}
PERIODS = 8
MONTHS = PERIODS * 3 + 2  # 끝나지 않은 분기의 두 달까지 더 받습니다.

Counts = dict[tuple[str, str], dict[str, float]]  # (대분류, 항목) -> {"202610": 명}


def request(key: str, params: dict) -> list[dict]:
    """통계표를 조회합니다. KOSIS는 오류일 때 목록 대신 객체를 돌려줍니다."""
    rows = json.loads(fetch(URL, {"apiKey": key, "format": "json", "jsonVD": "Y", **params}))
    if isinstance(rows, dict):
        raise CollectError(f"KOSIS 오류 {rows.get('err')}: {rows.get('errMsg')}")
    return rows


def parse_rows(rows: list[dict], section: str, item: str) -> dict[str, float]:
    """월별 인원수를 읽습니다. 통계표의 코드가 바뀌어 다른 값이 오면 멈춥니다."""
    counts = {}
    for row in rows:
        names = (row["C1_NM"], row["C2_NM"], row["ITM_NM"])
        if not (
            names[0].startswith(f"{section}.")
            and names[1] == "전체"
            and names[2].startswith(ITEMS[item])
        ):
            raise CollectError(f"KOSIS 통계표의 분류가 예상과 다릅니다: {' / '.join(names)}")
        try:
            counts[row["PRD_DE"]] = float(row["DT"].replace(",", ""))
        except (AttributeError, ValueError):
            continue  # 자료 없음(-), 미상(...), 비밀보호(X)
    return counts


def quarter_months(period: str) -> list[str]:
    year, quarter = period.split("-Q")
    first = int(quarter) * 3 - 2
    return [f"{year}{month:02d}" for month in range(first, first + 3)]


def build_series(counts: Counts) -> list[dict]:
    """빈 일자리율 = 빈 일자리 / (빈 일자리 + 근로자) x 100

    공표된 비율은 소수 한 자리이고 묶음 산업의 비율은 없어서 인원수로 다시 계산합니다.
    세 달이 모두 있는 분기만 씁니다.
    """
    complete = set.intersection(*(set(by_month) for by_month in counts.values()))
    quarters = {f"{m[:4]}-Q{(int(m[4:]) + 2) // 3}" for m in complete}
    periods = sorted(q for q in quarters if complete.issuperset(quarter_months(q)))[-PERIODS:]
    if not periods:
        return []

    def total(sections: str, items: tuple[str, ...], period: str) -> float:
        return sum(
            counts[section, item][month]
            for section in sections
            for item in items
            for month in quarter_months(period)
        )

    series = []
    for industry, sections in INDUSTRIES.items():
        points = []
        for period in periods:
            vacancies = total(sections, (VACANCIES,), period)
            workers = total(sections, (REGULAR, TEMPORARY), period)
            points.append(
                {"period": period, "value": round(vacancies / (vacancies + workers) * 100, 2)}
            )
        series.append(
            {
                "industry": industry,
                "sampleSize": round(workers / 3),  # 최근 분기의 월평균 근로자 수
                "points": points,
            }
        )
    return series


def collect_counts(key: str) -> Counts:
    counts: Counts = {}
    for section in "".join(INDUSTRIES.values()):
        for item in ITEMS:
            params = {
                **TABLE,
                "objL1": INDUSTRY_CODE + section,
                "itmId": item,
                "prdSe": "M",
                "newEstPrdCnt": MONTHS,
            }
            counts[section, item] = parse_rows(request(key, params), section, item)
    return counts


def main() -> None:
    series = build_series(collect_counts(load_key("KOSIS_API_KEY")))
    print(f"저장: {write_data(MODULE, series).relative_to(ROOT)}")
    for s in series:
        last = s["points"][-1]
        print(f"  {s['industry']}: {last['period']} {last['value']}% (근로자 {s['sampleSize']:,}명)")


if __name__ == "__main__":
    try:
        main()
    except CollectError as error:
        sys.exit(f"오류: {error}")
