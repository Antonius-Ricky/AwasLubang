# ml/: AwasLubang road-damage model

Trains and serves the classifier behind `classifyPhoto()` (`lib/api/classify.ts`).
The output contract is `ClassificationResult` in `lib/types.ts`.

## Layout

```
ml/
  notebooks/   training and evaluation, one notebook per stage (committed)
  data/        generated file lists and data.yaml (git-ignored)
  runs/        training and evaluation outputs (git-ignored)
  weights/     exported models, .pt / .onnx (git-ignored)
  .venv/       Python virtual env (git-ignored)
```

The dataset stays in `RDD2022/RDD_SPLIT/` at the repo root and is never copied or committed.

## Setup (Windows, Git Bash, Python 3.12)

Run from the repo root:

```bash
python -m venv ml/.venv
source ml/.venv/Scripts/activate
python -m pip install --upgrade pip
pip install torch==2.10.0 torchvision --index-url https://download.pytorch.org/whl/cu128
pip install -r ml/requirements-train.txt
python -m ipykernel install --user --name awaslubang-ml --display-name "AwasLubang ML (.venv)"
```

Check the GPU is visible:

```bash
python -c "import torch; print(torch.__version__, torch.cuda.is_available(), torch.cuda.get_device_name(0))"
```

Expected: `2.10.0+cu128 True NVIDIA GeForce RTX 3050 ...`.

Open the notebooks in VS Code/Kiro and pick the kernel "AwasLubang ML (.venv)", or run `jupyter lab ml/notebooks`.

## Dataset

RDD2022, YOLO copy from Kaggle: <https://www.kaggle.com/datasets/aliabdelmenam/rdd-2022>, licence **CC BY-SA 4.0**.
Original dataset: Arya et al., "RDD2022: A multi-national image dataset for automatic Road Damage Detection", arXiv:2209.08538.

Class ids in this copy:

| id | RDD2022 name | Contract `DamageType` |
|---|---|---|
| 0 | D00 longitudinal crack | `longitudinal_crack` |
| 1 | D10 transverse crack | `transverse_crack` |
| 2 | D20 alligator crack | `alligator_crack` |
| 3 | other corruption (patches, faded markings, manholes) | trained, never returned |
| 4 | D40 pothole | `pothole` |

`China_Drone_*` images (top-down aerial) are excluded from training and evaluation.

## Extra datasets for detector v2

Under `ml/data/raw/<folder>/` (git-ignored). Inspected 2026-12-08.
`ml/notebooks/05_data_v2.ipynb` combines them with RDD2022 into `ml/data/v2/`; `rajdalsaniya` is not used.

| Folder | Source | Contents | Labels | Licence as published |
|---|---|---|---|---|
| `rddc2024-id` | github.com/endurancechallengeindonesia/RDDC2024-ID | 9,048 images, Indonesia, mostly motorcycle view; 1,947 have no label file | YOLO boxes: 0 longitudinal, 1 lateral, 2 alligator, **3 pothole, 4 other** (3 and 4 swapped vs RDD2022) | MIT file in the repository; it does not mention the images. None inside the download |
| `pothrgbd` | Kaggle mahyeks | 1,000 close-up potholes (depth files unused) | YOLO polygons | MIT |
| `idanbaru` | Kaggle idanbaru | 717 images, includes close-up and water-filled potholes | Pascal VOC, minor / medium / major pothole; first 665 graded by script per its notes | Open Database (contents: Database Contents) |
| `rajdalsaniya` | Kaggle rajdalsaniya | 2,083 files from about 670 source images, already augmented (flips, rotation, noise) | YOLO boxes, pothole only | CC0 on Kaggle, but its `data.yaml` says `license: Private` |

## Licences

- Dataset: CC BY-SA 4.0. Credit RDD2022 and the Kaggle copy wherever the model is published.
  Share-alike may apply to trained weights; publish them under CC BY-SA 4.0 to stay safe.
- Ultralytics: AGPL-3.0. AwasLubang is open source, so the service source must stay public.

## Inference service

`ml/service/` is a FastAPI app: `POST /classify` (multipart `photo`, `context`) returns a `ClassificationResult`, and `GET /health` reports readiness.
Pipeline: EXIF-stripped image -> road gate (CLIP, `ml/weights/road_gate.json`) -> detector (`ml/weights/detector.onnx`, ONNX Runtime) -> severity rules (`ml/service/severity.py`) -> review flags. Thresholds live in `ml/configs/service.yaml`.

Run from the repo root (loads both models, about 20 s):

```bash
ml/.venv/Scripts/python.exe -m uvicorn ml.service.app:app --port 8000
```

Point the web app at it (the rest of the app stays on mock data) by adding to `.env.local`:

```
NEXT_PUBLIC_CLASSIFY_URL=http://localhost:8000
```

Restart `npm run dev` after changing it; Next.js reads `NEXT_PUBLIC_*` at start. Remove the line to go back to the file-name mock.

Tests (from the repo root):

```bash
ml/.venv/Scripts/python.exe -m unittest discover -s ml/service/tests -t .
```

Environment: `CLASSIFY_ALLOWED_ORIGINS` (comma-separated CORS origins, default `http://localhost:3000`), `CLASSIFY_TIMEOUT_S` (default 20).
For deployment, install `ml/requirements-service.txt` (CPU torch) instead of the training requirements.
