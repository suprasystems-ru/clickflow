import {
  AI_CREDENTIAL_SETTINGS,
  type AiSettingsStored,
  readApiKeys,
  requestHeaders,
  resolveServer,
} from '@/core/capture/ai/keys';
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

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveServerVoice(settings: VoiceKeySettings): ResolvedVoiceApiKey {
  const voiceUrl = trimmed(settings.voiceServerUrl);
  const voiceKey = trimmed(settings.voiceApiKey) || readApiKeys(settings).server || 'local-whisper';
  if (voiceUrl) return { provider: 'server', apiKey: voiceKey, baseUrl: voiceUrl };
  const server = settings.voiceProvider === 'server' ? resolveServer(settings) : null;
  if (server) {
    if (server.protocol === 'anthropic') return { provider: 'server', apiKey: '' };
    const headers = requestHeaders(server.headers);
    return {
      provider: 'server',
      apiKey: server.apiKey,
      baseUrl: server.url,
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
    };
  }
  return {
    provider: 'server',
    apiKey: trimmed(settings.voiceApiKey) || 'local-whisper',
    baseUrl: 'http://127.0.0.1:8787/v1',
  };
}

export function resolveVoiceApiKey(settings: VoiceKeySettings): ResolvedVoiceApiKey {
  const provider = normalizeVoiceProvider(settings.voiceProvider);
  if (provider === 'server') return resolveServerVoice(settings);
  return { provider, apiKey: readApiKeys(settings)[provider] ?? '' };
}

export function hasVoiceApiKey(settings: VoiceKeySettings): boolean {
  return canTranscribe(resolveVoiceApiKey(settings));
}
