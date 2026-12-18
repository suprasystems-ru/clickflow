import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { annotationsFromOcrSpans, mergeRedactAnnotations, ocrSpanRect } from '../annotations';
import { checkOcrPiiHealth, pullOcrModel, saveOcrConfig } from '../api';
import { scanOcrPii } from '../client';
import { scanGuideWithOcrPii } from '../scan-guide';

describe('OCR PII annotation mapping', () => {
  it('pads and clamps a span to screenshot bounds', () => {
    expect(
      ocrSpanRect({ text: 'x', label: 'EMAIL', x: 10, y: 20, w: 100, h: 30 }, { width: 200, height: 100 }),
    ).toEqual({ x: 8, y: 18, w: 104, h: 34 });
    expect(ocrSpanRect({ text: 'x', label: 'EMAIL', x: -5, y: 95, w: 100, h: 20 }, { width: 50, height: 100 })).toEqual(
      { x: 0, y: 93, w: 50, h: 7 },
    );
  });

  it('skips duplicate redact regions already covered by a manual redaction', () => {
    const existing = [{ id: 'manual', type: 'redact' as const, x: 10, y: 10, w: 100, h: 30, style: 'blur' as const }];
    const next = mergeRedactAnnotations(existing, [
      { id: 'dup', type: 'redact', x: 12, y: 12, w: 95, h: 25, style: 'blur' },
      { id: 'new', type: 'redact', x: 300, y: 300, w: 20, h: 20, style: 'blur' },
    ]);
    expect(next.map((a) => a.id)).toEqual(['manual', 'new']);
  });

  it('builds blur annotations from OCR spans', () => {
    const annotations = annotationsFromOcrSpans(
      [{ text: 'ivanov@example.com', label: 'EMAIL', x: 10, y: 10, w: 100, h: 20 }],
      { width: 500, height: 300 },
    );
    expect(annotations).toHaveLength(1);
    expect(annotations[0]).toMatchObject({ type: 'redact', style: 'blur', x: 8, y: 8, w: 104, h: 24 });
  });
});

describe('OCR PII client', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('posts the image and returns validated spans', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ spans: [{ text: 'Иванов Иван', label: 'PERSON', x: 1, y: 2, w: 30, h: 10 }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const spans = await scanOcrPii(new Blob(['x'], { type: 'image/png' }));
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8891/api/pii/scan',
      expect.objectContaining({ method: 'POST', headers: { 'content-type': 'image/png' } }),
    );
    expect(spans).toEqual([{ text: 'Иванов Иван', label: 'PERSON', x: 1, y: 2, w: 30, h: 10 }]);
  });

  it('throws a typed unavailable error when the service is offline', async () => {
    fetchMock.mockRejectedValue(new Error('connection refused'));
    await expect(scanOcrPii(new Blob(['x']))).rejects.toThrow('OCR PII service is unavailable');
  });
});

describe('scanGuideWithOcrPii', () => {
  it('returns edits only for screenshots with new detections', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ spans: [{ text: 'info@example.com', label: 'EMAIL', x: 5, y: 5, w: 100, h: 20 }] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        ),
    );
    const result = await scanGuideWithOcrPii([
      { id: 's1', stepId: 'st1', blob: new Blob(['a']), mimeType: 'image/png', width: 200, height: 100 },
    ]);
    expect(result.matched).toBe(1);
    expect(result.edits).toHaveLength(1);
    expect(result.edits[0]!.edits.annotations).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});

describe('OCR model configuration API', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads the service health including the active backend', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'ok',
          ocr_ready: true,
          model_ready: true,
          ocr_backend: 'tesseract',
          ocr_model_installed: false,
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    await expect(checkOcrPiiHealth('http://127.0.0.1:8891/')).resolves.toMatchObject({
      status: 'ok',
      ocr_backend: 'tesseract',
      ocr_model_installed: false,
    });
  });

  it('returns null when the service is offline', async () => {
    fetchMock.mockRejectedValue(new Error('connection refused'));
    await expect(checkOcrPiiHealth()).resolves.toBeNull();
  });

  it('sends the backend, paths and language to the service', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          backend: 'tesseract',
          language: 'rus',
          tessdata_path: 'C:/tessdata',
          server_url: '',
          cache_dir: 'C:/cache',
          pii_model_dir: 'C:/pii',
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
    await expect(
      saveOcrConfig('http://127.0.0.1:8891', { backend: 'tesseract', tessdata_path: 'C:/tessdata', language: 'rus' }),
    ).resolves.toMatchObject({ backend: 'tesseract' });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({ backend: 'tesseract', tessdata_path: 'C:/tessdata' });
  });

  it('requires the explicit licence confirmation before pulling a model', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ installed: 'C:/models/ocria-nano', models: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await pullOcrModel('http://127.0.0.1:8891', { acceptLicense: true });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({ spec: 'ocria-nano', accept_license: true });
  });
});
