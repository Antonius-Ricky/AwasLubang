# Detector v2: results and the decision to switch from v1

**Decision (2026-12-09):** the classifier service now uses detector **v2** (`ml/weights/detector_v2.onnx`).
v1 stays on disk; rolling back is one line in `ml/configs/service.yaml` (see the end of this file).

**Why:** v2 finds potholes in close-up photos far more often (43% → 93%), which fixes the main complaint
about v1: photos of severe potholes came out as "minor / low" because v1 did not see the pothole at all.
It is also more than twice as accurate on Indonesian roads, and holds its accuracy on the original RDD2022 test set.

## What changed

| | v1 | v2 |
|---|---|---|
| Training data | RDD2022 only (Japan, India, Norway, Czech, US, China), 25,194 images | RDD2022 + **Indonesian RDDC2024-ID** + close-up potholes (PothRGBD, idanbaru), 32,145 images |
| Pothole boxes in training | 4,565 | 10,509 |
| Start | COCO-pretrained YOLO26s, 80 epochs | fine-tuned from v1, 40 epochs (about 7 h on an RTX 3050) |
| Architecture | YOLO26s, 640 px, 5 classes | same |

Data preparation: `ml/notebooks/05_data_v2.ipynb`. Sources and licences: `ml/README.md`, "Extra datasets for detector v2".
The Indonesian set was split by visual similarity, and training images nearly identical to a test image were removed,
so the test images are not near-copies of training frames.

## Results

All numbers come from `ml/notebooks/06_compare.ipynb`, which runs both models on the same three test sets
(never used for training). "Found" means the app reports at least one pothole at confidence ≥ 0.35, the threshold the app uses.

### Accuracy (mAP@0.5)

| Test set | Class | v1 | v2 |
|---|---|---|---|
| **Indonesian roads** (1,374 photos) | all classes | 0.094 | **0.216** |
| | pothole | 0.088 | **0.201** |
| | alligator crack | 0.169 | **0.275** |
| | longitudinal crack | 0.086 | **0.269** |
| | transverse crack | 0.127 | **0.252** |
| **Close-up potholes** (idanbaru, 215 photos) | pothole | 0.392 | **0.732** |
| **RDD2022** (5,381 photos, abroad) | all classes | 0.627 | 0.622 |
| | pothole | 0.545 | 0.536 |
| | alligator crack | 0.692 | 0.684 |

On RDD2022, no class dropped by more than 0.01 (the limit set before training was 0.03).

### Pothole photos found

| Test set | v1 found | v2 found | v1 false alarms | v2 false alarms |
|---|---|---|---|---|
| Close-up potholes | 43% | **93%** | n/a | n/a |
| RDD2022 | 54.5% | **61.2%** | 0.4% | 0.8% |
| Indonesian roads | 17.2% | 16.8% | 3.2% | **2.0%** |

### Severity

Severity is not predicted by the model: it comes from the public rule in `lib/domain/classification.ts`
(a pothole covering ≥ 12% of the photo, or 2+ potholes, is severe). Better boxes therefore mean better severity.
Comparison with the idanbaru grades (worst pothole per photo), 215 close-up photos:

| idanbaru grade | Model | No pothole found | Minor | Moderate | Severe |
|---|---|---|---|---|---|
| **major** (137) | v1 | 88 | 0 | 24 | 25 |
| | v2 | **8** | 0 | 29 | **100** |
| medium (74) | v1 | 34 | 0 | 28 | 12 |
| | v2 | 7 | 0 | 31 | 36 |
| minor (4) | v1 | 1 | 0 | 1 | 2 |
| | v2 | 0 | 0 | 2 | 2 |

Major potholes reported as severe: **18% → 73%**. Major potholes missed entirely: **64% → 6%**.

## Size and speed

| | v1 | v2 |
|---|---|---|
| ONNX file (used by the service) | 38.2 MB (`detector.onnx`) | 38.2 MB (`detector_v2.onnx`) |
| PyTorch weights (`best.pt`) | 20.3 MB | 20.3 MB |
| Parameters | 9.47 M | 9.47 M |
| CPU time per photo (model only, laptop) | about 60 ms | about 60 ms |

Same architecture, so size and speed are unchanged. The service's memory use (about 1.35 GB) is dominated by the
CLIP road gate, not the detector.

## Known limits (report these honestly)

- **Indonesian pothole photos found: no improvement (17%).** In 184 of the 464 Indonesian test photos with a pothole,
  the largest pothole covers under 1% of the frame (video from a motorcycle); neither model finds those. The
  Indonesian annotators also labelled crumbling asphalt, patches and broken road edges as "pothole", sometimes with a
  box over the whole frame, which is not what the app means by a pothole. Motion blur in the video frames may also
  contribute (not measured). Citizen photos are usually closer, which the close-up results reflect better.
- **Close-up results are optimistic.** The idanbaru test photos come from the same source as some training photos
  (different scenes), and its grades were mostly assigned by a script.
- **Some over-grading on close-ups.** Half of the "medium" close-ups are now rated severe: in a close-up, one pothole
  easily covers 12% of the photo. Tuning the size thresholds would change the public rule on `/metodologi` and needs
  a separate decision.
- **More human review.** The review threshold rose from 0.50 to 0.60 (from v2's calibration, notebook 03), so more
  results are flagged for a moderator.
- **The road / not-road gate is unchanged** (CLIP). Uncertain photos are accepted and flagged, never rejected.
- No night or wet-road test set yet.

## Service settings (`ml/configs/service.yaml`)

| Setting | v1 | v2 |
|---|---|---|
| `detector_onnx` | `ml/weights/detector.onnx` | `ml/weights/detector_v2.onnx` |
| `trust_confidence` (review below) | 0.50 | 0.60 |
| `nms_iou` | 0.7 | 0.5 |

`nms_iou` 0.5 is Ultralytics 8.4's default for `predict()`, which produced all the numbers above (0.7 is its
default for `val()` only). The service tests (`ml/service/tests`) now read these settings from the config and
check that the service gives the same boxes as Ultralytics.

**Model files are not in git** (`ml/weights/` is ignored). To run the service, get `detector_v2.onnx`
(38,162,284 bytes, SHA-256 starts `8f0577d5a38082a1`) from the ML owner and put it in `ml/weights/`.

**Roll back to v1:** set `detector_onnx: ml/weights/detector.onnx` and `trust_confidence: 0.50`, then restart the service.

## Reproduce

1. `05_data_v2.ipynb`: build `ml/data/v2/` from the raw datasets.
2. `02_train_detector.ipynb` with `CONFIG = detector_v2.yaml`: train.
3. `03_evaluate.ipynb`: test-set metrics, calibration, ONNX export to `detector_v2.onnx`.
4. `06_compare.ipynb`: the v1 vs v2 tables above.
