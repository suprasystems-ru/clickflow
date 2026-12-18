export interface OcrPiiSpan {
  text: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  score?: number;
}

export interface OcrPiiHealth {
  status: string;
  ocr_ready: boolean;
  model_ready: boolean;
}
