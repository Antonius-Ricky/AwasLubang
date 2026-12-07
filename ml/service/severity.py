"""Python port of deriveSeverityAndDanger (lib/domain/classification.ts).

Keep the two in sync: both are tested against lib/domain/classification.fixtures.json.

The service calls this WITHOUT modifiers (base danger). The accident / lighting bump
is applied later by the app when the report is submitted.
"""

from __future__ import annotations

from typing import Iterable, Literal, Mapping, TypedDict

MIN_CONFIDENCE = 0.35

Severity = Literal["minor", "moderate", "severe"]
DangerLevel = Literal["low", "medium", "high"]


class Detection(TypedDict):
    type: str
    confidence: float
    bbox: list[float]  # [x, y, w, h], normalised 0..1


def _area(d: Mapping) -> float:
    return d["bbox"][2] * d["bbox"][3]


def derive_severity_and_danger(
    detections: Iterable[Mapping],
    causes_accidents: bool = False,
    is_unlit: bool = False,
) -> dict[str, str]:
    valid = [d for d in detections if d["confidence"] >= MIN_CONFIDENCE]
    potholes = [d for d in valid if d["type"] == "pothole"]
    alligator = [d for d in valid if d["type"] == "alligator_crack"]

    severity: Severity = "minor"
    if len(potholes) >= 2 or any(_area(p) >= 0.12 for p in potholes):
        severity = "severe"
    elif len(potholes) == 1 or any(_area(a) >= 0.2 for a in alligator):
        severity = "moderate"

    danger: DangerLevel = {"minor": "low", "moderate": "medium", "severe": "high"}[severity]
    if causes_accidents or (is_unlit and potholes):
        danger = "medium" if danger == "low" else "high"

    return {"severity": severity, "danger_level": danger}
