# AwasLubang: project summary for the next agent

Read this first. It replaces reading the whole history. Status as of **2026-12-08**, `main` at `ad9c875`.
Details live in the files linked from each section; open those only when the task needs them.

## 1. What the product is

A civic web app where Indonesian citizens report damaged roads (photo + map pin), track how many days each report stays unrepaired, check a route for potholes, and see a regional leaderboard. The UI is in Indonesian.

Product rules that every part of the system must respect:

- **Citizens are anonymous.** No citizen login. A random device id (`lib/device.ts`, header `X-Device-Id`) is the only identity; the server must store only `HMAC(DEVICE_SALT, device_id)`.
- **Only an explicit "not a road" rejects a photo.** Uncertainty means `is_road=true` + `needs_human_review=true`. A false rejection silences a citizen and is the costliest error.
- **An agency claim never marks a report "Diperbaiki".** It takes 2 independent citizen "repaired" confirmations within 30 m.
- **One source of truth per rule**, in `lib/domain/*` (severity, repair status, stats, route score) and `lib/utils/days.ts` (day counts). `/metodologi` reads its numbers from that code.

## 2. Repository map

| Path | What |
|---|---|
| `app/` | 8 Next.js pages: `/`, `/peta`, `/cek-rute`, `/lapor`, `/laporan/[id]`, `/daerah`, `/daerah/[prov]/[kota]`, `/metodologi`, plus OG images |
| `components/` | UI. Must not import `lib/mock` (enforced by `npm run check:boundaries`, which scans only `app/` and `components/`) |
| `lib/types.ts` | **The API contract.** Add fields, never rename |
| `lib/api/*` | The only data layer the UI calls. Each function has a mock branch and a real-backend branch (`TODO` comments name the endpoint) |
| `lib/mock/*` | Mock store, seed data (269 reports), file-name mock classifier |
| `lib/domain/*` | Business rules (see section 1) |
| `ml/` | Python: training notebooks, inference service, configs. See section 4 |
| `docs/backend-plan.md` | **Agreed backend plan** (Indonesian, from a collaborator, PR #1) |
| `RDD2022/` | Dataset, ~10 GB, git-ignored |
| `HANDOFF-*.md` | Detailed per-area handoffs, git-ignored (local only) |

## 3. State of each area

| Area | State |
|---|---|
| Frontend | **Done.** Next.js **16.5.1** (security upgrade, `ad9c875`), TypeScript, Tailwind 4, MapLibre. Runs entirely on mock data (`NEXT_PUBLIC_USE_MOCK=true`) |
| Backend | **Not started.** Plan agreed in `docs/backend-plan.md`; handoff in `HANDOFF-BACKEND.md` |
| ML classifier | **Working end to end.** Trained, evaluated, served by `ml/service/`, wired into the UI behind `NEXT_PUBLIC_CLASSIFY_URL` |
| Privacy blur | **Not started.** Handoff in `HANDOFF-ANONYMIZE.md` |
| ML data improvement | **Researched, not started.** Plan in `HANDOFF-ML-DATA.md` |

## 4. The ML system in one page

**Pipeline** (`ml/service/pipeline.py`): EXIF orientation applied and metadata dropped → **road gate** → **damage detector** → **severity rules** → review flags → `ClassificationResult`.

| Part | What | Numbers |
|---|---|---|
| Road gate | Zero-shot CLIP ViT-B-32 (LAION-2B), 13 road + 12 non-road prompts, config `ml/weights/road_gate.json` | Rejects when `p_not_road ≥ 0.97`; review band 0.50–0.97. On 5,381 RDD road photos: **0 false rejects**. On 213 user non-road photos: 93.9% rejected |
| Detector | YOLO26s, 640 px, trained 80 epochs on RDD2022 (China_Drone excluded), ONNX `ml/weights/detector.onnx` (36 MB) | Test mAP@0.5 **0.627**; pothole 0.545. Finds a pothole in **54%** of pothole photos; false pothole in 0.4% of other photos |
| Severity | `ml/service/severity.py`, port of `lib/domain/classification.ts` | Shared fixture `lib/domain/classification.fixtures.json`, tested by `npm test` and pytest |
| Review rule | `ml/configs/service.yaml` | Detections < 0.35 ignored; 0.35–0.50 kept but flag review; no detections at all flags review |
| Repair verdict | `fix_confirmation` only | `repaired` only if the detector saw nothing even at 0.25 and the gate is sure; confident damage → `still_damaged`; else `unclear` + review. **Unvalidated** (no before/after photos) |

Class ids in RDD2022: 0 longitudinal, 1 transverse, 2 alligator, 3 "other corruption" (trained, never returned), 4 pothole.

**Cost:** about 0.1–0.65 s per photo on a laptop CPU; **1.35 GB RAM** once both models are loaded (measured); about 610 MB of model files (CLIP 577 MB, detector 36 MB). The models run on the server only, never in the browser.

**Known weak spots** (report them honestly in any write-up): no Indonesian, night, wet or close-up phone photos in the training data; pothole recall is low, so many results go to human review; China_MotorBike scores (0.95 mAP) are inflated by near-duplicate video frames.

**Notebooks** (`ml/notebooks/`): `01_data_prep` (file lists), `02_train_detector`, `03_evaluate` (test mAP, per country, calibration, ONNX export), `04_road_gate`. The user runs the heavy cells.

## 5. How to run things

```bash
# web app (mock data)
npm run dev

# ML service (repo root; loads models in ~20 s)
ml/.venv/Scripts/python.exe -m uvicorn ml.service.app:app --port 8000
# then add NEXT_PUBLIC_CLASSIFY_URL=http://localhost:8000 to .env.local and restart npm run dev

# checks that must stay green
npx tsc --noEmit
npm test                      # 49 tests
npm run check:boundaries
CI=1 npm run build            # CI=1, or next build can hang on an upgrade prompt
ml/.venv/Scripts/python.exe -m unittest discover -s ml/service/tests -t .   # 17 tests
```

## 6. Environment

Windows, Git Bash, Node 24, npm 11. Global Python 3.12.5; ML dependencies live in `ml/.venv` (CUDA torch 2.10, Ultralytics 8.4.228, ONNX Runtime 1.32, open_clip). GPU: RTX 3050 Laptop, 6 GB. RAM 12 GB (training crashed with 4 data-loader workers; use 2). Docker CLI 27.2 installed, but Docker Desktop was not running when last checked.

A leftover worktree from the Next.js upgrade exists at `C:\PROJECT\AwasLubang-next-16.5.1` (branch `upgrade/next-16.5.1`, already merged into `main`). Remove it with `git worktree remove ../AwasLubang-next-16.5.1`.

## 7. Working rules the user set

- **The user runs heavy or slow jobs and all downloads/installs** (training, full-dataset runs, `pip`/`npm install`, Docker pulls, migrations). The agent writes the script, tests it on a tiny subset, then gives the exact command, expected duration, output folder and how to resume. Tool timeouts interrupted earlier work, so keep agent commands short.
- Training and evaluation are **Jupyter notebooks**, so the user can watch progress; say which cell to run.
- Work in commit-sized steps; after each, say what to run and check.
- No UI component changes unless the user approves (see the scoped rule in `HANDOFF-BACKEND.md`).
- Never commit `RDD2022/`, `ml/data/`, `ml/runs/`, `ml/weights/`, `*.pt`, `*.onnx`, `.env*.local`, or `HANDOFF-*.md`.
- Licences: Ultralytics is AGPL-3.0 and RDD2022 is CC BY-SA 4.0, so the ML service source stays public.

## 8. Open items, in suggested order

1. **Privacy blur stage** (`HANDOFF-ANONYMIZE.md`). Must exist before any photo is stored for real, so it blocks backend phase 2.
2. **Backend phases 0–2** (`HANDOFF-BACKEND.md`, `docs/backend-plan.md`). Includes moving `/classify` behind the backend: today the browser calls the ML service directly and it has no rate limit.
3. **Model v2 with more data** (`HANDOFF-ML-DATA.md`): Indonesian data first, close-up potholes second.
4. **Shrink the road gate** (CLIP → ONNX without torch, or a small trained classifier) before choosing a VPS size.
5. `/metodologi` still says the photo analysis is a file-name mock; hide that sentence when the real classifier is on (needs user approval: UI change).
