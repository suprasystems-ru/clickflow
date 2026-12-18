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
  return value === 'groq' || value === 'server' ? value : 'openai';
}

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveServerVoice(settings: VoiceKeySettings): ResolvedVoiceApiKey {
  const server = resolveServer(settings);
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
  const voiceUrl = trimmed(settings.voiceServerUrl);
  if (!voiceUrl) return { provider: 'server', apiKey: '' };
  const voiceKey = trimmed(settings.voiceApiKey) || readApiKeys(settings).server || '';
  return { provider: 'server', apiKey: voiceKey, baseUrl: voiceUrl };
}

export function resolveVoiceApiKey(settings: VoiceKeySettings): ResolvedVoiceApiKey {
  const provider = normalizeVoiceProvider(settings.voiceProvider);
  if (provider === 'server') return resolveServerVoice(settings);
  return { provider, apiKey: readApiKeys(settings)[provider] ?? '' };
}

export function hasVoiceApiKey(settings: VoiceKeySettings): boolean {
  return canTranscribe(resolveVoiceApiKey(settings));
}
