# ClickFlow OCR PII service

Optional local service that finds PII rectangles on screenshots. It reuses
LiteParse with a configurable OCR backend and the open `newmean-ai/pii-small`
ONNX model for text NER, plus a small regex layer for structured identifiers.

## Pipeline

1. ClickFlow posts screenshot bytes to `POST /api/pii/scan`.
2. The service parses the image with LiteParse (`output_format: json`,
   `emit_word_boxes: true`, `dpi: 72`, one worker) through the configured OCR
   backend and gets line `text_items` with word boxes in page coordinates.
3. Each line goes through `newmean-ai/pii-small` token classification
   (ONNX Runtime + tokenizers, BIO labels: PERSON, EMAIL, PHONE, ADDRESS,
   ID_NUMBER, FINANCIAL, ORG, USERNAME, URL, DATE_OF_BIRTH, SECRET) and the
   regex layer in `server.py` (email, phone, INN, KPP, IP, card, API secret).
   Overlapping entities are merged.
4. A character span is mapped to the word boxes it intersects (or to a
   proportional part of the line box when there are no word boxes), padded and
   scaled to screenshot pixels. The response contains `text`, `label`, `x`, `y`,
   `w`, `h` for every span; ClickFlow converts them into blur annotations and
   deduplicates overlapping masks.

`pii-small` is Apache-2.0 and is downloaded separately; its weights are not
committed. The OCR engine is a separate dependency and can be changed without
touching the PII stage.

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
  open-source licence and is **not bundled with ClickFlow**: it is downloaded
  on demand after explicit confirmation and is distributed under the
  **OCRia-nano-1 Model License** (LlamaIndex, Inc.), based on the **AI Pubs
  Open RAIL-M License v0.1** with use-based restrictions (Attachment A). It is
  not an MIT/OSI licence. The downloaded `LICENSE` file is stored next to the
  model files. The terms do not grant unrestricted commercial use: organizations
  above the license threshold and competing OCR/document-parsing products need
  a separate commercial licence from LlamaIndex. Use Tesseract or a compatible
  HTTP OCR server when those terms do not fit.
- **Tesseract** works with a local `tessdata` folder and is an alternative for
  users who already have Tesseract installed (`backend: tesseract`, `language`,
  `tessdata_path`).
- **External OCR server** lets you plug in any HTTP OCR service that returns
  LiteParse-compatible page text items with word boxes.

### What can be used without rebuilding the pipeline

LiteParse's HTTP OCR contract is `POST /ocr` with multipart `file` and optional
`language`, returning `{"results": [{"text", "bbox": [x1, y1, x2, y2],
"confidence", "polygon"?, "words"?}]}`. Any engine wrapped to this contract
works by setting `backend: server` and `server_url`; `server.py` needs no
changes.

| Engine | Usable as-is | What is needed |
| --- | --- | --- |
| Tesseract | Yes | Built-in LiteParse backend: install Tesseract and tessdata, set `backend: tesseract`, `language`, `tessdata_path`. |
| EasyOCR, PaddleOCR, Surya OCR 2, Indra OCR | Yes | Run a local HTTP OCR server following the LiteParse OCR API (LiteParse ships reference wrappers in `ocr/`), set `backend: server` and `server_url`. |
| RapidOCR, docTR, Tesseract HTTP wrappers, cloud OCR (Google Vision, Azure AI Vision, AWS Textract) | With a thin HTTP wrapper | Return text lines with bounding boxes in the LiteParse JSON shape. Cloud OCR sends screenshots outside the machine. |
| OCR engines that return only plain text or Markdown (no boxes), including layout/VLM parsers without a detector (TrOCR, GOT-OCR2, MinerU, olmOCR, Qwen-VL-style models) | No, not as-is | Smart Blur needs line/word coordinates; add a text detector that returns boxes and an HTTP adapter. Without boxes there is nowhere to draw the blur. |
| Pure text-layer extraction (PDF text, OCR APIs returning one string) | No | No coordinates; replace with a box-producing OCR engine. |

Word boxes are optional: without `words` the service estimates the entity rectangle
inside the line box, but every result must still have a line-level `bbox`.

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
