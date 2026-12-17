import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/browser-api/local-storage', () => ({
  localStorage: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined) },
}));

import { LiveSpeechStreamer } from '../live-speech-streamer';

class FakeWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static latest: FakeWebSocket | null = null;

  binaryType = '';
  readyState = FakeWebSocket.OPEN;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public readonly url: string) {
    FakeWebSocket.latest = this;
  }

  send() {}

  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }
}

const score = { no_speech_prob: 0.01, avg_logprob: -0.2, compression_ratio: 1.4 };

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeWebSocket);
  FakeWebSocket.latest = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LiveSpeechStreamer filtering', () => {
  it('does not emit outro hallucinations or elongated character artifacts', () => {
    const seen: string[] = [];
    const streamer = new LiveSpeechStreamer((segment) => seen.push(segment.text));
    streamer.start();
    const socket = FakeWebSocket.latest!;
    socket.onopen?.();

    for (const text of ['Спасибо за внимание', 'аааааааааааааааааааааааааааааааа']) {
      socket.onmessage?.({
        data: JSON.stringify({ type: 'segment', text, start: 0, end: 1, ...score }),
      });
    }

    expect(seen).toEqual([]);
    expect(streamer.getSegments()).toEqual([]);
    streamer.stop();
  });

  it('still emits an ordinary segment', () => {
    const seen: string[] = [];
    const streamer = new LiveSpeechStreamer((segment) => seen.push(segment.text));
    streamer.start();
    const socket = FakeWebSocket.latest!;
    socket.onopen?.();

    socket.onmessage?.({
      data: JSON.stringify({ type: 'segment', text: 'Откройте карточку контрагента.', start: 0, end: 1, ...score }),
    });

    expect(seen).toEqual(['Откройте карточку контрагента.']);
    expect(streamer.getSegments()).toHaveLength(1);
    streamer.stop();
  });
});
