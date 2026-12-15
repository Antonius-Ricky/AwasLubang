"""Decision rules of the pipeline: review flags, hidden class, repair_verdict.

The detector and gate are stubbed, so these run in milliseconds and test only the
contract logic. Detector/Ultralytics parity is covered by test_detector_parity.py.

Run from the repo root:  python -m unittest ml.service.tests.test_pipeline -v
"""

import json
import unittest
from pathlib import Path

from PIL import Image

from ml.service.detector import Box
from ml.service.gate import GateResult
from ml.service.pipeline import NOT_ROAD_MESSAGE, Pipeline, load_config

ROOT = Path(__file__).resolve().parents[3]
# The detector the service is configured to use (ml/configs/service.yaml).
DETECTOR = load_config(ROOT)["detector_onnx"]
IMAGE = Image.new("RGB", (640, 480), (120, 120, 120))


class StubGate:
    def __init__(self, result: GateResult):
        self.result = result

    def check(self, _image):
        return self.result


def pipeline(boxes, gate=GateResult(is_road=True, road_confidence=0.99, uncertain=False)):
    p = Pipeline(ROOT, load_gate=False)
    p.gate = StubGate(gate)
    p.detector.predict = lambda _image: boxes
    return p


def pothole(conf, w=0.1, h=0.1):
    return Box(cls=4, name="pothole", confidence=conf, bbox=[0.4, 0.5, w, h])


@unittest.skipUnless(DETECTOR.exists(), "needs the configured detector")
class ReportContext(unittest.TestCase):
    def test_not_a_road_is_rejected_with_the_exact_message(self):
        gate = GateResult(is_road=False, road_confidence=0.02, uncertain=False)
        r = pipeline([pothole(0.9)], gate).classify(IMAGE)
        self.assertFalse(r["is_road"])
        self.assertEqual(r["rejection_reason"], NOT_ROAD_MESSAGE)
        self.assertEqual(r["detections"], [])
        self.assertFalse(r["needs_human_review"])
        self.assertNotIn("repair_verdict", r)

    def test_uncertain_gate_is_accepted_for_review_never_rejected(self):
        gate = GateResult(is_road=True, road_confidence=0.4, uncertain=True)
        r = pipeline([pothole(0.9)], gate).classify(IMAGE)
        self.assertTrue(r["is_road"])
        self.assertNotIn("rejection_reason", r)
        self.assertTrue(r["needs_human_review"])

    def test_confident_pothole_is_trusted(self):
        r = pipeline([pothole(0.8)]).classify(IMAGE)
        self.assertEqual(r["severity"], "moderate")
        self.assertEqual(r["danger_level"], "medium")
        self.assertFalse(r["needs_human_review"])
        self.assertEqual(len(r["detections"]), 1)

    def test_weak_detection_is_kept_but_flagged(self):
        r = pipeline([pothole(0.4)]).classify(IMAGE)
        self.assertEqual(r["severity"], "moderate")  # counts toward severity
        self.assertTrue(r["needs_human_review"])     # but a human checks it

    def test_strong_detection_vouches_for_weak_ones_beside_it(self):
        r = pipeline([pothole(0.82), pothole(0.39), pothole(0.5)]).classify(IMAGE)
        self.assertEqual(len(r["detections"]), 3)
        self.assertFalse(r["needs_human_review"])

    def test_mid_band_detection_does_not_vouch(self):
        r = pipeline([pothole(0.7), pothole(0.4)]).classify(IMAGE)
        self.assertTrue(r["needs_human_review"])

    def test_detection_below_min_confidence_is_dropped(self):
        r = pipeline([pothole(0.30)]).classify(IMAGE)
        self.assertEqual(r["detections"], [])
        self.assertEqual(r["severity"], "minor")

    def test_no_detections_asks_for_review(self):
        # The detector misses ~46% of pothole photos, so "nothing found" must not
        # quietly become a clean "minor" result.
        r = pipeline([]).classify(IMAGE)
        self.assertEqual(r["severity"], "minor")
        self.assertTrue(r["needs_human_review"])

    def test_other_corruption_is_never_returned(self):
        boxes = [Box(cls=3, name="other_corruption", confidence=0.95, bbox=[0.1, 0.1, 0.3, 0.3]), pothole(0.9)]
        r = pipeline(boxes).classify(IMAGE)
        self.assertEqual([d["type"] for d in r["detections"]], ["pothole"])

    def test_severity_matches_the_shared_rules(self):
        r = pipeline([pothole(0.9, w=0.4, h=0.3)]).classify(IMAGE)   # area 0.12
        self.assertEqual((r["severity"], r["danger_level"]), ("severe", "high"))
        r = pipeline([pothole(0.9), pothole(0.8)]).classify(IMAGE)   # two potholes
        self.assertEqual((r["severity"], r["danger_level"]), ("severe", "high"))

    def test_bbox_is_normalised_and_four_numbers(self):
        r = pipeline([pothole(0.9)]).classify(IMAGE)
        bbox = r["detections"][0]["bbox"]
        self.assertEqual(len(bbox), 4)
        self.assertTrue(all(0.0 <= v <= 1.0 for v in bbox))

    def test_result_is_json_serialisable(self):
        # Guards against numpy scalars leaking out of the detector: json.dumps and
        # FastAPI both reject them, so this would only surface as a 500 in production.
        from ml.service.detector import Detector

        real = Detector(DETECTOR)
        boxes = real.predict(Image.new("RGB", (900, 600), (90, 90, 90)))
        p = Pipeline(ROOT, load_gate=False)
        p.gate = StubGate(GateResult(is_road=True, road_confidence=0.99, uncertain=False))
        p.detector.predict = lambda _image: boxes + [pothole(0.9)]
        json.dumps(p.classify(IMAGE))
        json.dumps(p.classify(IMAGE, "fix_confirmation"))


@unittest.skipUnless(DETECTOR.exists(), "needs the configured detector")
class FixConfirmationContext(unittest.TestCase):
    def test_clear_road_without_damage_is_repaired(self):
        r = pipeline([]).classify(IMAGE, "fix_confirmation")
        self.assertEqual(r["repair_verdict"], "repaired")
        self.assertFalse(r["needs_human_review"])

    def test_confident_damage_is_still_damaged(self):
        r = pipeline([pothole(0.8)]).classify(IMAGE, "fix_confirmation")
        self.assertEqual(r["repair_verdict"], "still_damaged")
        self.assertTrue(r["detections"])
        self.assertFalse(r["needs_human_review"])

    def test_weak_damage_is_unclear_and_reviewed(self):
        r = pipeline([pothole(0.4)]).classify(IMAGE, "fix_confirmation")
        self.assertEqual(r["repair_verdict"], "unclear")
        self.assertTrue(r["needs_human_review"])

    def test_uncertain_gate_without_damage_is_unclear(self):
        gate = GateResult(is_road=True, road_confidence=0.45, uncertain=True)
        r = pipeline([], gate).classify(IMAGE, "fix_confirmation")
        self.assertEqual(r["repair_verdict"], "unclear")
        self.assertTrue(r["needs_human_review"])

    def test_not_a_road_has_no_verdict(self):
        gate = GateResult(is_road=False, road_confidence=0.01, uncertain=False)
        r = pipeline([], gate).classify(IMAGE, "fix_confirmation")
        self.assertFalse(r["is_road"])
        self.assertNotIn("repair_verdict", r)


if __name__ == "__main__":
    unittest.main()
