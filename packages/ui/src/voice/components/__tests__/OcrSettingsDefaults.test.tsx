// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { localStorage } from '@clickflow/core/env';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  await localStorage.set({ ocrPiiUrl: '' } as never);
});

describe('OcrSettings defaults', () => {
  it('shows the local service URL and the OCRia-nano backend by default', async () => {
    render(<OcrSettings />);
    expect((await screen.findByDisplayValue('http://127.0.0.1:8891')) as HTMLInputElement).toBeInTheDocument();
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('ocria-nano');
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });
});
