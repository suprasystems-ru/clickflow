import { coreFetch } from '@/core/env';
import { normalizeOcrPiiUrl } from './client';
import type { OcrConfig, OcrModelPullResult, OcrPiiHealth } from './types';

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(text) as { detail?: unknown };
    if (typeof parsed.detail === 'string') return parsed.detail;
  } catch {
    // plain text body
  }
  return text.slice(0, 300) || `HTTP ${response.status}`;
}

export async function checkOcrPiiHealth(baseUrl?: string): Promise<OcrPiiHealth | null> {
  try {
    const response = await coreFetch(`${normalizeOcrPiiUrl(baseUrl)}/health`, { method: 'GET' });
    if (!response.ok) return null;
    const body = (await response.json()) as Partial<OcrPiiHealth>;
    return {
      status: typeof body.status === 'string' ? body.status : 'unknown',
      ocr_ready: body.ocr_ready === true,
      model_ready: body.model_ready === true,
      ocr_backend: typeof body.ocr_backend === 'string' ? body.ocr_backend : undefined,
      ocr_model_installed: body.ocr_model_installed === true,
      ocr_models: Array.isArray(body.ocr_models) ? body.ocr_models : undefined,
      model_dir: typeof body.model_dir === 'string' ? body.model_dir : undefined,
      liteparse_cache: typeof body.liteparse_cache === 'string' ? body.liteparse_cache : undefined,
      license_notice: typeof body.license_notice === 'string' ? body.license_notice : undefined,
      config: body.config,
    };
  } catch {
    return null;
  }
}

export async function saveOcrConfig(baseUrl: string | undefined, patch: Partial<OcrConfig>): Promise<OcrConfig> {
  const response = await coreFetch(`${normalizeOcrPiiUrl(baseUrl)}/api/ocr/config`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as OcrConfig;
}

export async function pullOcrModel(
  baseUrl: string | undefined,
  options: { spec?: string; fromDir?: string; acceptLicense: boolean },
): Promise<OcrModelPullResult> {
  const response = await coreFetch(`${normalizeOcrPiiUrl(baseUrl)}/api/ocr/models/pull`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      spec: options.spec ?? 'ocria-nano',
      ...(options.fromDir ? { from_dir: options.fromDir } : {}),
      accept_license: options.acceptLicense,
    }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as OcrModelPullResult;
}
