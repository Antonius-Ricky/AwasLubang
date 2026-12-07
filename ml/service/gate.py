"""Road / not-a-road gate: zero-shot CLIP (OpenCLIP ViT-B-32, LAION-2B).

Config comes from ml/weights/road_gate.json, written by ml/notebooks/04_road_gate.ipynb,
so the service cannot drift from the thresholds that were measured.

Thresholds (notebook 04 on the 5,381-image RDD test split, all real roads):
  p_not_road >= reject_at (0.97)  -> not a road           0 of 5,381 road photos rejected
  review_at (0.50) .. reject_at   -> road, needs review
  < review_at                     -> road
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import torch
from PIL import Image


@dataclass
class GateResult:
    is_road: bool
    road_confidence: float  # 1 - p_not_road, rounded
    uncertain: bool         # inside the review band


class RoadGate:
    def __init__(self, config_path: str | Path):
        cfg = json.loads(Path(config_path).read_text(encoding="utf-8"))
        self.reject_at: float = cfg["reject_at"]
        self.review_at: float = cfg["review_at"]
        self.road_prompts: list[str] = cfg["road_prompts"]
        self.not_road_prompts: list[str] = cfg["not_road_prompts"]
        self.n_road = len(self.road_prompts)

        import open_clip  # imported lazily: heavy, and only needed by the service

        self.model, _, self.preprocess = open_clip.create_model_and_transforms(
            cfg["model"], pretrained=cfg["pretrained"]
        )
        self.model = self.model.eval()
        torch.set_grad_enabled(False)

        tokenizer = open_clip.get_tokenizer(cfg["model"])
        text = tokenizer(self.road_prompts + self.not_road_prompts)
        feat = self.model.encode_text(text)
        self.text_features = feat / feat.norm(dim=-1, keepdim=True)
        self.logit_scale = float(self.model.logit_scale.exp().detach())

    def p_not_road(self, image: Image.Image) -> float:
        x = self.preprocess(image).unsqueeze(0)
        feat = self.model.encode_image(x)
        feat = feat / feat.norm(dim=-1, keepdim=True)
        probs = (self.logit_scale * feat @ self.text_features.T).softmax(dim=-1)
        return float(probs[0, self.n_road :].sum())

    def check(self, image: Image.Image) -> GateResult:
        p = self.p_not_road(image)
        return GateResult(
            is_road=p < self.reject_at,
            road_confidence=round(1.0 - p, 4),
            uncertain=self.review_at <= p < self.reject_at,
        )
