import { describe, expect, it } from 'vitest';
import type { VoiceRecording } from '../narrate-recording';
import { shiftRecording } from '../shift-recording';

describe('shiftRecording', () => {
  it('moves the audio epoch onto the continued timeline without touching the PCM', () => {
    const recording: VoiceRecording = {
      pcm: new Int16Array([1, 2, 3]),
      sampleRate: 16000,
      audioEpochMs: 1_000_000,
      durationSeconds: 2,
    };

    const shifted = shiftRecording(recording, -500_000);

    expect(shifted).toEqual({ ...recording, audioEpochMs: 500_000 });
    expect(shifted.pcm).toBe(recording.pcm);
  });
});
