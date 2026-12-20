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

    def call(self, method: str, path: str, **values) -> dict:
        url, data = f"https://{self.host}/api/2.2/jobs/{path}", None
        if method == "GET":
            url += f"?{urllib.parse.urlencode(values)}"
        else:
            data = json.dumps(values).encode()
        request = urllib.request.Request(url, data, {"Content-Type": "application/json"}, method=method)
        # 다른 주소로 넘겨지더라도 토큰은 따라가지 않게 합니다.
        request.add_unredirected_header("Authorization", f"Bearer {self.token}")
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.loads(response.read() or b"{}")
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", "replace")[:500]
            raise DeployError(self.scrub(f"{path}: HTTP {error.code} {detail}")) from None
        except (urllib.error.URLError, TimeoutError) as error:
            raise DeployError(f"{path}: 연결하지 못했습니다 ({type(error).__name__}).") from None


def deploy(jobs: Jobs) -> int:
    """같은 이름의 작업이 있으면 고치고, 없으면 만듭니다."""
    found = jobs.call("GET", "list", name=JOB["name"]).get("jobs", [])
    if len(found) > 1:
        raise DeployError(f"이름이 {JOB['name']}인 작업이 {len(found)}개입니다. 하나만 남겨 주세요.")
    if found:
        jobs.call("POST", "reset", job_id=found[0]["job_id"], new_settings=JOB)
        print(f"작업을 고쳤습니다: {JOB['name']}")
        return found[0]["job_id"]
    job_id = jobs.call("POST", "create", **JOB)["job_id"]
    print(f"작업을 만들었습니다: {JOB['name']}")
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
