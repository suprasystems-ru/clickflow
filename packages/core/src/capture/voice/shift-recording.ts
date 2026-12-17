import type { VoiceRecording } from './narrate-recording';

export function shiftRecording(recording: VoiceRecording, shiftMs: number): VoiceRecording {
  return { ...recording, audioEpochMs: recording.audioEpochMs + shiftMs };
}
