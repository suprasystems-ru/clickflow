$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Python = if ($env:OCR_PII_PYTHON) { $env:OCR_PII_PYTHON } elseif (Test-Path "D:\AI\ocria_nano_app\.venv\Scripts\python.exe") { "D:\AI\ocria_nano_app\.venv\Scripts\python.exe" } else { "python" }
if (-not $env:LITEPARSE_CACHE_DIR -and (Test-Path "D:\AI\ocria_nano_app\.cache\liteparse\models\ocria-nano")) {
  $env:LITEPARSE_CACHE_DIR = "D:\AI\ocria_nano_app\.cache\liteparse"
}
if (-not $env:PII_MODEL_DIR) { $env:PII_MODEL_DIR = Join-Path $Root "models\pii-small" }
if (-not $env:OCR_PII_PORT) { $env:OCR_PII_PORT = "8891" }
& $Python (Join-Path $Root "server.py")
