"""AwasLubang classifier service.

    POST /classify   multipart: photo (file), context ("report" | "fix_confirmation")
                     -> ClassificationResult (lib/types.ts)
    GET  /health     -> {"status": "ok", ...} once models are loaded

Errors are {"code", "message"} with Indonesian messages, which lib/api/client.ts
turns into ApiError and the UI shows verbatim.

Run from the repo root:
    ml/.venv/Scripts/python.exe -m uvicorn ml.service.app:app --port 8000

Env:
    CLASSIFY_ALLOWED_ORIGINS  comma-separated CORS origins (default http://localhost:3000)
    CLASSIFY_TIMEOUT_S        per-request model timeout in seconds (default 20)
"""

from __future__ import annotations

import asyncio
import io
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError

from .pipeline import Pipeline

ROOT = Path(__file__).resolve().parents[2]
MAX_BYTES = 10 * 1024 * 1024          # same limit as lib/api/classify.ts
MAX_PIXELS = 40_000_000               # refuse decompression bombs
TIMEOUT_S = float(os.environ.get("CLASSIFY_TIMEOUT_S", "20"))
CONTEXTS = {"report", "fix_confirmation"}

Image.MAX_IMAGE_PIXELS = MAX_PIXELS
try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    HEIF = True
except ImportError:  # service still works for JPEG/PNG/WEBP
    HEIF = False


def sniff(data: bytes) -> str | None:
    """Image type from magic bytes. The browser-sent content type is not trusted."""
    if data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[4:8] == b"ftyp" and data[8:12] in {b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1", b"heim", b"heis"}:
        return "heif"
    return None


def error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"code": code, "message": message})


state: dict = {}


@asynccontextmanager
async def lifespan(_: FastAPI):
    t0 = time.perf_counter()
    state["pipeline"] = Pipeline(ROOT)
    state["load_s"] = round(time.perf_counter() - t0, 1)
    # One worker thread: the models are not shared across concurrent calls,
    # and a small VPS has few cores anyway. Requests queue instead of thrashing.
    state["lock"] = asyncio.Lock()
    yield
    state.clear()


app = FastAPI(title="AwasLubang classifier", version="1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.environ.get("CLASSIFY_ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["X-Device-Id"],
)


@app.exception_handler(RequestValidationError)
async def on_validation_error(_: Request, __: RequestValidationError):
    return error(400, "invalid_request", "Permintaan tidak lengkap: kirim field 'photo' (file) dan 'context'.")


@app.get("/health")
async def health():
    if "pipeline" not in state:
        return error(503, "loading", "Model sedang dimuat.")
    cfg = state["pipeline"].cfg
    return {"status": "ok", "heif": HEIF, "load_seconds": state["load_s"],
            "detector": Path(cfg["detector_onnx"]).name, "trust_confidence": cfg["trust_confidence"]}


@app.post("/classify")
async def classify(photo: UploadFile = File(...), context: str = Form("report")):
    if context not in CONTEXTS:
        return error(400, "invalid_context", "Konteks tidak dikenal.")

    data = await photo.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        return error(413, "file_too_large", "Ukuran foto maksimal 10 MB.")
    kind = sniff(data)
    if kind is None or (kind == "heif" and not HEIF):
        return error(415, "unsupported_type", "Format foto tidak didukung. Gunakan JPG, PNG, WEBP, atau HEIC.")

    try:
        image = Image.open(io.BytesIO(data))
        image.load()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, ValueError):
        return error(422, "invalid_image", "Foto tidak bisa dibaca. Coba foto lain.")
    if min(image.size) < 32:
        return error(422, "invalid_image", "Foto terlalu kecil. Coba foto lain.")

    pipeline: Pipeline = state["pipeline"]
    try:
        async with state["lock"]:
            return await asyncio.wait_for(asyncio.to_thread(pipeline.classify, image, context), TIMEOUT_S)
    except asyncio.TimeoutError:
        return error(504, "timeout", "Analisis foto terlalu lama. Coba lagi.")
