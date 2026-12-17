import { localStorage } from '@/core/env';
import { resolveVoiceApiKey, VOICE_KEY_SETTINGS } from './api-key';
import { type TranscriptionBlocker, transcriptionBlocker } from './transcription-blocker';

export interface VoiceSettings {
  enabled: boolean;
  blocker: TranscriptionBlocker | null;
  microphoneId?: string;
}

export async function readVoiceSettings(): Promise<VoiceSettings> {
  const stored = await localStorage.get([...VOICE_KEY_SETTINGS, 'voiceEnabled', 'voiceMicrophoneId', 'voiceServerUrl']);
  const blocker = transcriptionBlocker(resolveVoiceApiKey(stored));
  const microphoneId = typeof stored.voiceMicrophoneId === 'string' ? stored.voiceMicrophoneId.trim() : '';
  return {
    // Default to true for voice recording unless explicitly set to false
    enabled: stored.voiceEnabled !== false,
    blocker,
    microphoneId: microphoneId || undefined,
  };
}
