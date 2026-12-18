import { logger } from '@clickflow/core/logger';
import { MicRecorder } from '@/core/capture/voice/mic-recorder';
import { EMPTY_NARRATION, narrateRecording, type VoiceRecording } from '@/core/capture/voice/narrate-recording';
import { NarrationSlicer } from '@/core/capture/voice/narration-slicer';
import type { TranscriptionSettings } from '@/core/capture/voice/read-transcription-settings';
import { shiftRecording } from '@/core/capture/voice/shift-recording';
import { startFailureReason } from '@/core/capture/voice/start-failure-reason';
import { buildStepWindows } from '@/core/capture/voice/step-windows';
import { transcriptionBlocker } from '@/core/capture/voice/transcription-blocker';
import type { NarrationResult, TranscriptLine } from '@/core/capture/voice/types';
import { usableRecording } from '@/core/capture/voice/usable-recording';
import { getExtensionURL } from '../browser-api/get-extension-url';
import { sendMessage } from '../browser-api/send-message';
import { describeError } from './describe-error';
import { LiveSpeechStreamer } from './live-speech-streamer';
import { permissionState } from './permission-state';
import {
  VOICE_BACKGROUND_TARGET,
  VOICE_SIDEPANEL_TARGET,
  type VoiceEpochEvent,
  type VoiceErrorEvent,
  type VoiceEvent,
  type VoiceFlushRequest,
  type VoiceFlushResponse,
  type VoiceHandoffEvent,
  type VoiceLevelEvent,
  type VoiceLiveSegmentEvent,
  VoiceMessage,
  type VoiceRequest,
  type VoiceResultEvent,
  type VoiceStartRequest,
  type VoiceStartResponse,
  type VoiceStatusResponse,
  type VoiceStopRequest,
  type VoiceStopResponse,
  voiceMessage,
} from './voice-message';

export interface VoiceHost {
  handle(request: VoiceRequest): Promise<unknown>;
  status(): VoiceStatusResponse;
  surrender(): void;
}

function emit(event: VoiceEvent): void {
  void sendMessage(event as unknown as Record<string, unknown>).catch(() => undefined);
}

