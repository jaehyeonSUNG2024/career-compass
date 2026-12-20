"""databricks_job.json대로 Databricks 작업을 만들거나 고치고, 한 번 실행해 결과를 확인합니다.

공개 저장소의 실행 로그는 누구나 볼 수 있으므로 작업 공간 주소, 계정 이름, 토큰은 출력하지 않습니다.
"""

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

JOB = json.loads(Path(__file__).with_suffix(".json").read_text("utf-8"))
FINISHED = ("TERMINATED", "SKIPPED", "INTERNAL_ERROR")


class DeployError(Exception):
    """로그에 그대로 남겨도 되는 오류."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """다른 주소로 넘겨지면 토큰을 들고 따라가지 않고 오류로 끝냅니다."""

    def redirect_request(self, *args, **kwargs):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


class Jobs:
    """Databricks Jobs API. 토큰은 databricks.com 주소로만 보냅니다."""

    def __init__(self, host: str, token: str):
        host = host.strip()
        parts = urllib.parse.urlsplit(host if "://" in host else f"https://{host}")
        if parts.scheme != "https" or not (parts.hostname or "").endswith(".databricks.com"):
            raise DeployError("DATABRICKS_HOST는 https://로 시작해 .databricks.com으로 끝나는 작업 공간 주소여야 합니다.")
        if not token.strip():
            raise DeployError("DATABRICKS_TOKEN이 비어 있습니다.")
        self.host, self.token = parts.hostname, token.strip()

    def scrub(self, text: str) -> str:
        text = text.replace(self.token, "(토큰)").replace(self.host, "(작업 공간)")
        return re.sub(r"[\w.+-]+@[\w-]+\.[\w.-]+", "(계정)", text)

    def shape(self) -> str:
        """비밀 값을 드러내지 않고 잘못 넣었는지만 짐작하게 하는 설명."""
        if self.token.startswith("dapi"):
            token = "dapi로 시작함"
        elif re.fullmatch(r"[0-9a-f]{64}", self.token):
            token = "토큰 값이 아니라 토큰 ID로 보임"
        elif "databricks.com" in self.token:
            token = "토큰이 아니라 주소로 보임"
        else:
            token = "dapi로 시작하지 않음"
        host = "작업 공간 주소 형식" if re.match(r"dbc-[\w-]+\.cloud\.", self.host) else "dbc-로 시작하지 않는 주소"
        return f"등록된 값의 형식: 토큰은 {token}, 주소는 {host}."

    def call(self, method: str, path: str, **values) -> dict:
        url, data = f"https://{self.host}/api/2.2/jobs/{path}", None
        if method == "GET":
            url += f"?{urllib.parse.urlencode(values)}"
        else:
            data = json.dumps(values).encode()
        headers = {"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"}
        request = urllib.request.Request(url, data, headers, method=method)
        try:
            with OPENER.open(request, timeout=60) as response:
                return json.loads(response.read() or b"{}")
        except urllib.error.HTTPError as error:
            if 300 <= error.code < 400:
                raise DeployError(f"{path}: 다른 주소로 넘겨졌습니다. {self.shape()}") from None
            detail = error.read().decode("utf-8", "replace")[:500]
            if error.code == 401:
                detail += f"\n{self.shape()}"
            raise DeployError(self.scrub(f"{path}: HTTP {error.code} {detail}")) from None
        except (urllib.error.URLError, TimeoutError) as error:
            raise DeployError(f"{path}: 연결하지 못했습니다 ({type(error).__name__}).") from None


def deploy(jobs: Jobs) -> int:
    """같은 이름의 작업이 있으면 고치고, 없으면 만듭니다."""
    found = jobs.call("GET", "list", name=JOB["name"]).get("jobs", [])
    if len(found) > 1:
        raise DeployError(f"이름이 {JOB['name']}인 작업이 {len(found)}개입니다. 하나만 남겨 주세요.")
    if found:
        job_id = found[0]["job_id"]
        # reset은 Databricks 화면에서 넣은 실패 알림까지 지우므로 쓰지 않습니다.
        jobs.call("POST", "update", job_id=job_id, new_settings=JOB)
        print(f"작업을 고쳤습니다: {JOB['name']}")
    else:
        job_id = jobs.call("POST", "create", **JOB)["job_id"]
        print(f"작업을 만들었습니다: {JOB['name']}")

    saved = jobs.call("GET", "get", job_id=job_id)["settings"]
    for part in ("schedule", "git_source"):
        wrong = [key for key, value in JOB[part].items() if saved.get(part, {}).get(key) != value]
        if wrong:
            raise DeployError(f"저장된 {part}의 {', '.join(wrong)} 값이 정의와 다릅니다.")
    print(f"예약 확인: {JOB['schedule']['quartz_cron_expression']} ({JOB['schedule']['timezone_id']})")
    return job_id


def run(jobs: Jobs, job_id: int, wait: int = 10, limit: int = 1800) -> None:
    run_id = jobs.call("POST", "run-now", job_id=job_id)["run_id"]
    print("시험 실행을 시작했습니다.", flush=True)
    for _ in range(limit // wait):
        result = jobs.call("GET", "runs/get", run_id=run_id)
        if result["state"]["life_cycle_state"] in FINISHED:
            break
        time.sleep(wait)
    else:
        raise DeployError(f"{limit // 60}분 안에 끝나지 않았습니다.")

    state = result["state"]
    if state.get("result_state") == "SUCCESS":
        print(f"시험 실행 성공 ({result.get('run_duration', 0) // 1000}초)")
        return
    lines = [f"시험 실행 실패: {state.get('result_state', state['life_cycle_state'])} {state.get('state_message', '')}"]
    for task in result.get("tasks", []):
        lines.append(jobs.call("GET", "runs/get-output", run_id=task["run_id"]).get("error", "")[:1500])
    raise DeployError(jobs.scrub("\n".join(lines)))


def main() -> None:
    jobs = Jobs(os.environ.get("DATABRICKS_HOST", ""), os.environ.get("DATABRICKS_TOKEN", ""))
    run(jobs, deploy(jobs))


if __name__ == "__main__":
    try:
        main()
    except DeployError as error:
        sys.exit(f"오류: {error}")
