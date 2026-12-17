import { rejectReason } from '@clickflow/core/capture/voice/filter';
import { logger } from '@clickflow/core/logger';
import { localStorage } from '@/lib/browser-api/local-storage';

const WS_URL = 'ws://127.0.0.1:8787/ws/transcribe';

export interface LiveSegment {
  text: string;
  start: number;
  end: number;
  epochMs: number | null;
}

export class LiveSpeechStreamer {
  private ws: WebSocket | null = null;
  private pendingFrames: ArrayBuffer[] = [];
  private segments: LiveSegment[] = [];
  private active = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private flushResolver: (() => void) | null = null;
  private channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('smartguide-live-speech') : null;

  constructor(
    private readonly onSegment: (segment: LiveSegment) => void,
    private readonly audioEpochMs: () => number | null = () => null,
  ) {}

  start(): void {
    this.active = true;
    this.segments = [];
    this.pendingFrames = [];
    this.connect();
  }

  private connect(): void {
    if (!this.active) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      const socket = new WebSocket(WS_URL);
      this.ws = socket;
      socket.binaryType = 'arraybuffer';

      socket.onopen = () => {
        if (!this.active) {
          socket.close();
          return;
        }
        logger.info('LiveSpeechStreamer connected to Whisper server');
        void localStorage
          .get(['voiceCustomDictionary'] as never)
          .then((stored: Record<string, unknown>) => {
            const prompt = typeof stored.voiceCustomDictionary === 'string' ? stored.voiceCustomDictionary.trim() : '';
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'config', language: 'ru', ...(prompt ? { prompt } : {}) }));
            }
          })
          .catch(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'config', language: 'ru' }));
            }
          });
        for (const frame of this.pendingFrames) {
          socket.send(frame);
        }
        this.pendingFrames = [];
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as {
            type?: string;
            text?: string;
            start?: number;
            end?: number;
            no_speech_prob?: number;
            avg_logprob?: number;
            compression_ratio?: number;
          };
          if (data.type === 'segment' && data.text) {
            const reason = rejectReason({
              text: data.text,
              start: data.start ?? 0,
              end: data.end ?? 0,
              no_speech_prob: data.no_speech_prob,
              avg_logprob: data.avg_logprob,
              compression_ratio: data.compression_ratio,
            });
            if (reason && reason !== 'unscored') return;
            const seg: LiveSegment = {
              text: data.text,
              start: data.start ?? 0,
              end: data.end ?? 0,
              epochMs: this.audioEpochMs(),
            };
            this.segments.push(seg);
            this.onSegment(seg);
            try {
              this.channel?.postMessage({
                type: 'LIVE_SEGMENT',
                ...seg,
              });
            } catch {
              // ignore
            }
          } else if (data.type === 'flushed') {
            this.flushResolver?.();
            this.flushResolver = null;
          }
        } catch {
          // ignore non-json
        }
      };

      socket.onerror = (err) => {
        logger.warn('LiveSpeechStreamer socket error (waiting for server)', err);
      };

      socket.onclose = () => {
        this.ws = null;
        this.flushResolver?.();
        this.flushResolver = null;
        if (this.active) {
          this.reconnectTimer = setTimeout(() => {
            if (this.active && !this.ws) {
              this.connect();
            }
          }, 1500);
        }
      };
    } catch (err) {
      logger.warn('LiveSpeechStreamer failed to connect', err);
      if (this.active) {
        this.reconnectTimer = setTimeout(() => {
          if (this.active && !this.ws) {
            this.connect();
          }
        }, 1500);
      }
    }
  }

  sendFrame(frame: Int16Array): void {
    if (!this.active) return;
    const buffer = frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength) as ArrayBuffer;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(buffer);
    } else if (this.pendingFrames.length < 80) {
      this.pendingFrames.push(buffer);
    }
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  getSegments(): LiveSegment[] {
    return [...this.segments];
  }

  async stopAndFlush(): Promise<LiveSegment[]> {
    this.active = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          this.flushResolver = null;
          resolve();
        }, 5000);
        this.flushResolver = () => {
          clearTimeout(timer);
          resolve();
        };
        try {
          this.ws?.send(JSON.stringify({ type: 'flush' }));
        } catch {
          clearTimeout(timer);
          this.flushResolver = null;
          resolve();
        }
      });
    }
    this.closeSocket();
    return [...this.segments];
  }

  stop(): void {
    this.active = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.closeSocket();
  }

  private closeSocket(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.pendingFrames = [];
  }
}
