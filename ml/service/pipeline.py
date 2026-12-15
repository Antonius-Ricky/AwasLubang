"""Builds a ClassificationResult (lib/types.ts) from a photo.

Order: road gate -> detector -> severity rules -> review decision.
Severity/danger come from severity.py, the Python port of lib/domain/classification.ts.

Never hard-reject on uncertainty: only an explicit "not a road" rejects (HANDOFF-ML.md §4).
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal

import yaml
from PIL import Image, ImageOps

from .detector import Box, Detector
from .gate import RoadGate
from .severity import MIN_CONFIDENCE, derive_severity_and_danger

# Exact text the UI shows (lib/mock/classifier.ts NOT_ROAD_MESSAGE). Do not translate.
NOT_ROAD_MESSAGE = "Foto ini tidak terdeteksi sebagai jalan"

Context = Literal["report", "fix_confirmation"]


def load_config(root: Path) -> dict:
    cfg = yaml.safe_load((root / "ml/configs/service.yaml").read_text(encoding="utf-8"))
    cfg["detector_onnx"] = root / cfg["detector_onnx"]
    cfg["gate_config"] = root / cfg["gate_config"]
    return cfg


def prepare_image(image: Image.Image) -> Image.Image:
    """Honour the EXIF orientation flag, then drop all metadata."""
    return ImageOps.exif_transpose(image).convert("RGB")


class Pipeline:
    def __init__(self, root: Path, load_gate: bool = True):
        cfg = load_config(root)
        self.cfg = cfg
        self.detector = Detector(cfg["detector_onnx"], conf=cfg["nms_conf"], iou=cfg["nms_iou"],
                                 max_det=cfg["max_det"])
        self.gate = RoadGate(cfg["gate_config"]) if load_gate else None
        self.hidden = set(cfg["hidden_classes"])
        self.trust = cfg["trust_confidence"]
        self.auto_accept = cfg["auto_accept_confidence"]
        self.repair_clear = cfg["repair_clear_confidence"]

    # -- result builders -------------------------------------------------

    def _rejected(self, road_confidence: float) -> dict:
        return {
            "is_road": False,
            "road_confidence": road_confidence,
            "detections": [],
            "severity": "minor",
            "danger_level": "low",
            "needs_human_review": False,
            "rejection_reason": NOT_ROAD_MESSAGE,
        }

    def _repair_verdict(self, boxes: list[Box], gate_uncertain: bool) -> str:
        """Judge an "after" photo from the RAW detections, not the MIN_CONFIDENCE-filtered ones.

        The detector misses roughly half of all pothole photos, so "nothing above 0.35"
        is weak evidence of a repair. "repaired" therefore requires that the detector saw
        nothing at all, down to the raw NMS floor, and that the gate is sure it is a road.

        Hidden classes are ignored here: a fresh patch (class 3) is evidence of a repair,
        not of damage.
        """
        damage = [b for b in boxes if b.name not in self.hidden]
        if any(b.confidence >= self.trust for b in damage):
            return "still_damaged"
        if any(b.confidence >= self.repair_clear for b in damage):
            return "unclear"  # something looks like damage, but too weak to assert
        return "unclear" if gate_uncertain else "repaired"

    # -- main entry point ------------------------------------------------

    def classify(self, image: Image.Image, context: Context = "report") -> dict:
        image = prepare_image(image)

        if self.gate is not None:
            gate = self.gate.check(image)
            if not gate.is_road:
                return self._rejected(gate.road_confidence)
            road_confidence, gate_uncertain = gate.road_confidence, gate.uncertain
        else:
            road_confidence, gate_uncertain = 1.0, False

        boxes: list[Box] = self.detector.predict(image)
        kept = [
            {"type": b.name, "confidence": round(b.confidence, 4), "bbox": b.bbox}
            for b in boxes
            if b.name not in self.hidden and b.confidence >= MIN_CONFIDENCE
        ]

        # Base severity only: the accident / unlit bump is applied by the app at submit time.
        derived = derive_severity_and_danger(kept)

        # Review when the gate is unsure, when any kept detection is in the weak band
        # (unless one detection is strong enough to vouch for the photo), or when nothing
        # was found at all (the detector misses many pothole photos, so "no detections"
        # must not silently become "minor").
        strong = any(d["confidence"] >= self.auto_accept for d in kept)
        weak = not strong and any(d["confidence"] < self.trust for d in kept)
        result = {
            "is_road": True,
            "road_confidence": road_confidence,
            "detections": kept,
            **derived,
            "needs_human_review": bool(gate_uncertain or weak or not kept),
        }

        if context == "fix_confirmation":
            verdict = self._repair_verdict(boxes, gate_uncertain)
            result["repair_verdict"] = verdict
            # The verdict carries the uncertainty here, so the report-context reasons
            # ("nothing found", "weak detection") do not apply: an empty after-photo is
            # the expected shape of a repair, not a reason to doubt the result.
            result["needs_human_review"] = verdict == "unclear" or gate_uncertain

        return result
