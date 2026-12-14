"""Parity: ml/service/detector.py (pure ONNX Runtime) vs. Ultralytics on the same ONNX file.

Needs the configured detector and the RDD2022 test images. Skipped if either is missing.
Run from the repo root:  python -m unittest ml.service.tests.test_detector_parity -v
"""

import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
from ml.service.pipeline import load_config

# The detector the service is configured to use (ml/configs/service.yaml).
CFG = load_config(ROOT)
ONNX = CFG["detector_onnx"]
TEST_LIST = ROOT / "ml/data/rdd/test.txt"


@unittest.skipUnless(ONNX.exists() and TEST_LIST.exists(), "needs the configured detector and ml/data/rdd/test.txt")
class DetectorParity(unittest.TestCase):
    def test_matches_ultralytics(self):
        from PIL import Image
        from ultralytics import YOLO

        from ml.service.detector import Detector

        # Same settings as the service (ml/configs/service.yaml).
        ours = Detector(ONNX, conf=CFG["nms_conf"], iou=CFG["nms_iou"], max_det=CFG["max_det"])
        ref = YOLO(ONNX.as_posix(), task="detect")
        paths = [l.strip() for l in TEST_LIST.read_text().splitlines() if l.strip()]
        # A spread of countries and image sizes (Norway is 3650x2044, the rest square).
        picks = paths[::max(1, len(paths) // 40)][:40]

        compared = 0
        for path in picks:
            with Image.open(path) as im:
                mine = [b for b in ours.predict(im.convert("RGB")) if b.confidence >= 0.35]
            r = ref.predict(path, conf=0.35, iou=CFG["nms_iou"], device="cpu", verbose=False)[0].boxes
            theirs = sorted(zip(r.cls.tolist(), r.conf.tolist(), r.xyxyn.tolist()), key=lambda t: -t[1])
            with self.subTest(Path(path).name):
                self.assertEqual(len(mine), len(theirs))
                for a, (c, p, (x1, y1, x2, y2)) in zip(sorted(mine, key=lambda b: -b.confidence), theirs):
                    self.assertEqual(a.cls, int(c))
                    self.assertAlmostEqual(a.confidence, p, delta=0.01)
                    for got, want in zip(a.bbox, [x1, y1, x2 - x1, y2 - y1]):
                        self.assertAlmostEqual(got, want, delta=0.01)
                compared += len(mine)
        self.assertGreater(compared, 10)


if __name__ == "__main__":
    unittest.main()
