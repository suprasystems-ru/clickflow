import { applyNarrationResult } from '@clickflow/core/capture/voice/apply-narration-result';
import { canTranscribe } from '@clickflow/core/capture/voice/can-transcribe';
import { deferDescription } from '@clickflow/core/capture/voice/deferred-descriptions';
import { describeStepNow, describeUnnarratedSteps } from '@clickflow/core/capture/voice/describe-unnarrated';
import { hasUnscoredLines } from '@clickflow/core/capture/voice/has-unscored-lines';
import { materializeSpeechBlocks } from '@clickflow/core/capture/voice/materialize-speech-blocks';
import { MicRecorder } from '@clickflow/core/capture/voice/mic-recorder';
import { narrateRecording, type VoiceRecording } from '@clickflow/core/capture/voice/narrate-recording';
import { NARRATION_SETTLE_MS } from '@clickflow/core/capture/voice/narration-settle-ms';
import { NarrationSlicer } from '@clickflow/core/capture/voice/narration-slicer';
import { readTranscriptionSettings } from '@clickflow/core/capture/voice/read-transcription-settings';
import { readVoiceSettings } from '@clickflow/core/capture/voice/read-voice-settings';
import { shiftRecording } from '@clickflow/core/capture/voice/shift-recording';
import { startFailureReason } from '@clickflow/core/capture/voice/start-failure-reason';
import type { StepMark } from '@clickflow/core/capture/voice/step-windows';
import { usableRecording } from '@clickflow/core/capture/voice/usable-recording';
import type { VoiceUpdate } from '@clickflow/core/capture/voice/voice-update';
import type { Describe } from '@clickflow/core/capture/write-step';
import { assetUrl, localStorage } from '@clickflow/core/env';
import { clearStepAiPending, getStepsForGuide } from '@clickflow/core/guides/service';
import { logger } from '@clickflow/core/logger';

export class DesktopNarration {
  private live: Promise<MicRecorder | null> | null = null;
  private mic: MicRecorder | null = null;
  private guideId: string | null = null;
  private slicer = new NarrationSlicer();
  private narrated = 0;
  private unscored = false;
  private lost = false;
  private current: VoiceUpdate = { phase: 'idle' };
  private timelineShiftMs = 0;
  private readonly listeners = new Set<(update: VoiceUpdate) => void>();
  private readonly pending = new Set<Promise<void>>();

  get update(): VoiceUpdate {
    return this.current;
  }