export function createVoiceHost(): VoiceHost {
  let pending = 0;
  let retained: VoiceRecording | null = null;
  const slicer = new NarrationSlicer();
  const audioEpoch = { current: null as number | null };
  let timelineShiftMs = 0;
  let currentGuideId: string | null = null;

  const streamer = new LiveSpeechStreamer(
    (seg) => {
      emit(
        voiceMessage<VoiceLiveSegmentEvent>({
          type: VoiceMessage.VOICE_LIVE_SEGMENT,
          target: VOICE_SIDEPANEL_TARGET,
          text: seg.text,
          start: seg.start,
          end: seg.end,
          epochMs: seg.epochMs,
        }),
      );
      if (currentGuideId !== null) {
        emit(
          voiceMessage<VoiceLiveSegmentEvent>({
            type: VoiceMessage.VOICE_LIVE_SEGMENT,
            target: VOICE_BACKGROUND_TARGET,
            text: seg.text,
            start: seg.start,
            end: seg.end,
            epochMs: seg.epochMs,
            guideId: currentGuideId,
          }),
        );
      }
    },
    () => audioEpoch.current,
  );

  const recorder = new MicRecorder(getExtensionURL('/mic-frames.js'), {
    onEpoch: (audioEpochMs) => {
      audioEpoch.current = audioEpochMs + timelineShiftMs;
      emit(
        voiceMessage<VoiceEpochEvent>({
          type: VoiceMessage.VOICE_EPOCH,
          target: VOICE_BACKGROUND_TARGET,
          audioEpochMs,
        }),
      );
    },
    onLevel: (level, speaking) =>
      emit(
        voiceMessage<VoiceLevelEvent>({
          type: VoiceMessage.VOICE_LEVEL,
          target: VOICE_SIDEPANEL_TARGET,
          level,
          speaking,
        }),
      ),
    onFrame: (frame) => {
      streamer.sendFrame(frame);
    },
    onStreamEnded: () => {
      streamer.stop();
      if (recorder.recording) recorder.release();
      reportStreamEnded();
    },
  });

  function reportStreamEnded(): void {
    emit(
      voiceMessage<VoiceErrorEvent>({
        type: VoiceMessage.VOICE_ERROR,
        target: VOICE_BACKGROUND_TARGET,
        reason: 'stream-ended',
        error: 'The microphone stream ended before recording stopped',
      }),
    );
  }

  function deliver(guideId: string, result: NarrationResult, final: boolean): void {
    emit(
      voiceMessage<VoiceResultEvent>({
        type: VoiceMessage.VOICE_RESULT,
        target: VOICE_BACKGROUND_TARGET,
        guideId,
        result,
        final,
      }),
    );
  }

  function handOff(audio: VoiceRecording): void {
    emit(
      voiceMessage<VoiceHandoffEvent>({
        type: VoiceMessage.VOICE_HANDOFF,
        target: VOICE_BACKGROUND_TARGET,
        pcm: audio.pcm,
        sampleRate: audio.sampleRate,
        audioEpochMs: audio.audioEpochMs,
        durationSeconds: audio.durationSeconds,
      }),
    );
  }

  async function handleStart(request: VoiceStartRequest): Promise<VoiceStartResponse> {
    if (recorder.recording) {
      return { started: false, reason: 'already-recording', error: 'Microphone capture is already running' };
    }
    try {
      slicer.reset();
      timelineShiftMs = request.timelineShiftMs ?? 0;
      currentGuideId = request.guideId ?? null;
      audioEpoch.current = null;
      const stream = await recorder.start(request.deviceId);
      streamer.start();
      logger.info('voice: microphone capture started', stream);
      return { started: true, ...stream };
    } catch (error) {
      streamer.stop();
      recorder.release();
      logger.error('voice: microphone capture failed to start', error);
      return { started: false, reason: startFailureReason(error), error: describeError(error) };
    }
  }

  async function transcribeInBackground(
    guideId: string,
    audio: VoiceRecording,
    steps: VoiceStopRequest['steps'],
    settings: TranscriptionSettings,
  ): Promise<void> {
    pending += 1;
    try {
      const result = await narrateRecording(audio, steps, settings);
      deliver(guideId, result, true);
    } catch (error) {
      logger.error('voice: final transcription failed', error);
      deliver(guideId, EMPTY_NARRATION, true);
    } finally {
      pending -= 1;
      retained = null;
    }
  }

  async function handleFlush(request: VoiceFlushRequest): Promise<VoiceFlushResponse> {
    if (!recorder.recording) {
      return { ok: false, reason: 'not-recording', error: 'Microphone capture is not running' };
    }
    if (streamer.isConnected() || streamer.getSegments().length > 0) {
      return { ok: true, flushed: false };
    }
    const blocker = transcriptionBlocker(request.settings);
    if (blocker || !request.settings) {
      return { ok: false, reason: blocker ?? 'missing-api-key', error: 'Transcription is not configured' };
    }

    const snapshot = usableRecording(recorder.snapshot());
    const slice = slicer.forStep(snapshot && shiftRecording(snapshot, timelineShiftMs), request.step.timestamp);
    if (!slice) return { ok: true, flushed: false };

    pending += 1;
    try {
      const result = await narrateRecording(slice, [request.step], request.settings);
      const attributed = result.descriptions.length > 0;
      if (attributed || result.transcript.lines.length > 0) deliver(request.guideId, result, false);
      return { ok: true, flushed: attributed };
    } finally {
      pending -= 1;
    }
  }

  async function handleStop(request: VoiceStopRequest): Promise<VoiceStopResponse> {
    if (!recorder.recording) {
      streamer.stop();
      return { ok: false, reason: 'not-recording', error: 'Microphone capture is not running' };
    }

    const rawAudio = usableRecording(recorder.stop());
    const audio = rawAudio && shiftRecording(rawAudio, timelineShiftMs);
    const streamedSegments = await streamer.stopAndFlush();

    if (!audio && streamedSegments.length === 0) {
      return { ok: false, reason: 'no-audio', error: 'No microphone audio was captured' };
    }

    const audioEpochMs = audio?.audioEpochMs ?? Date.now() + timelineShiftMs;
    const durationSeconds = audio?.durationSeconds ?? streamedSegments.at(-1)?.end ?? 0;
    const settings = request.settings;
    const blocker = transcriptionBlocker(settings);

    if (streamedSegments.length > 0 && (!audio || blocker)) {
      const windows = buildStepWindows(request.steps, audioEpochMs, durationSeconds);
      const byStep = new Map<string, string[]>();
      const introParts: string[] = [];
      const lines: TranscriptLine[] = [];

      for (const seg of streamedSegments) {
        const mid = (seg.start + seg.end) / 2;
        const matched = windows.find((w) => mid >= w.from && mid <= w.to);
        const stepId = matched?.stepId ?? null;
        lines.push({
          start: seg.start,
          end: seg.end,
          text: seg.text,
          stepId,
          rejectReason: null,
        });
        if (stepId) {
          const arr = byStep.get(stepId);
          if (arr) arr.push(seg.text);
          else byStep.set(stepId, [seg.text]);
        } else if (windows.length > 0 && mid < windows[0]!.from) {
          introParts.push(seg.text);
        }
      }

      const descriptions: NarrationResult['descriptions'] = [];
      for (const [stepId, texts] of byStep) {
        const text = texts.join(' ').trim();
        if (text) descriptions.push({ stepId, text });
      }

      const result: NarrationResult = {
        descriptions,
        transcript: { epochMs: audioEpochMs, lines },
        ...(introParts.length > 0 ? { introText: introParts.join(' ').trim() } : {}),
        stats: {
          batches: streamedSegments.length,
          failedBatches: 0,
          droppedBatches: 0,
          forcedSplits: 0,
          verbatimSegments: lines.length,
          splitSegments: 0,
          rejectedSegments: 0,
        },
      };
      deliver(request.guideId, result, true);
      return { ok: true, audioEpochMs, durationSeconds };
    }

    if (!audio) {
      return { ok: false, reason: 'no-audio', error: 'No microphone audio was captured' };
    }

    if (blocker || !settings) {
      return { ok: false, reason: blocker ?? 'missing-api-key', error: 'Transcription is not configured' };
    }

    const tail = slicer.tail(audio);
    if (!tail) {
      deliver(request.guideId, EMPTY_NARRATION, true);
      return { ok: true, audioEpochMs, durationSeconds };
    }

    retained = tail;
    void transcribeInBackground(request.guideId, tail, request.steps, settings);
    return { ok: true, audioEpochMs, durationSeconds };
  }

  function status(): VoiceStatusResponse {
    return {
      recording: recorder.recording,
      transcribing: pending > 0,
      audioEpochMs: recorder.audioEpochMs === null ? null : recorder.audioEpochMs + timelineShiftMs,
      sampleRate: recorder.sampleRate,
      samples: recorder.sampleCount,
      durationSeconds: recorder.durationSeconds,
    };
  }

  function handle(request: VoiceRequest): Promise<unknown> {
    switch (request.type) {
      case VoiceMessage.VOICE_START:
        return handleStart(request);
      case VoiceMessage.VOICE_FLUSH:
        return handleFlush(request);
      case VoiceMessage.VOICE_STOP:
        return handleStop(request);
      case VoiceMessage.VOICE_ABORT:
        streamer.stop();
        recorder.release();
        retained = null;
        return Promise.resolve({ ok: true });
      case VoiceMessage.VOICE_STATUS:
        return Promise.resolve(status());
      case VoiceMessage.VOICE_PERMISSION_QUERY:
        return permissionState();
      default:
        return Promise.resolve(undefined);
    }
  }

  function surrender(): void {
    streamer.stop();
    if (recorder.recording) {
      const audio = usableRecording(recorder.stop());
      if (audio) handOff(audio);
      reportStreamEnded();
      return;
    }
    if (pending > 0 && retained) handOff(retained);
  }

  return { handle, status, surrender };
}
