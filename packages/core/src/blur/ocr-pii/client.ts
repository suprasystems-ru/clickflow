import { coreFetch } from '@/core/env';
import type { OcrPiiHealth, OcrPiiSpan } from './types';

export const DEFAULT_OCR_PII_URL = 'http://127.0.0.1:8891';

export class OcrPiiUnavailableError extends Error {
  constructor(message = 'OCR PII service is unavailable') {
    super(message);
    this.name = 'OcrPiiUnavailableError';
  }
}

export function ocrPiiUrl(baseUrl = DEFAULT_OCR_PII_URL): string {
  return baseUrl.replace(/\/+$/, '');
}

export async function checkOcrPiiHealth(baseUrl = DEFAULT_OCR_PII_URL): Promise<OcrPiiHealth | null> {
  try {
    const response = await coreFetch(`${ocrPiiUrl(baseUrl)}/health`, { method: 'GET' });
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<OcrPiiHealth>;
    return {
      status: typeof body.status === 'string' ? body.status : 'unknown',
      ocr_ready: body.ocr_ready === true,
      model_ready: body.model_ready === true,
    };
  } catch {
    return null;
  }
}

export async function scanOcrPii(
  image: Blob,
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<OcrPiiSpan[]> {
  let response: Response;
  try {
    response = await coreFetch(`${ocrPiiUrl(options.baseUrl)}/api/pii/scan`, {
      method: 'POST',
      headers: { 'content-type': image.type || 'image/png' },
      body: image,
      signal: options.signal,
    });
  } catch (error) {
    throw new OcrPiiUnavailableError(
      `OCR PII service is unavailable: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new OcrPiiUnavailableError(`OCR PII service returned ${response.status}: ${body.slice(0, 300)}`);
  }
  const payload = (await response.json()) as { spans?: unknown };
  if (!Array.isArray(payload.spans)) return [];
  return payload.spans
    .filter((item): item is OcrPiiSpan => {
      if (!item || typeof item !== 'object') return false;
      const span = item as Record<string, unknown>;
      return (
        typeof span.text === 'string' &&
        typeof span.label === 'string' &&
        typeof span.x === 'number' &&
        typeof span.y === 'number' &&
        typeof span.w === 'number' &&
        typeof span.h === 'number'
      );
    })
    .filter((span) => Number.isFinite(span.x) && Number.isFinite(span.y) && span.w > 0 && span.h > 0);
}
