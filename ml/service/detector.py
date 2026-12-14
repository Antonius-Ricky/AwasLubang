"""YOLO26s damage detector on ONNX Runtime (CPU).

Reproduces Ultralytics' predict pipeline for the exported model:
letterbox -> inference -> per-class NMS -> boxes back in original-image coordinates.

Verified against Ultralytics' own predictions in ml/service/tests/test_detector_parity.py.
"""

from __future__ import annotations

import ast
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

PAD_VALUE = 114  # Ultralytics LetterBox fill colour


@dataclass
class Box:
    """One detection. bbox is [x, y, w, h], normalised 0..1, top-left origin."""

    cls: int
    name: str
    confidence: float
    bbox: list[float]


def letterbox(image: Image.Image, size: int) -> tuple[np.ndarray, float, tuple[int, int]]:
    """Resize keeping aspect ratio, pad to a centred square. Returns (CHW float array, ratio, (pad_x, pad_y)).

    Mirrors ultralytics.data.augment.LetterBox: cv2.INTER_LINEAR (no antialiasing on
    downscale, unlike PIL) and integer padding rounded with the same -0.1 offset.
    """
    w, h = image.size
    ratio = min(size / w, size / h)
    new_w, new_h = round(w * ratio), round(h * ratio)
    pad_x, pad_y = round((size - new_w) / 2 - 0.1), round((size - new_h) / 2 - 0.1)

    arr = np.asarray(image)
    if (new_w, new_h) != (w, h):
        arr = cv2.resize(arr, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
    canvas = np.full((size, size, 3), PAD_VALUE, dtype=np.uint8)
    canvas[pad_y : pad_y + new_h, pad_x : pad_x + new_w] = arr

    x = canvas.astype(np.float32).transpose(2, 0, 1) / 255.0
    return x, ratio, (pad_x, pad_y)


def nms(boxes_xyxy: np.ndarray, scores: np.ndarray, iou_threshold: float) -> list[int]:
    """Greedy non-maximum suppression. boxes_xyxy: (N, 4), scores: (N,)."""
    areas = (boxes_xyxy[:, 2] - boxes_xyxy[:, 0]) * (boxes_xyxy[:, 3] - boxes_xyxy[:, 1])
    order = scores.argsort()[::-1]
    keep: list[int] = []
    while order.size:
        i = order[0]
        keep.append(int(i))
        if order.size == 1:
            break
        rest = order[1:]
        x1 = np.maximum(boxes_xyxy[i, 0], boxes_xyxy[rest, 0])
        y1 = np.maximum(boxes_xyxy[i, 1], boxes_xyxy[rest, 1])
        x2 = np.minimum(boxes_xyxy[i, 2], boxes_xyxy[rest, 2])
        y2 = np.minimum(boxes_xyxy[i, 3], boxes_xyxy[rest, 3])
        inter = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
        iou = inter / (areas[i] + areas[rest] - inter)
        order = rest[iou <= iou_threshold]
    return keep


class Detector:
    def __init__(self, onnx_path: str | Path, conf: float = 0.25, iou: float = 0.5, max_det: int = 300):
        self.conf, self.iou, self.max_det = conf, iou, max_det
        options = ort.SessionOptions()
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self.session = ort.InferenceSession(str(onnx_path), options, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        self.imgsz = int(self.session.get_inputs()[0].shape[2])

        meta = self.session.get_modelmeta().custom_metadata_map
        self.names: dict[int, str] = ast.literal_eval(meta["names"])

    def predict(self, image: Image.Image) -> list[Box]:
        x, ratio, (pad_x, pad_y) = letterbox(image, self.imgsz)
        out = self.session.run(None, {self.input_name: x[None]})[0][0]  # (4 + nc, anchors)

        xywh = out[:4].T                      # centre x, centre y, w, h in letterboxed pixels
        scores_all = out[4:].T                # (anchors, nc)
        cls = scores_all.argmax(1)
        scores = scores_all.max(1)
        keep = scores >= self.conf
        if not keep.any():
            return []
        xywh, scores, cls = xywh[keep], scores[keep], cls[keep]

        xyxy = np.stack([xywh[:, 0] - xywh[:, 2] / 2, xywh[:, 1] - xywh[:, 3] / 2,
                         xywh[:, 0] + xywh[:, 2] / 2, xywh[:, 1] + xywh[:, 3] / 2], axis=1)

        selected: list[int] = []
        for c in np.unique(cls):
            idx = np.flatnonzero(cls == c)
            selected += [idx[i] for i in nms(xyxy[idx], scores[idx], self.iou)]
        selected.sort(key=lambda i: -scores[i])
        selected = selected[: self.max_det]

        w, h = image.size
        boxes: list[Box] = []
        for i in selected:
            x1, y1, x2, y2 = xyxy[i]
            # undo letterbox padding and scaling, then normalise by the original size
            x1, x2 = (x1 - pad_x) / ratio / w, (x2 - pad_x) / ratio / w
            y1, y2 = (y1 - pad_y) / ratio / h, (y2 - pad_y) / ratio / h
            x1, y1 = max(0.0, min(1.0, x1)), max(0.0, min(1.0, y1))
            x2, y2 = max(0.0, min(1.0, x2)), max(0.0, min(1.0, y2))
            # float() before round(): round() on a numpy scalar stays numpy, which is not
            # JSON-serialisable and would fail at the API boundary.
            boxes.append(Box(cls=int(cls[i]), name=self.names[int(cls[i])], confidence=float(scores[i]),
                             bbox=[round(float(x1), 5), round(float(y1), 5),
                                   round(float(x2 - x1), 5), round(float(y2 - y1), 5)]))
        return boxes
