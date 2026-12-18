# ClickFlow OCR PII service

Optional local service that finds PII rectangles on screenshots. It uses
OCRia-nano via LiteParse through the configured `LITEPARSE_CACHE_DIR` (the
existing Photon_OCR cache can be reused without modifying that application)
and the open `newmean-ai/pii-small` ONNX model for text NER.

## Start

```powershell
.\start.ps1
```

The service listens on `http://127.0.0.1:8891`:

```powershell
Invoke-WebRequest http://127.0.0.1:8891/health
```

## Model

Download the Apache-2.0 model into `tools/ocr-pii/models/pii-small`:

```powershell
python -m pip install huggingface_hub
python -c "from huggingface_hub import snapshot_download; snapshot_download('newmean-ai/pii-small', local_dir='tools/ocr-pii/models/pii-small')"
```

The model files are not committed to the repository.
