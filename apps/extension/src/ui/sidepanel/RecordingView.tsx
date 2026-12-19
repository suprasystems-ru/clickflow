import { formatOffset, formatStepTimestamp } from '@clickflow/core/guides/transcript';
import {
  ClickFlowLogo,
  FinishButton,
  RecordingIconButton,
  ScreenshotView,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@clickflow/ui';
import { Camera, EyeOff, Folder, Loader2, Mic, Pause, Play, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from '#imports';
import type { PauseReason } from '@/core/capture/machine';
import { deleteStep, getGuide, getScreenshotsForSteps, getStepsForGuide } from '@/core/guides/service';
import type { Screenshot, Step } from '@/core/guides/types';
import { getActiveTab } from '@/lib/browser-api/get-active-tab';
import { localStorage } from '@/lib/browser-api/local-storage';
import { i18n } from '@/lib/i18n';
import { sendMessage } from '@/lib/messaging';
import { getVoiceStatus } from '@/lib/offscreen/get-voice-status';
import type { PanelAiUpdate, PanelVoiceUpdate } from '@/lib/port/types';
import { isVoiceMessageFor } from '@/lib/voice/is-voice-message-for';
import {
  VOICE_SIDEPANEL_TARGET,
  type VoiceLevelEvent,
  type VoiceLiveSegmentEvent,
  VoiceMessage,
} from '@/lib/voice/voice-message';
import { checkWhisperHealth } from '@/lib/whisper-service/check-whisper-health';
import { launchWhisperNative } from '@/lib/whisper-service/launch-whisper-native';
import { openRecordingsFolder } from '@/lib/whisper-service/open-recordings-folder';
import type { WhisperHealth } from '@/lib/whisper-service/whisper-health';
import { MicToggle } from './MicToggle';
import { VoiceStatus } from './VoiceStatus';

interface RecordingViewProps {
  guideId: string;
  timelineOriginMs?: number;
  onStop: () => void;
  onDiscard: () => void;
  voice: PanelVoiceUpdate;
  aiFailure: PanelAiUpdate | null;
  paused: boolean;
  pauseReason: PauseReason | null;
}

interface LiveStep {
  step: Step;
  screenshot?: Screenshot;
}

export function RecordingView({
  guideId,
  timelineOriginMs,
  onStop,
  onDiscard,
  voice,
  paused,
  pauseReason,
}: RecordingViewProps) {
  const [steps, setSteps] = useState<LiveStep[]>([]);
  const [siteUrl, setSiteUrl] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [liveTranscripts, setLiveTranscripts] = useState<
    Array<{ text: string; start: number; end: number; epochMs: number | null }>
  >([]);
  const [audioEpochMs, setAudioEpochMs] = useState<number | null>(null);
  const [guideCreatedAt, setGuideCreatedAt] = useState<number | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [whisperHealth, setWhisperHealth] = useState<WhisperHealth | null>(null);
  const [, setTick] = useState(0);
  const bottomScreenshotsRef = useRef<HTMLDivElement>(null);
  const bottomTranscriptRef = useRef<HTMLDivElement>(null);
  const screenshotsCache = useRef<Map<string, Screenshot>>(new Map());
  const lastSignature = useRef<string>('');

  useEffect(() => {
    let active = true;
    const check = async () => {
      const h = await checkWhisperHealth();
      if (!active) return;
      setWhisperHealth(h);
    };
    void check();
    const interval = setInterval(check, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let speakingTimer: ReturnType<typeof setTimeout> | undefined;

    const handleSegment = (text: string, start: number, end: number, epochMs: number | null) => {
      setLiveTranscripts((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.text === text && Math.abs(last.start - start) < 0.5 && last.epochMs === epochMs) return prev;
        return [...prev, { text, start, end, epochMs }];
      });
    };

    const handleSpeaking = () => {
      setIsSpeaking(true);
      clearTimeout(speakingTimer);
      speakingTimer = setTimeout(() => setIsSpeaking(false), 900);
    };

    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('smartguide-live-speech') : null;
    if (bc) {
      bc.onmessage = (event) => {
        const d = event.data;
        if (d?.type === 'LIVE_SEGMENT' && d.text) {
          handleSegment(d.text, d.start ?? 0, d.end ?? 0, d.epochMs ?? null);
        } else if (d?.type === 'SPEAKING') {
          handleSpeaking();
        }
      };
    }

    const listener = (message: unknown) => {
      if (!isVoiceMessageFor(VOICE_SIDEPANEL_TARGET, message)) return;
      const msg = message as { type: string };
      if (msg.type === VoiceMessage.VOICE_LIVE_SEGMENT) {
        const event = message as VoiceLiveSegmentEvent;
        handleSegment(event.text, event.start, event.end, event.epochMs ?? null);
      } else if (msg.type === VoiceMessage.VOICE_LEVEL) {
        const levelEvent = message as VoiceLevelEvent;
        if (levelEvent.speaking) {
          handleSpeaking();
        }
      }
    };

    browser.runtime.onMessage.addListener(listener);
    return () => {
      bc?.close();
      browser.runtime.onMessage.removeListener(listener);
      clearTimeout(speakingTimer);
    };
  }, []);

  useEffect(() => {
    if (liveTranscripts.length > 0) bottomTranscriptRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [liveTranscripts.length]);

  useEffect(() => {
    let active = true;
    getGuide(guideId)
      .then((result) => {
        if (active) setGuideCreatedAt(result?.guide.createdAt ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [guideId]);

  useEffect(() => {
    if (voice.phase !== 'recording') return;
    let active = true;
    const poll = () => {
      getVoiceStatus()
        .then((status) => {
          if (active && typeof status?.audioEpochMs === 'number') setAudioEpochMs(status.audioEpochMs);
        })
        .catch(() => undefined);
    };
    void poll();
    const interval = setInterval(poll, 400);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [voice.phase]);

  const loadSteps = useCallback(async () => {
    const allSteps = await getStepsForGuide(guideId);
    const signature = allSteps.map((s) => `${s.id}:${s.screenshotId}:${s.description}:${s.aiPending}`).join('|');
    if (signature === lastSignature.current) {
      return;
    }
    lastSignature.current = signature;

    const missingIds = allSteps
      .map((s) => s.screenshotId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && !screenshotsCache.current.has(id));

    if (missingIds.length > 0) {
      const newScreenshots = await getScreenshotsForSteps(missingIds);
      for (const [id, screenshot] of newScreenshots.entries()) {
        if (screenshot.id) screenshotsCache.current.set(screenshot.id, screenshot);
        screenshotsCache.current.set(id, screenshot);
      }
    }

    setSteps(
      allSteps.map((step) => ({
        step,
        screenshot: step.screenshotId ? screenshotsCache.current.get(step.screenshotId) : undefined,
      })),
    );

    if (allSteps.length > 0 && !siteUrl) {
      setSiteUrl(allSteps[0]!.url || '');
    }
  }, [guideId, siteUrl]);

  useEffect(() => {
    loadSteps();
    const interval = setInterval(loadSteps, 800);
    return () => clearInterval(interval);
  }, [loadSteps]);

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (steps.length === 0) return;
    const scroll = () => bottomScreenshotsRef.current?.scrollIntoView({ behavior: 'smooth' });
    scroll();
  }, [steps.length]);

  useEffect(() => {
    getActiveTab().then((tab) => {
      if (tab?.url) setSiteUrl(tab.url);
    });
  }, []);

  useEffect(() => {
    if (import.meta.env.BROWSER === 'firefox') return;
    localStorage.get(['voiceEnabled']).then((stored) => setVoiceEnabled(stored.voiceEnabled !== false));
  }, []);

  const handleBlur = useCallback(async () => {
    await sendMessage('enterBlurMode', undefined);
  }, []);

  const handlePause = useCallback(async () => {
    await sendMessage('pauseCapture', undefined);
  }, []);

  const handleResume = useCallback(async () => {
    await sendMessage(pauseReason === 'blur' ? 'exitBlurMode' : 'resumeCapture', undefined);
  }, [pauseReason]);

  const handleDeleteStep = useCallback(
    async (stepId: string) => {
      await deleteStep(guideId, stepId);
      await loadSteps();
    },
    [guideId, loadSteps],
  );

  const firstStepTimestamp = steps[0]?.step.timestamp ?? 0;
  const timelineOrigin = timelineOriginMs ?? guideCreatedAt ?? audioEpochMs ?? firstStepTimestamp;

  return (
    <div className="flex flex-col h-screen bg-card select-none">
      {/* 1. ВЕРХНИЙ РАЗДЕЛ: Управление записью и Whisper */}
      <div className="shrink-0 border-b border-border p-3 bg-secondary/20">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${paused ? 'bg-accent' : 'bg-destructive animate-pulse'}`} />
            <span className="text-xs font-bold text-foreground">
              {paused
                ? i18n.t(pauseReason === 'blur' ? 'recording.capturePausedBlur' : 'recording.capturePaused')
                : `Запись активна (${steps.length} шагов)`}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => void openRecordingsFolder()}
                  className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                  title="Открыть папку с записями"
                >
                  <Folder size={14} />
                </button>
              </TooltipTrigger>
              <TooltipContent align="end">Папка на диске (D:\ClickFlow\recordings)</TooltipContent>
            </Tooltip>
            <RecordingIconButton label={i18n.t('recording.discard')} tone="danger" onClick={onDiscard}>
              <Trash2 size={14} />
            </RecordingIconButton>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <FinishButton onClick={onStop} />
          <RecordingIconButton
            label={i18n.t(paused ? 'recording.resumeCapture' : 'recording.pauseCapture')}
            tone={paused ? 'on' : 'default'}
            onClick={paused ? handleResume : handlePause}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
          </RecordingIconButton>
          {import.meta.env.BROWSER !== 'firefox' && (
            <div
              onClick={() => {
                if (whisperHealth?.status === 'offline') void launchWhisperNative();
              }}
              title={
                whisperHealth?.status === 'healthy'
                  ? `Whisper онлайн (${whisperHealth.device ?? 'CUDA'})`
                  : 'Whisper не отвечает (кликните для запуска)'
              }
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-border bg-card text-[11px] font-semibold text-foreground cursor-pointer"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  whisperHealth?.status === 'healthy' ? 'bg-success animate-pulse' : 'bg-destructive animate-ping'
                }`}
              />
              <span>Whisper</span>
              <span className="px-1 py-0.5 rounded border border-border bg-secondary/40 text-[9px] font-mono text-muted-foreground">
                medium
              </span>
              <MicToggle
                enabled={voiceEnabled}
                live={voice.phase === 'recording'}
                paused={paused}
                onChange={setVoiceEnabled}
              />
            </div>
          )}
          <RecordingIconButton label={i18n.t('recording.smartBlur')} disabled={paused} onClick={handleBlur}>
            <EyeOff size={14} />
          </RecordingIconButton>
        </div>
      </div>

      {/* 2. СРЕДНИЙ РАЗДЕЛ: Поток скриншотов с таймкодами */}
      <div className="flex-1 flex flex-col min-h-0 border-b border-border">
        <div className="shrink-0 px-3 py-1.5 bg-secondary/40 border-b border-border flex items-center justify-between text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
          <span className="flex items-center gap-1.5">
            <Camera size={13} />
            Поток скриншотов ({steps.length})
          </span>
          <span className="text-[10px] font-mono text-muted-foreground/80">клики и обводы</span>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {steps.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-2 text-center text-muted-foreground py-8">
              <ClickFlowLogo height={30} />
              <p className="text-xs font-semibold text-foreground">{i18n.t('recording.readyTitle')}</p>
              <p className="text-[11px]">{i18n.t('recording.readySub')}</p>
            </div>
          ) : (
            steps.map((liveStep, idx) => {
              const clickTime = formatStepTimestamp(liveStep.step.timestamp, timelineOrigin);
              return (
                <div
                  key={liveStep.step.id}
                  className="rounded-lg border border-border bg-card p-2 shadow-xs group hover:border-accent/40 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold bg-primary text-primary-foreground">
                        {idx + 1}
                      </span>
                      <span className="text-[11px] font-mono font-semibold text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">
                        [{clickTime}]
                      </span>
                    </div>
                    <button
                      onClick={() => handleDeleteStep(liveStep.step.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-border hover:text-destructive transition-opacity"
                      title={i18n.t('recording.deleteStep')}
                    >
                      <X size={12} />
                    </button>
                  </div>

                  {liveStep.screenshot && (
                    <div className="mb-1.5 rounded overflow-hidden border border-border/50 max-h-36">
                      <ScreenshotView
                        screenshot={liveStep.screenshot}
                        alt={liveStep.step.description}
                        className="w-full object-cover"
                        crop
                        readOnly
                      />
                    </div>
                  )}

                  <p className="text-[12px] font-medium text-foreground line-clamp-2 leading-snug">
                    {liveStep.step.description}
                  </p>
                </div>
              );
            })
          )}
          <div ref={bottomScreenshotsRef} />
        </div>
      </div>

      {/* 3. НИЖНИЙ РАЗДЕЛ: Сырой поток транскрибации */}
      <div className="h-48 shrink-0 flex flex-col bg-secondary/15">
        <div className="shrink-0 px-3 py-1.5 bg-secondary/40 border-b border-border flex items-center justify-between text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
          <span className="flex items-center gap-1.5">
            <Mic
              size={13}
              className={
                isSpeaking ? 'text-destructive animate-pulse' : voice.phase === 'recording' ? 'text-success' : ''
              }
            />
            Сырой поток транскрибации ({liveTranscripts.length})
          </span>
          <span className="text-[10px] font-mono flex items-center gap-1.5">
            {isSpeaking ? (
              <span className="text-destructive font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-destructive animate-ping" />
                Говорит...
              </span>
            ) : voice.phase === 'recording' ? (
              <span className="text-success flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                Слушает
              </span>
            ) : voice.phase === 'transcribing' ? (
              <span className="text-accent flex items-center gap-1">
                <Loader2 size={10} className="animate-spin" />
                Обработка...
              </span>
            ) : (
              <span className="text-muted-foreground">Ожидание</span>
            )}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 text-[11px] font-mono leading-relaxed space-y-1.5">
          {import.meta.env.BROWSER !== 'firefox' && (
            <VoiceStatus update={voice} enabled={voiceEnabled} paused={paused} />
          )}

          {liveTranscripts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 text-center text-muted-foreground gap-1">
              {voice.phase === 'recording' ? (
                <>
                  <p className="text-xs font-semibold text-foreground">Микрофон активен</p>
                  <p className="text-[10px]">Говорите вслух — распознанный текст появится здесь</p>
                </>
              ) : (
                <p className="text-[10px]">Все произнесенные фразы будут транскрибироваться в реальном времени</p>
              )}
            </div>
          ) : (
            liveTranscripts.map((item) => {
              const atMs = item.epochMs !== null ? item.epochMs + item.start * 1000 : null;
              const startOffset = atMs !== null ? (atMs - timelineOrigin) / 1000 : item.start;
              return (
                <div
                  key={`${item.epochMs ?? 'live'}-${item.start}`}
                  className="p-1.5 rounded bg-card/60 border border-border/60 flex items-start gap-1.5"
                >
                  <span className="text-muted-foreground shrink-0 font-semibold text-[10px] bg-secondary px-1 py-0.5 rounded">
                    [{formatOffset(startOffset)}]
                  </span>
                  <span className="text-foreground break-words">{item.text}</span>
                </div>
              );
            })
          )}
          <div ref={bottomTranscriptRef} />
        </div>
      </div>
    </div>
  );
}
