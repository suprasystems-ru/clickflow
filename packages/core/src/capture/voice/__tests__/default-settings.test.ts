import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { readTranscriptionSettings } from '../read-transcription-settings';
import { readVoiceSettings } from '../read-voice-settings';

describe('voice settings defaults', () => {
  beforeEach(async () => {
    await fakeBrowser.storage.local.clear();
  });

  it('uses the local Whisper server when nothing has been saved', async () => {
    await expect(readVoiceSettings()).resolves.toEqual({
      enabled: true,
      blocker: null,
      microphoneId: undefined,
    });
    await expect(readTranscriptionSettings()).resolves.toMatchObject({
      provider: 'server',
      apiKey: 'local-whisper',
      baseUrl: 'http://127.0.0.1:8787/v1',
      model: 'medium',
    });
  });
});
