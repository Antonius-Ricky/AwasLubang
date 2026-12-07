"""Parity test: Python severity rules vs. the shared fixture used by npm test.

Run from the repo root:  python -m unittest discover -s ml/service/tests -t .
"""

import json
import unittest
from pathlib import Path

from ml.service.severity import derive_severity_and_danger

FIXTURE = Path(__file__).resolve().parents[3] / "lib" / "domain" / "classification.fixtures.json"


class SeverityParity(unittest.TestCase):
    def test_shared_fixture(self):
        cases = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
        self.assertGreater(len(cases), 0)
        for case in cases:
            mods = case.get("modifiers", {})
            with self.subTest(case["name"]):
                got = derive_severity_and_danger(
                    case["detections"],
                    causes_accidents=mods.get("causesAccidents", False),
                    is_unlit=mods.get("isUnlit", False),
                )
                self.assertEqual(got, case["expected"])


if __name__ == "__main__":
    unittest.main()
