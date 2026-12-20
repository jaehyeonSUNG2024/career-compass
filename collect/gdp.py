"""한국은행 국민계정에서 산업별 실질 성장률을 계산합니다.

python -m collect.gdp   수집해서 sources/industry-gdp/data.json 쓰기

통계표: 한국은행, 경제활동별 GDP 및 GNI (원계열, 실질, 분기)
https://kosis.kr/statHtml/statHtml.do?orgId=301&tblId=DT_200Y106
"""

import sys

from collect.common import ROOT, CollectError, load_key, write_data
from collect.kosis import request

MODULE = "industry-gdp"
TABLE = {"orgId": "301", "tblId": "DT_200Y106", "itmId": "13103136275999"}
ACCOUNT_CODE = "13102136275ACC_ITEM."  # 뒤에 아래 계정 번호가 붙습니다.
ACCOUNTS = {
    "1114": "정보통신업",
    "1103": "제조업",
    "1108": "금융 및 보험업",
    "11501": "전문 과학 및 기술관련 서비스업",
}
INDUSTRIES = {"it": ("1114",), "manufacturing": ("1103",), "finance": ("1108", "11501")}
PERIODS = 8
UNIT = "십억원"

Values = dict[str, dict[str, float]]  # 계정 번호 -> {"2026-Q3": 부가가치(십억원)}


def parse_rows(rows: list[dict], account: str) -> dict[str, float]:
    """분기별 부가가치를 읽습니다. 통계표의 코드나 단위가 바뀌면 멈춥니다."""
    values = {}
    for row in rows:
        if row["C1_NM"] != ACCOUNTS[account] or row["UNIT_NM"] != UNIT:
            raise CollectError(
                f"KOSIS 통계표의 분류가 예상과 다릅니다: {row['C1_NM']} ({row['UNIT_NM']})"
            )
        period = row["PRD_DE"]  # 분기 자료에서 202603은 3월이 아니라 3분기입니다.
        try:
            values[f"{period[:4]}-Q{int(period[4:])}"] = float(row["DT"].replace(",", ""))
        except (AttributeError, ValueError):
            continue  # 자료 없음(-)
    return values


def year_before(period: str) -> str:
    return f"{int(period[:4]) - 1}{period[4:]}"


def build_series(values: Values) -> list[dict]:
    """전년 동기 대비 증가율(%). 계절 영향을 피하려고 같은 분기끼리 비교합니다.

    묶음 산업은 실질 부가가치를 더해 계산합니다. 실질값은 엄밀히는 더해지지 않지만,
    공표된 사업서비스업과 그 하위 산업의 합으로 비교한 최근 8개 분기 오차는 0.1%p 미만이었습니다.
    """
    complete = set.intersection(*(set(by_period) for by_period in values.values()))
    periods = sorted(p for p in complete if year_before(p) in complete)[-PERIODS:]
    if not periods:
        return []

    def total(accounts: tuple[str, ...], period: str) -> float:
        return sum(values[account][period] for account in accounts)

    return [
        {
            "industry": industry,
            "sampleSize": round(total(accounts, periods[-1]) / 1000),  # 조원
            "points": [
                {
                    "period": p,
                    "value": round((total(accounts, p) / total(accounts, year_before(p)) - 1) * 100, 1),
                }
                for p in periods
            ],
        }
        for industry, accounts in INDUSTRIES.items()
    ]


def collect_values(key: str) -> Values:
    return {
        account: parse_rows(
            request(
                key,
                {
                    **TABLE,
                    "objL1": ACCOUNT_CODE + account,
                    "prdSe": "Q",
                    "newEstPrdCnt": PERIODS + 4,
                },
            ),
            account,
        )
        for account in ACCOUNTS
    }


def main() -> None:
    series = build_series(collect_values(load_key("KOSIS_API_KEY")))
    print(f"저장: {write_data(MODULE, series).relative_to(ROOT)}")
    for s in series:
        last = s["points"][-1]
        print(f"  {s['industry']}: {last['period']} {last['value']}% (부가가치 {s['sampleSize']}조원)")


if __name__ == "__main__":
    try:
        main()
    except CollectError as error:
        sys.exit(f"오류: {error}")
