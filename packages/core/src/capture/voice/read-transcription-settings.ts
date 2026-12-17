import { localStorage } from '@/core/env';
import { resolveVoiceApiKey, VOICE_KEY_SETTINGS } from './api-key';
import type { VoiceProvider } from './transcribe';

export interface TranscriptionSettings {
  provider: VoiceProvider;
  apiKey: string;
  baseUrl?: string;
  model?: string;
  headers?: Record<string, string>;
  language?: string;
}

export async function readTranscriptionSettings(): Promise<TranscriptionSettings> {
  const stored = await localStorage.get([
    ...VOICE_KEY_SETTINGS,
    'voiceServerUrl',
    'voiceServerModel',
    'voiceLanguage',
    'aiLanguage',
  ]);
  const { provider, apiKey, baseUrl, headers } = resolveVoiceApiKey(stored);
  const locale = (stored.voiceLanguage ?? stored.aiLanguage) as string | undefined;
  const model = typeof stored.voiceServerModel === 'string' ? stored.voiceServerModel.trim() : '';
  return {
    provider,
    apiKey,
    baseUrl: baseUrl || 'http://127.0.0.1:8787/v1',
    model: model || 'medium',
    ...(headers ? { headers } : {}),
    language: locale ? locale.split('-')[0] : 'ru',
  };
}
