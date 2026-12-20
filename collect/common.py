"""수집기 공통 기능. 표준 라이브러리만 사용합니다."""

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class CollectError(Exception):
    """사용자에게 그대로 보여줄 수 있는 오류. 인증키와 요청 주소를 담지 않습니다."""


def load_key(name: str, env_file: Path = ROOT / ".env.local") -> str:
    """환경 변수(GitHub Actions)를 먼저 보고, 없으면 .env.local에서 읽습니다."""
    value = os.environ.get(name, "").strip()
    if not value and env_file.exists():
        for line in env_file.read_text("utf-8-sig").splitlines():
            key, _, raw = line.partition("=")
            if key.strip() == name:
                value = raw.strip().strip("\"'")
    if not value:
        raise CollectError(f"{name}가 비어 있습니다. .env.local 파일에 인증키를 넣어 주세요.")
    return value


def fetch(url: str, params: dict, attempts: int = 3, timeout: int = 60) -> bytes:
    """일시적인 오류만 다시 시도합니다. 주소에 인증키가 있으므로 오류에 주소를 남기지 않습니다."""
    host = urllib.parse.urlsplit(url).netloc
    full = f"{url}{'&' if '?' in url else '?'}{urllib.parse.urlencode(params)}"
    reason = ""
    for attempt in range(attempts):
        if attempt:
            time.sleep(2**attempt)
        try:
            with urllib.request.urlopen(full, timeout=timeout) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            reason = f"HTTP {error.code}"
            if error.code < 500:
                break
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            cause = getattr(error, "reason", None)  # URLError는 시간 초과 같은 실제 원인을 안에 담습니다.
            reason = type(cause if isinstance(cause, Exception) else error).__name__
    raise CollectError(f"{host} 요청에 실패했습니다 ({reason}).")


def write_data(module: str, series: list[dict], root: Path = ROOT) -> Path:
    """화면이 읽는 data.json을 씁니다. 공개 저장소에 올라가므로 공개 모듈만 허용합니다."""
    folder = root / "sources" / module
    manifest = json.loads((folder / "manifest.json").read_text("utf-8"))
    if manifest["sensitivity"] != "public":
        raise CollectError(f"{module}은 공개 데이터가 아니어서 저장소에 쓸 수 없습니다.")
    if not series:
        raise CollectError(f"{module}에 쓸 수 있는 값이 없습니다. 기존 파일은 그대로 둡니다.")
    data = {"synthetic": False, "retrievedAt": date.today().isoformat(), "series": series}
    path = folder / "data.json"
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return path
