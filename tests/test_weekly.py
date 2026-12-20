import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

from collect import common, dart, gdp, kosis, weekly

MONDAY = date(2026, 12, 21)


class Decide(unittest.TestCase):
    def test_예약_실행은_그_주에_한_번만_수집한다(self):
        connect = mock.Mock(return_value=True)
        self.assertTrue(weekly.decide(date(2026, 12, 20), MONDAY, True, connect)[0])
        connect.reset_mock()
        self.assertFalse(weekly.decide(MONDAY, date(2026, 12, 26), True, connect)[0])
        connect.assert_not_called()

    def test_해가_바뀌는_주도_한_주로_본다(self):
        self.assertFalse(weekly.decide(date(2026, 12, 28), date(2027, 1, 2), True, lambda: True)[0])
        self.assertTrue(weekly.decide(date(2026, 12, 28), date(2027, 1, 4), True, lambda: True)[0])

    def test_연결되지_않으면_다음_예약으로_미룬다(self):
        run, message = weekly.decide(date(2026, 12, 14), MONDAY, True, lambda: False)
        self.assertFalse(run)
        self.assertTrue(message.startswith("::warning::"))

    def test_값이_오래되면_실패로_알린다(self):
        self.assertFalse(weekly.decide(date(2026, 12, 7), MONDAY, True, lambda: False)[0])
        with self.assertRaisesRegex(common.CollectError, "2026-12-06"):
            weekly.decide(date(2026, 12, 6), MONDAY, True, lambda: False)

    def test_직접_실행하면_항상_시도하고_연결되지_않으면_실패한다(self):
        self.assertTrue(weekly.decide(MONDAY, MONDAY, False, lambda: True)[0])
        with self.assertRaises(common.CollectError):
            weekly.decide(MONDAY, MONDAY, False, lambda: False)


class Files(unittest.TestCase):
    def test_가장_오래된_수집일을_쓴다(self):
        days = {gdp.MODULE: "2026-12-21", kosis.MODULE: "2026-12-14", dart.MODULE: "2026-12-21"}
        with tempfile.TemporaryDirectory() as folder:
            for module, day in days.items():
                path = Path(folder, "sources", module)
                path.mkdir(parents=True)
                (path / "data.json").write_text(json.dumps({"retrievedAt": day}), "utf-8")
            self.assertEqual(weekly.last_collected(Path(folder)), date(2026, 12, 14))

    def test_결정을_다음_단계에_넘긴다(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder, "output")
            env = {"GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_OUTPUT": str(output)}
            with mock.patch.dict("os.environ", env), mock.patch.object(weekly, "reachable", return_value=True):
                with mock.patch("builtins.print"):
                    weekly.main()
            self.assertEqual(output.read_text("utf-8"), "run=true\n")


if __name__ == "__main__":
    unittest.main()
