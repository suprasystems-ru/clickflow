"""Local OCR + PII NER service for ClickFlow.

The service does not modify any companion application. It reuses LiteParse
with a configurable OCR backend (OCRia-nano, Tesseract or an external HTTP
OCR server) and the open newmean-ai/pii-small ONNX model for text NER, plus a
small regex layer for structured identifiers.
"""

from __future__ import annotations

import io
import json
import os
import re
import threading
from pathlib import Path
from typing import Any, Literal

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parent
OCR_BACKENDS = ("ocria-nano", "tesseract", "server")
OCRIA_LICENSE = (
    "OCRia-nano is distributed under the OCRia-nano-1 Model License "
    "(LlamaIndex, Inc.), based on the AI Pubs Open RAIL-M License v0.1 "
    "with use-based restrictions (Attachment A). It is not an MIT/OSI "
    "licence. By downloading the model you accept its terms; the LICENSE "
    "file is stored alongside the model files."
)
PII_LICENSE = "newmean-ai/pii-small is distributed under the Apache-2.0 license."
LICENSE_NOTICE = f"{OCRIA_LICENSE} {PII_LICENSE}"


class Span(BaseModel):
    text: str
    label: str
    x: float
    y: float
    w: float
    h: float
    score: float = 1.0


class ScanResponse(BaseModel):
    spans: list[Span]


class AppConfig(BaseModel):
    backend: Literal["ocria-nano", "tesseract", "server"] = "ocria-nano"
    language: str = "rus+eng"
    tessdata_path: str = ""
    server_url: str = ""
    cache_dir: str = ""
    pii_model_dir: str = ""


class ConfigPatch(BaseModel):
    backend: Literal["ocria-nano", "tesseract", "server"] | None = None
    language: str | None = None
    tessdata_path: str | None = None
    server_url: str | None = None
    cache_dir: str | None = None
    pii_model_dir: str | None = None


class PullRequest(BaseModel):
    spec: str = "ocria-nano"
    from_dir: str | None = None
    accept_license: bool = False


def _default_cache_dir() -> str:
    explicit = os.environ.get("OCR_PII_CACHE_DIR")
    if explicit:
        return explicit
    legacy = os.environ.get("LITEPARSE_CACHE_DIR")
    if legacy:
        path = Path(legacy)
        return str(path.parent if path.name == "liteparse" else path)
    return str(Path.home() / ".cache" / "clickflow")


def _default_config() -> AppConfig:
    return AppConfig(
        backend=os.environ.get("OCR_PII_BACKEND", "ocria-nano"),
        language=os.environ.get("OCR_PII_LANGUAGE", "rus+eng"),
        tessdata_path=os.environ.get("OCR_PII_TESSDATA_PATH", ""),
        server_url=os.environ.get("OCR_PII_OCR_SERVER_URL", ""),
        cache_dir=_default_cache_dir(),
        pii_model_dir=os.environ.get("PII_MODEL_DIR", str(ROOT / "models" / "pii-small")),
    )


def _config_path() -> Path:
    return Path(os.environ.get("OCR_PII_CONFIG", str(ROOT / "config.json")))


def load_config() -> AppConfig:
    config = _default_config()
    path = _config_path()
    if path.exists():
        try:
            stored = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(stored, dict):
                config = config.model_copy(update={k: v for k, v in stored.items() if k in AppConfig.model_fields})
        except Exception:
            pass
    if config.backend not in OCR_BACKENDS:
        config.backend = "ocria-nano"
    return config


def save_config(config: AppConfig) -> None:
    try:
        _config_path().write_text(config.model_dump_json(indent=2), encoding="utf-8")
    except Exception:
        pass


