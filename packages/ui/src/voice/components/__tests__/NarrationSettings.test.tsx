// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { localStorage } from '@clickflow/core/env';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiKeysState } from '../../../ai/hooks/use-api-keys';
import { NarrationSettings } from '../NarrationSettings';

Element.prototype.hasPointerCapture = () => false;
Element.prototype.scrollIntoView = () => {};
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const keysWith = (server: Partial<ApiKeysState['server']>): ApiKeysState => ({
  loaded: true,
  keys: {},
  server: { url: '', protocol: 'openai', apiKey: '', headers: [], ...server },
  setKey: () => {},
  setServer: () => {},
});

describe('NarrationSettings', () => {
  beforeEach(async () => {
    await localStorage.set({ voiceProvider: 'server' });
  });

  it('shows the local Whisper URL by default', async () => {
    render(<NarrationSettings keys={keysWith({})} />);
    const url = (await screen.findByPlaceholderText('http://127.0.0.1:8787/v1')) as HTMLInputElement;
    expect(url.value).toBe('http://127.0.0.1:8787/v1');
  });

  it('shows the transcription model field', async () => {
    render(<NarrationSettings keys={keysWith({})} />);
    expect(await screen.findByText('settings.transcriptionModel')).toBeInTheDocument();
  });
});
