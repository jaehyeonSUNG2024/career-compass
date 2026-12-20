"""GitHub Actions에서 지금 수집할지 정합니다.

GitHub 서버 중 일부는 KOSIS에 연결되지 않습니다. 2026-12-20에 시험한 16대 중 7대가 그랬고, 같은 서버에서는
다시 시도해도 결과가 같았습니다. 실행할 때마다 서버가 바뀌므로, 예약은 매일 하되 그 주에 아직 받지 못했을 때만
수집합니다.
"""

import json
import os
import socket
import sys
from collections.abc import Callable
from datetime import date
from pathlib import Path

from collect import dart, gdp, kosis
from collect.common import ROOT, CollectError

HOST = "kosis.kr"
STALE_DAYS = 14  # 이보다 오래되면 실패로 처리해 GitHub가 메일로 알리게 합니다.


def last_collected(root: Path = ROOT) -> date:
    """세 모듈 중 가장 오래된 수집일."""
    files = [root / "sources" / module / "data.json" for module in (gdp.MODULE, kosis.MODULE, dart.MODULE)]
    return min(date.fromisoformat(json.loads(file.read_text("utf-8"))["retrievedAt"]) for file in files)


def reachable(host: str = HOST, timeout: int = 15) -> bool:
    try:
        with socket.create_connection((host, 443), timeout=timeout):
            return True
    except OSError:
        return False


def decide(last: date, today: date, scheduled: bool, connect: Callable[[], bool]) -> tuple[bool, str]:
    """(수집할지, 알릴 말). 예약 실행이 아니면 수집일과 관계없이 시도합니다."""
    if scheduled and last.isocalendar()[:2] == today.isocalendar()[:2]:
        return False, f"이번 주 값을 이미 받았습니다 ({last})."
    if connect():
        return True, f"{HOST}에 연결됩니다. 수집을 시작합니다."
    if scheduled and (today - last).days <= STALE_DAYS:
        return False, f"::warning::이 서버는 {HOST}에 연결되지 않습니다. 다음 예약 때 다시 시도합니다."
    raise CollectError(f"이 서버는 {HOST}에 연결되지 않습니다 (마지막 수집 {last}). 다시 실행하면 다른 서버를 씁니다.")


def main() -> None:
    scheduled = os.environ.get("GITHUB_EVENT_NAME") == "schedule"
    run, message = decide(last_collected(), date.today(), scheduled, reachable)
    print(message)
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a", encoding="utf-8") as file:
            file.write(f"run={str(run).lower()}\n")


if __name__ == "__main__":
    try:
        main()
    except CollectError as error:
        sys.exit(f"오류: {error}")
