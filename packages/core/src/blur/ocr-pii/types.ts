export interface OcrPiiSpan {
  text: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  score?: number;
}

export type OcrBackend = 'ocria-nano' | 'tesseract' | 'server';

export interface OcrConfig {
  backend: OcrBackend;
  language: string;
  tessdata_path: string;
  server_url: string;
  cache_dir: string;
  pii_model_dir: string;
}

interface OcrModelInfo {
  name: string;
  version: string;
  path: string;
  complete: boolean;
}

export interface OcrPiiHealth {
  status: string;
  ocr_ready: boolean;
  model_ready: boolean;
  ocr_backend?: string;
  ocr_model_installed?: boolean;
  ocr_models?: OcrModelInfo[];
  model_dir?: string;
  liteparse_cache?: string;
  license_notice?: string;
  config?: OcrConfig;
}

export interface OcrModelPullResult {
  installed: string;
  models: OcrModelInfo[];
  license_notice?: string;
}
