import { sendMessage } from '../browser-api/send-message';
import { localVoiceHost } from '../voice/local-voice-host';
import type { VoiceRequest } from '../voice/voice-message';

export function request<T>(message: VoiceRequest): Promise<T> {
  const local = localVoiceHost.current;
  if (local) return local.handle(message) as Promise<T>;
  return sendMessage(message as unknown as Record<string, unknown>) as Promise<T>;
}
