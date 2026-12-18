# ClickFlow OCR PII service

Optional local service that finds PII rectangles on screenshots. It reuses
LiteParse with a configurable OCR backend and the open `newmean-ai/pii-small`
ONNX model for text NER, plus a small regex layer for structured identifiers.

## Start

```powershell
.\start.ps1
```

The service listens on `http://127.0.0.1:8891`:

```powershell
Invoke-WebRequest http://127.0.0.1:8891/health
```

## OCR model

The OCR model is pluggable through the service settings
(`GET/POST /api/ocr/config`) or the equivalent environment variables:

| Field | Environment | Meaning |
|---|---|---|
| `backend` | `OCR_PII_BACKEND` | `ocria-nano` (default), `tesseract` or `server` |
| `language` | `OCR_PII_LANGUAGE` | OCR language(s), default `rus+eng` |
| `tessdata_path` | `OCR_PII_TESSDATA_PATH` | Tesseract `tessdata` folder |
| `server_url` | `OCR_PII_OCR_SERVER_URL` | HTTP OCR server for the `server` backend |
| `cache_dir` | `OCR_PII_CACHE_DIR` | Folder that holds `liteparse/models/ocria-nano` (the `LOCALAPPDATA` equivalent) |
| `pii_model_dir` | `PII_MODEL_DIR` | Folder of the `newmean-ai/pii-small` model |

- **OCRia-nano** is LiteParse's own OCR model. It is **not** part of LiteParse's
  open-source licence: it is distributed under the **OCRia-nano-1 Model License**
  (LlamaIndex, Inc.), based on the **AI Pubs Open RAIL-M License v0.1** with
  use-based restrictions (Attachment A). It is not an MIT/OSI licence. The
  downloaded `LICENSE` file is stored next to the model files.
- **Tesseract** works with a local `tessdata` folder and is an alternative for
  users who already have Tesseract installed.
- **External OCR server** lets you plug in any HTTP OCR service that returns
  LiteParse-compatible page text items with word boxes. A model without either a
  LiteParse backend or an HTTP wrapper would need an adapter in `server.py`.

Download OCRia-nano after accepting its licence (the extension settings ask for
explicit confirmation before calling this):

```powershell
$body = @{ spec = "ocria-nano"; accept_license = $true } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8891/api/ocr/models/pull -ContentType "application/json" -Body $body
```

Or from the command line inside the service environment:

```powershell
lit models pull ocria-nano
```

The settings block in ClickFlow (Settings → AI) stores the service URL and
paths locally and applies them to the running service.

## PII model

Download the Apache-2.0 model into `tools/ocr-pii/models/pii-small`:

```powershell
python -m pip install huggingface_hub
python -c "from huggingface_hub import snapshot_download; snapshot_download('newmean-ai/pii-small', local_dir='tools/ocr-pii/models/pii-small')"
```

The model files are not committed to the repository.

## API

- `GET /health` — readiness, active backend, installed OCR models, licence notice.
- `GET /api/ocr/config` / `POST /api/ocr/config` — read or update the OCR backend, paths and PII model folder. Changes are saved to `tools/ocr-pii/config.json` (override with `OCR_PII_CONFIG`).
- `GET /api/ocr/models` — installed LiteParse model packages.
- `POST /api/ocr/models/pull` — download a model package; requires `accept_license: true`.
- `POST /api/pii/scan` — raw image body, returns PII spans in image pixels.