REGEX_PATTERNS: dict[str, re.Pattern[str]] = {
    "EMAIL": re.compile(r"\b[\w.%+-]+@[a-z\d.-]+\.[a-z]{2,}\b", re.IGNORECASE),
    "PHONE": re.compile(
        r"(?:\+\d{1,3}[\s.-]?\(?\d{2,5}\)?[\s.-]?\d{3,4}[\s.-]?\d{2,4}[\s.-]?\d{0,4}"
        r"|\b8[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2})"
    ),
    "INN": re.compile(r"(?<!\d)\d{10}(?:\d{2})?(?!\d)"),
    "KPP": re.compile(r"(?<!\w)\d{4}[\dA-Z]{2}\d{3}(?!\w)"),
    "IP": re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b"),
    "CARD": re.compile(r"\b\d(?:[ -]?\d){12,18}\b"),
    "SECRET": re.compile(r"\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b"),
}


class _Entity:
    __slots__ = ("start", "end", "label")

    def __init__(self, start: int, end: int, label: str) -> None:
        self.start = start
        self.end = end
        self.label = label


def _merge_entities(entities: list[_Entity]) -> list[_Entity]:
    merged: list[_Entity] = []
    for item in sorted(entities, key=lambda item: (item.start, item.end)):
        if merged and item.start <= merged[-1].end:
            merged[-1].end = max(merged[-1].end, item.end)
        else:
            merged.append(_Entity(item.start, item.end, item.label))
    return merged


def _apply_cache_env(cache_dir: str) -> None:
    if not cache_dir:
        return
    root = Path(cache_dir)
    os.environ["LOCALAPPDATA"] = str(root)
    os.environ["LITEPARSE_CACHE_DIR"] = str(root / "liteparse")
    if os.name != "nt":
        os.environ["XDG_CACHE_HOME"] = str(root)


