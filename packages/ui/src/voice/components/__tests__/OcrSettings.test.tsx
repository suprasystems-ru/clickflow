// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { localStorage } from '@clickflow/core/env';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OcrSettings } from '../OcrSettings';

const fetchMock = vi.fn();

beforeEach(async () => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    if (String(url).endsWith('/health')) {
      return new Response(
        JSON.stringify({
          status: 'ok',
          ocr_ready: true,
          model_ready: true,
          ocr_backend: 'ocria-nano',
          ocr_model_installed: false,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (String(url).endsWith('/api/ocr/models/pull')) {
      return new Response(JSON.stringify({ installed: 'C:/models/ocria-nano', models: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  await localStorage.set({ ocrPiiUrl: '' } as never);
});

afterEach(() => vi.unstubAllGlobals());

describe('OcrSettings', () => {
  it('requires an explicit licence confirmation before downloading the model', async () => {
    render(<OcrSettings />);
    await screen.findByText('ocr.downloadHint');
    fireEvent.click(screen.getByRole('button', { name: 'ocr.downloadButton' }));
    const confirm = screen.getByRole('button', { name: 'ocr.downloadButton' });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        'http://127.0.0.1:8891/api/ocr/models/pull',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/api/ocr/models/pull'));
    const init = (call?.[1] ?? {}) as RequestInit;
    expect(JSON.parse(String(init.body))).toMatchObject({
      spec: 'ocria-nano',
      accept_license: true,
    });
  });

  it('lets another OCR backend be selected and persisted', async () => {
    render(<OcrSettings />);
    const select = await screen.findByRole('combobox');
    fireEvent.change(select, { target: { value: 'tesseract' } });
    expect((await localStorage.get(['ocrPiiBackend'])).ocrPiiBackend).toBe('tesseract');
    expect(await screen.findByDisplayValue('rus+eng')).toBeInTheDocument();
  });
});