  onUpdate(listener: (update: VoiceUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(guideId: string, timelineShiftMs = 0): void {
    this.timelineShiftMs = timelineShiftMs;
    if (this.guideId !== guideId) {
      this.narrated = 0;
      this.unscored = false;
    }
    this.guideId = guideId;
    this.live ??= this.open();
  }

  flushForStep(guideId: string, mark: StepMark, describe: Describe | null): void {
    deferDescription(guideId, mark.stepId, describe ?? (() => this.undescribed(mark.stepId)));
    const mic = this.mic;
    this.track(async () => {
      const snapshot = mic && usableRecording(mic.snapshot());
      const slice = this.slicer.forStep(snapshot && shiftRecording(snapshot, this.timelineShiftMs), mark.timestamp);
      if (!slice) {
        describeStepNow(guideId, mark.stepId);
        return;
      }
      const narrated = await this.transcribe(guideId, slice, [mark]);
      if (!narrated.includes(mark.stepId)) describeStepNow(guideId, mark.stepId);
    });
  }

  stop(): void {
    const opening = this.live;
    const guideId = this.guideId;
    const slicer = this.slicer;
    this.live = null;
    this.mic = null;
    this.slicer = new NarrationSlicer();
    window.clickflow.capture.narration(null);
    if (!opening || !guideId) return;
    if (this.current.phase === 'recording') this.report({ phase: 'transcribing' });
    const inflight = [...this.pending];
    this.track(async () => {
      const mic = await opening;
      const rawAudio = mic && usableRecording(mic.stop());
      const audio = rawAudio && shiftRecording(rawAudio, this.timelineShiftMs);
      window.clickflow.capture.narration(null);
      await Promise.all(inflight);
      const tail = audio && slicer.tail(audio);
      const steps = await getStepsForGuide(guideId);
      if (tail && steps.length > 0) {
        await this.transcribe(
          guideId,
          tail,
          steps
            .filter((step) => step.blockType === undefined)
            .map((step) => ({ stepId: step.id, timestamp: step.timestamp })),
        );
      }
      await materializeSpeechBlocks(guideId);
      describeUnnarratedSteps(guideId, []);
      this.settled();
    });
  }

  turnOff(): void {
    const opening = this.live;
    const guideId = this.guideId;
    this.live = null;
    this.mic = null;
    this.slicer = new NarrationSlicer();
    window.clickflow.capture.narration(null);
    void opening?.then((mic) => {
      mic?.release();
      window.clickflow.capture.narration(null);
    });
    if (guideId) describeUnnarratedSteps(guideId, []);
    if (this.current.phase === 'recording') this.report({ phase: 'idle' });
  }

  async settle(): Promise<void> {
    this.stop();
    await Promise.race([Promise.all(this.pending), new Promise((resolve) => setTimeout(resolve, NARRATION_SETTLE_MS))]);
  }

  private report(update: VoiceUpdate): void {
    this.current = update;
    if (update.phase === 'error')
      window.clickflow.capture.narration({ level: 0, speaking: false, reason: update.reason });
    for (const listener of this.listeners) listener(update);
  }

  private settled(): void {
    if (this.live || this.pending.size > 1) return;
    if (this.lost) {
      this.lost = false;
      this.report({ phase: 'error', reason: 'stream-ended' });
      return;
    }
    if (this.current.phase !== 'transcribing') return;
    const unscored = this.narrated === 0 && this.unscored;
    this.report({ phase: 'idle', narrated: this.narrated, ...(unscored ? { unscored: true } : {}) });
  }

  private async undescribed(stepId: string): Promise<void> {
    await clearStepAiPending(stepId);
    window.clickflow.capture.described(stepId, null, null);
  }

  private track(work: () => Promise<void>): void {
    const running = work()
      .catch((error) => logger.error('voice: narration could not be applied', error))
      .finally(() => this.pending.delete(running));
    this.pending.add(running);
  }

  private async open(): Promise<MicRecorder | null> {
    const voice = await readVoiceSettings();
    if (!voice.enabled) return null;
    if (voice.blocker) {
      this.report({ phase: 'error', reason: voice.blocker });
      return null;
    }
    const mic = new MicRecorder(assetUrl('mic-frames.js'), {
      onEpoch: () => undefined,
      onLevel: (level, speaking) => window.clickflow.capture.narration({ level, speaking }),
      onStreamEnded: () => {
        this.lost = true;
        this.stop();
      },
    });
    try {
      await mic.start(voice.microphoneId);
      if (!this.live) {
        mic.release();
        return null;
      }
      this.mic = mic;
      this.report({ phase: 'recording' });
      window.clickflow.capture.narration({ level: 0, speaking: false });
      return mic;
    } catch (error) {
      mic.release();
      logger.warn('voice: narration could not start, recording without it', error);
      const reason = startFailureReason(error);
      this.report({ phase: 'error', reason });
      if (reason === 'permission-denied') await localStorage.set({ voiceEnabled: false });
      return null;
    }
  }

  private async transcribe(guideId: string, audio: VoiceRecording, marks: StepMark[]): Promise<string[]> {
    const settings = await readTranscriptionSettings();
    if (!canTranscribe(settings)) return [];
    const result = await narrateRecording(audio, marks, settings);
    if (hasUnscoredLines(result)) this.unscored = true;
    const updates = await applyNarrationResult(guideId, result);
    this.narrated += updates.length;
    for (const { stepId, description } of updates) {
      window.clickflow.capture.described(stepId, description, null, 'narration');
    }
    return updates.map((update) => update.stepId);
  }
}
