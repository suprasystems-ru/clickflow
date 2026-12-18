import { coreFetch } from '@/core/env';
import type { OcrPiiSpan } from './types';

export const DEFAULT_OCR_PII_URL = 'http://127.0.0.1:8891';

export function normalizeOcrPiiUrl(baseUrl = DEFAULT_OCR_PII_URL): string {
  return baseUrl.replace(/\/+$/, '');
}

class OcrPiiUnavailableError extends Error {
  constructor(message = 'OCR PII service is unavailable') {
    super(message);
    this.name = 'OcrPiiUnavailableError';
  }
}

export async function scanOcrPii(
  image: Blob,
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<OcrPiiSpan[]> {
  let response: Response;
  try {
    response = await coreFetch(`${normalizeOcrPiiUrl(options.baseUrl)}/api/pii/scan`, {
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
