import { AI_CREDENTIAL_SETTINGS, type AiSettingsStored, readApiKeys } from '@/core/capture/ai/keys';
import { canTranscribe } from './can-transcribe';
import type { VoiceProvider } from './transcribe';

export const VOICE_KEY_SETTINGS = [...AI_CREDENTIAL_SETTINGS, 'voiceServerUrl', 'voiceApiKey'] as const;

export type VoiceKeySettings = AiSettingsStored & { voiceServerUrl?: unknown; voiceApiKey?: unknown };

export interface ResolvedVoiceApiKey {
  provider: VoiceProvider;
  apiKey: string;
  baseUrl?: string;
  headers?: Record<string, string>;
}

export function normalizeVoiceProvider(value: unknown): VoiceProvider {
  return value === 'groq' || value === 'openai' ? value : 'server';
}

export function resolveVoiceApiKey(settings: VoiceKeySettings): ResolvedVoiceApiKey {
  const provider = normalizeVoiceProvider(settings.voiceProvider);
  if (provider === 'server') {
    const rawUrl = typeof settings.voiceServerUrl === 'string' ? settings.voiceServerUrl.trim() : '';
    const baseUrl = rawUrl || 'http://127.0.0.1:8787/v1';
    const apiKey =
      typeof settings.voiceApiKey === 'string' && settings.voiceApiKey.trim()
        ? settings.voiceApiKey.trim()
        : 'local-whisper';
    return {
      provider: 'server',
      apiKey,
      baseUrl,
    };
  }
  return { provider, apiKey: readApiKeys(settings)[provider] ?? '' };
}

export function hasVoiceApiKey(settings: VoiceKeySettings): boolean {
  return canTranscribe(resolveVoiceApiKey(settings));
}