class PiiOcrEngine:
    def __init__(self, config: AppConfig | None = None) -> None:
        self.config = config or load_config()
        self._lock = threading.Lock()
        self._parser: Any = None
        self._tokenizer: Any = None
        self._session: Any = None
        self._labels: list[str] = []
        self._model_dir = Path(self.config.pii_model_dir)
        _apply_cache_env(self.config.cache_dir)
        self._load_model()

    @property
    def model_dir(self) -> Path:
        return self._model_dir

    @property
    def cache_dir(self) -> str:
        return self.config.cache_dir

    def apply_config(self, config: AppConfig) -> None:
        previous_model_dir = self._model_dir
        self.config = config
        _apply_cache_env(config.cache_dir)
        self._parser = None
        self._model_dir = Path(config.pii_model_dir)
        if self._model_dir != previous_model_dir or self._session is None:
            self._session = None
            self._tokenizer = None
            self._labels = []
            self._load_model()

    def _load_model(self) -> None:
        model_dir = Path(self.config.pii_model_dir)
        if not (model_dir / "onnx" / "model_q4.onnx").exists():
            return
        tokenizer = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
        self._tokenizer = tokenizer.compile() if hasattr(tokenizer, "compile") else tokenizer
        config = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))
        self._labels = [config["id2label"][str(i)] for i in range(len(config["id2label"]))]
        self._session = ort.InferenceSession(
            str(model_dir / "onnx" / "model_q4.onnx"),
            providers=["CPUExecutionProvider"],
        )

    @property
    def model_ready(self) -> bool:
        return self._session is not None

    def installed_models(self) -> list[dict[str, Any]]:
        try:
            from liteparse import models
        except Exception:
            return []
        try:
            return [
                {"name": item.name, "version": item.version or "", "path": item.path, "complete": bool(item.complete)}
                for item in models.list()
            ]
        except Exception:
            return []

    def model_installed(self, name: str = "ocria-nano") -> bool:
        return any(item["name"] == name and item["complete"] for item in self.installed_models())

    @property
    def ocr_ready(self) -> bool:
        try:
            from liteparse import LiteParse  # noqa: F401
        except Exception:
            return False
        if self.config.backend == "ocria-nano":
            return self.model_installed("ocria-nano")
        if self.config.backend == "server":
            return bool(self.config.server_url.strip())
        return True

    def _create_parser(self) -> Any:
        from liteparse import LiteParse

        common: dict[str, Any] = {
            "output_format": "json",
            "emit_word_boxes": True,
            "dpi": 72,
            "quiet": True,
            "num_workers": 1,
        }
        if self.config.backend == "server":
            return LiteParse(
                ocr_server_url=self.config.server_url.strip(),
                ocr_language=self.config.language or None,
                **common,
            )
        if self.config.backend == "tesseract":
            return LiteParse(
                ocr_backend="tesseract",
                ocr_language=self.config.language or None,
                tessdata_path=self.config.tessdata_path or None,
                **common,
            )
        return LiteParse(ocr_backend="ocria-nano", **common)

    def _get_parser(self) -> Any:
        if self._parser is None:
            self._parser = self._create_parser()
        return self._parser

    def pull_model(self, spec: str, from_dir: str | None = None) -> str:
        from liteparse import models

        path = models.pull(spec, from_dir=from_dir or None, quiet=True)
        self._parser = None
        return str(path)

    def _token_spans(self, text: str, encoding: Any) -> list[tuple[int, int]]:
        offsets = getattr(encoding, "offsets", None)
        if offsets is not None:
            return [(int(start), int(end)) for start, end in offsets]
        spans: list[tuple[int, int]] = []
        pos = 0
        ids = list(encoding.ids)
        for token_id in ids:
            raw = self._tokenizer.id_to_token(token_id) or ""
            if raw in ("<s>", "</s>", "<pad>", "<unk>", "<mask>"):
                spans.append((pos, pos))
                continue
            needle = raw.replace("▁", " ").strip()
            if not needle:
                spans.append((pos, pos))
                continue
            start = text.find(needle, pos)
            if start < 0:
                spans.append((pos, pos))
                continue
            pos = start + len(needle)
            spans.append((start, pos))
        return spans

    def _predict_text(self, text: str) -> list[_Entity]:
        if not text.strip() or self._session is None:
            return []
        encoding = self._tokenizer.encode(text)
        ids = list(encoding.ids)
        mask = list(encoding.attention_mask)
        logits = self._session.run(
            None,
            {
                "input_ids": np.asarray([ids], dtype=np.int64),
                "attention_mask": np.asarray([mask], dtype=np.int64),
            },
        )[0][0]
        predictions = logits.argmax(-1)
        token_spans = self._token_spans(text, encoding)
        entities: list[_Entity] = []
        current: _Entity | None = None
        for (start, end), label_id in zip(token_spans, predictions):
            label = self._labels[int(label_id)]
            if label.startswith("B-"):
                if current is not None:
                    entities.append(current)
                current = _Entity(start, end, label[2:])
            elif label.startswith("I-") and current is not None and current.label == label[2:]:
                current.end = max(current.end, end)
            elif current is not None:
                entities.append(current)
                current = None
        if current is not None:
            entities.append(current)
        return [entity for entity in entities if entity.end > entity.start]

    def _regex_entities(self, text: str) -> list[_Entity]:
        entities: list[_Entity] = []
        for label, pattern in REGEX_PATTERNS.items():
            for match in pattern.finditer(text):
                entities.append(_Entity(match.start(), match.end(), label))
        return entities

    @staticmethod
    def _entity_rect(item: Any, entity: _Entity, page_width: float) -> tuple[float, float, float, float]:
        words = list(getattr(item, "words", []) or [])
        text = item.text or ""
        if len(words) > 1 and text:
            cursor = 0
            matched: list[Any] = []
            for word in words:
                word_text = (word.text or "").strip()
                if not word_text:
                    continue
                start = text.find(word_text, cursor)
                if start < 0:
                    continue
                end = start + len(word_text)
                cursor = end
                if entity.end > start and entity.start < end:
                    matched.append(word)
            if matched:
                left = min(float(word.x) for word in matched)
                top = min(float(word.y) for word in matched)
                right = max(float(word.x + word.width) for word in matched)
                bottom = max(float(word.y + word.height) for word in matched)
                return left, top, max(1.0, right - left), max(1.0, bottom - top)
        length = max(1, len(text))
        x0 = float(item.x) + float(item.width) * entity.start / length
        x1 = float(item.x) + float(item.width) * entity.end / length
        height = max(1.0, float(item.height))
        left = max(0.0, x0 - 2.0)
        right = x1 + height * 0.6 + 4.0
        if page_width > 0:
            right = min(page_width, right)
        y = max(0.0, float(item.y) - 1.0)
        return left, y, max(1.0, right - left), height + 2.0

    def scan_image(self, image_bytes: bytes) -> list[Span]:
        image = Image.open(io.BytesIO(image_bytes))
        image_width, image_height = image.size
        with self._lock:
            result = self._get_parser().parse(image_bytes)
        spans: list[Span] = []
        for page in result.pages:
            scale_x = image_width / page.width if page.width else 1.0
            scale_y = image_height / page.height if page.height else 1.0
            for item in page.text_items:
                text = item.text or ""
                if not text.strip():
                    continue
                entities = _merge_entities([*self._predict_text(text), *self._regex_entities(text)])
                for entity in entities:
                    x, y, width, height = self._entity_rect(item, entity, float(page.width))
                    spans.append(
                        Span(
                            text=text[entity.start : entity.end],
                            label=entity.label,
                            x=x * scale_x,
                            y=y * scale_y,
                            w=max(1.0, width * scale_x),
                            h=max(1.0, height * scale_y),
                        )
                    )
        return spans


