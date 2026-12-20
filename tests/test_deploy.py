import io
import unittest
import urllib.error
from contextlib import redirect_stdout
from unittest import mock

from collect.common import ROOT
from deploy import databricks_job as deploy

HOST, TOKEN = "dbc-1234.cloud.databricks.com", "dapi-SECRET"


class FakeJobs(deploy.Jobs):
    """실제 통신 없이 응답을 정해 두고 호출을 기록합니다."""

    def __init__(self, answers):
        super().__init__(f"https://{HOST}/?o=12", TOKEN)
        self.answers, self.calls = answers, []

    def call(self, method, path, **values):
        self.calls.append((method, path, values))
        return self.answers[path]


def quiet(function, *args, **kwargs):
    with redirect_stdout(io.StringIO()):
        return function(*args, **kwargs)


class Definition(unittest.TestCase):
    def test_main의_노트북을_매주_일요일_한국_시간으로_실행한다(self):
        self.assertEqual(deploy.JOB["git_source"]["git_branch"], "main")
        self.assertEqual(deploy.JOB["schedule"]["timezone_id"], "Asia/Seoul")
        self.assertTrue((ROOT / deploy.JOB["tasks"][0]["notebook_task"]["notebook_path"]).exists())


class Deploy(unittest.TestCase):
    def test_없으면_만들고_있으면_고친다(self):
        saved = {"settings": deploy.JOB}
        jobs = FakeJobs({"list": {}, "create": {"job_id": 7}, "get": saved})
        self.assertEqual(quiet(deploy.deploy, jobs), 7)
        self.assertEqual([c[1] for c in jobs.calls], ["list", "create", "get"])

        jobs = FakeJobs({"list": {"jobs": [{"job_id": 3}]}, "update": {}, "get": saved})
        self.assertEqual(quiet(deploy.deploy, jobs), 3)
        self.assertEqual(jobs.calls[1], ("POST", "update", {"job_id": 3, "new_settings": deploy.JOB}))

    def test_저장된_예약이_정의와_다르면_실패한다(self):
        paused = {**deploy.JOB, "schedule": {**deploy.JOB["schedule"], "pause_status": "PAUSED"}}
        jobs = FakeJobs({"list": {}, "create": {"job_id": 7}, "get": {"settings": paused}})
        with self.assertRaisesRegex(deploy.DeployError, "pause_status"):
            quiet(deploy.deploy, jobs)

    def test_실패하면_원인을_알리고_계정과_주소는_가린다(self):
        jobs = FakeJobs(
            {
                "run-now": {"run_id": 1},
                "runs/get": {
                    "state": {"life_cycle_state": "TERMINATED", "result_state": "FAILED"},
                    "tasks": [{"run_id": 2}],
                },
                "runs/get-output": {"error": f"FileNotFoundError /Users/me@example.com on {HOST} {TOKEN}"},
            }
        )
        with self.assertRaises(deploy.DeployError) as caught:
            quiet(deploy.run, jobs, 5)
        message = str(caught.exception)
        self.assertIn("FileNotFoundError", message)
        for secret in ("me@example.com", HOST, TOKEN):
            self.assertNotIn(secret, message)
        self.assertEqual(jobs.calls[-1], ("GET", "runs/get-output", {"run_id": 2}))


class Connection(unittest.TestCase):
    def test_토큰을_databricks가_아닌_곳으로_보내지_않는다(self):
        for host in ("", "http://x.databricks.com", "https://databricks.com.example.test", "https://evildatabricks.com"):
            with self.assertRaises(deploy.DeployError):
                deploy.Jobs(host, TOKEN)
        self.assertEqual(deploy.Jobs(f" {HOST} ", TOKEN).host, HOST)

    def test_요청_오류에서도_가린다(self):
        body = io.BytesIO(f"me@example.com is not allowed on {HOST}".encode())
        error = urllib.error.HTTPError(f"https://{HOST}", 403, "Forbidden", {}, body)
        with mock.patch.object(deploy.OPENER, "open", side_effect=error):
            with self.assertRaisesRegex(deploy.DeployError, "HTTP 403") as caught:
                deploy.Jobs(HOST, TOKEN).call("GET", "list", name="x")
        self.assertNotIn("me@example.com", str(caught.exception))
        self.assertNotIn(HOST, str(caught.exception))

    def test_인증이_거절되면_값은_숨기고_형식만_알린다(self):
        cases = (TOKEN, "dapi로 시작함"), ("a1" * 32, "토큰 ID"), (f"https://{HOST}", "주소로 보임"), ("abc", "시작하지 않음")
        for token, expected in cases:
            error = urllib.error.HTTPError(f"https://{HOST}", 401, "Unauthorized", {}, io.BytesIO(b"{}"))
            with mock.patch.object(deploy.OPENER, "open", side_effect=error):
                with self.assertRaisesRegex(deploy.DeployError, expected) as caught:
                    deploy.Jobs(HOST, token).call("GET", "list", name="x")
            self.assertNotIn(token, str(caught.exception))
            self.assertNotIn(HOST, str(caught.exception))

    def test_다른_주소로_넘겨지면_따라가지_않는다(self):
        handler = deploy.NoRedirect()
        request = deploy.urllib.request.Request(f"https://{HOST}/api")
        self.assertIsNone(handler.redirect_request(request, None, 302, "Found", {}, "https://example.test/"))
        self.assertTrue(any(isinstance(h, deploy.NoRedirect) for h in deploy.OPENER.handlers))


if __name__ == "__main__":
    unittest.main()