engine = PiiOcrEngine()
app = FastAPI(title="ClickFlow OCR PII Service", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _health_payload() -> dict[str, Any]:
    config = engine.config
    models = engine.installed_models()
    ocr_ready = engine.ocr_ready
    model_ready = engine.model_ready
    return {
        "status": "ok" if model_ready and ocr_ready else "degraded",
        "ocr_ready": ocr_ready,
        "model_ready": model_ready,
        "ocr_backend": config.backend,
        "ocr_model_installed": engine.model_installed("ocria-nano"),
        "ocr_models": models,
        "model_dir": str(engine.model_dir),
        "liteparse_cache": str(engine.cache_dir),
        "license_notice": LICENSE_NOTICE,
        "config": config.model_dump(),
    }


@app.get("/health")
def health() -> dict[str, Any]:
    return _health_payload()


@app.get("/api/ocr/config")
def get_config() -> dict[str, Any]:
    config = engine.config
    return {**config.model_dump(), "license_notice": LICENSE_NOTICE}


@app.post("/api/ocr/config")
def update_config(patch: ConfigPatch) -> dict[str, Any]:
    merged = engine.config.model_copy(update={k: v for k, v in patch.model_dump(exclude_none=True).items()})
    if merged.backend == "server" and not merged.server_url.strip():
        raise HTTPException(status_code=400, detail="ocr_server_url is required for the server backend")
    with engine._lock:
        engine.apply_config(merged)
    save_config(merged)
    return {**merged.model_dump(), "license_notice": LICENSE_NOTICE}


@app.get("/api/ocr/models")
def list_models() -> dict[str, Any]:
    return {"models": engine.installed_models(), "license_notice": LICENSE_NOTICE}


@app.post("/api/ocr/models/pull")
def pull_model(request: PullRequest) -> dict[str, Any]:
    if not request.accept_license:
        raise HTTPException(status_code=400, detail=LICENSE_NOTICE)
    try:
        installed = engine.pull_model(request.spec, request.from_dir)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return {
        "installed": installed,
        "models": engine.installed_models(),
        "license_notice": LICENSE_NOTICE,
    }


@app.post("/api/pii/scan", response_model=ScanResponse)
async def scan(request: Request) -> ScanResponse:
    if not engine.model_ready:
        raise HTTPException(
            status_code=503,
            detail=f"PII model not found in {engine.model_dir}. Download newmean-ai/pii-small into tools/ocr-pii/models/pii-small.",
        )
    data = await request.body()
    if not data:
        raise HTTPException(status_code=400, detail="Empty image body")
    try:
        spans = engine.scan_image(data)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return ScanResponse(spans=spans)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("OCR_PII_PORT", "8891")))
