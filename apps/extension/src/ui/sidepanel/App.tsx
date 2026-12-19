import { isLive } from '@clickflow/core/capture/is-live';
import { logger } from '@clickflow/core/logger';
import { Button, ClickFlowLogo, Input, TooltipProvider, VoiceNotice } from '@clickflow/ui';
import { AlertCircle, Folder, Globe, LayoutDashboard, Loader2, Play, Search, Settings, Video } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { browser } from '#imports';
import { isRecordableUrl } from '@/capture/recordable-tabs';
import { startRecordingInTab } from '@/capture/start-recording-in-tab';
import type { CaptureInsert } from '@/core/capture/capture-insert';
import { continueInsert } from '@/core/capture/continue-recording';
import { CaptureState, type PauseReason } from '@/core/capture/machine';
import type { GuideMeSession } from '@/core/guideme/session';
import { SESSION_KEY } from '@/core/guideme/session';
import { getGuide, getTranscripts } from '@/core/guides/service';
import { closeSidebar } from '@/lib/browser-api/close-sidebar';
import { createTab } from '@/lib/browser-api/create-tab';
import { getActiveTab } from '@/lib/browser-api/get-active-tab';
import { getExtensionURL } from '@/lib/browser-api/get-extension-url';
import { localStorage } from '@/lib/browser-api/local-storage';
import { requestHostPermissions } from '@/lib/browser-api/request-host-permissions';
import { i18n } from '@/lib/i18n';
import { sendMessage } from '@/lib/messaging';
import { getVoiceStatus } from '@/lib/offscreen/get-voice-status';
import { openGuideInFullview } from '@/lib/open-guide-in-fullview';
import { connectToBackground } from '@/lib/port/connect-to-background';
import type { PanelAiUpdate, PanelVoiceUpdate } from '@/lib/port/types';
import { checkWhisperHealth } from '@/lib/whisper-service/check-whisper-health';
import { exportAllGuideAssetsToDisk } from '@/lib/whisper-service/export-all-guide-assets-to-disk';
import { launchWhisperNative } from '@/lib/whisper-service/launch-whisper-native';
import { openRecordingsFolder } from '@/lib/whisper-service/open-recordings-folder';
import type { WhisperHealth } from '@/lib/whisper-service/whisper-health';
import { CaptureTabDialog } from '@/ui/shared/components/CaptureTabDialog';
import { SettingsView } from '@/ui/shared/SettingsView';
import { GuideEditor } from './GuideEditor';
import { GuideMeCompletion } from './GuideMeCompletion';
import { GuideMeView } from './GuideMeView';
import { LibraryView } from './LibraryView';
import { RecordingView } from './RecordingView';

type View =
  | { name: 'library' }
  | { name: 'editor'; guideId: string }
  | { name: 'recording'; guideId: string; timelineOriginMs?: number }
  | { name: 'settings' }
  | { name: 'guideme'; guideId: string }
  | { name: 'guideme-done'; guideId: string };

export function App() {
  const [isAlive, setIsAlive] = useState(false);
  const [view, setView] = useState<View>({ name: 'library' });
  const [search, setSearch] = useState('');
  const [activeUrl, setActiveUrl] = useState<string>();
  const [voice, setVoice] = useState<PanelVoiceUpdate>({ type: 'VOICE_UPDATE', phase: 'idle' });
  const [aiFailure, setAiFailure] = useState<PanelAiUpdate | null>(null);
  const [voiceStarted, setVoiceStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [pauseReason, setPauseReason] = useState<PauseReason | null>(null);
  const [whisperStatus, setWhisperStatus] = useState<WhisperHealth>({ status: 'offline' });
  const [isLaunchingWhisper, setIsLaunchingWhisper] = useState(false);
  const [pendingCapture, setPendingCapture] = useState<{ insert?: CaptureInsert } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const health = await checkWhisperHealth();
      setWhisperStatus(health);
      if (health.status === 'healthy') {
        setIsLaunchingWhisper(false);
      }
      timer = setTimeout(poll, isLaunchingWhisper ? 1000 : 3000);
    };
    void poll();
    return () => clearTimeout(timer);
  }, [isLaunchingWhisper]);

  const handleStartWhisper = useCallback(async () => {
    setIsLaunchingWhisper(true);
    await launchWhisperNative();
    const health = await checkWhisperHealth();
    if (health.status === 'healthy') {
      setWhisperStatus(health);
      setIsLaunchingWhisper(false);
    }
  }, []);

  useEffect(() => {
    let wasLive = false;
    const disconnect = connectToBackground({
      onConnect: () => {
        setIsAlive(true);
        if (import.meta.env.BROWSER === 'firefox') return;
        getVoiceStatus()
          .then((status) => {
            if (!status?.transcribing) return;
            setVoiceStarted(true);
            setVoice({ type: 'VOICE_UPDATE', phase: 'transcribing' });
          })
          .catch(() => undefined);
      },
      onDisconnect: () => setIsAlive(false),
      onStateUpdate: (update) => {
        const live = isLive(update.state);
        const isPaused = update.state === CaptureState.PAUSED;
        setPaused(isPaused);
        setPauseReason(isPaused ? (update.pauseReason ?? null) : null);
        if (live && !wasLive) setAiFailure(null);
        if (!live && wasLive) setView((prev) => (prev.name === 'recording' ? { name: 'library' } : prev));
        wasLive = live;
        if (live) {
          const guideId = update.currentGuideId;
          if (guideId) {
            setView((prev) =>
              prev.name === 'recording'
                ? prev
                : { name: 'recording', guideId, timelineOriginMs: update.timelineOriginMs },
            );
          }
        }
      },
      onVoiceUpdate: (update) => {
        if (update.phase !== 'idle') setVoiceStarted(true);
        setVoice(update);
      },
      onAiUpdate: setAiFailure,
    });

    return disconnect;
  }, []);

  useEffect(() => {
    browser.storage.local.get([SESSION_KEY]).then((data: Record<string, unknown>) => {
      const session = data[SESSION_KEY] as GuideMeSession | null;
      if (session?.active) {
        setView({ name: 'guideme', guideId: session.guideId });
      }
    });

    const handler = (changes: Record<string, { newValue?: unknown }>) => {
      if (!changes[SESSION_KEY]) return;
      const session = changes[SESSION_KEY].newValue as GuideMeSession | null;
      if (session?.active) {
        setView({ name: 'guideme', guideId: session.guideId });
      }
    };

    browser.storage.local.onChanged.addListener(handler);
    return () => browser.storage.local.onChanged.removeListener(handler);
  }, []);

  useEffect(() => {
    const refresh = () => getActiveTab().then((tab) => setActiveUrl(tab?.url || tab?.pendingUrl || ''));
    refresh();
    browser.tabs.onActivated.addListener(refresh);
    browser.tabs.onUpdated.addListener(refresh);
    return () => {
      browser.tabs.onActivated.removeListener(refresh);
      browser.tabs.onUpdated.removeListener(refresh);
    };
  }, []);

  const startRecording = useCallback(async (insert?: CaptureInsert) => {
    const permissionsPromise = requestHostPermissions();
    const granted = await permissionsPromise;
    if (!granted) {
      logger.warn('Host permissions not granted, cannot start recording');
      return;
    }
    const tab = await getActiveTab();
    const url = tab?.url || tab?.pendingUrl || '';
    if (!isRecordableUrl(url)) {
      logger.warn('Active tab can no longer be recorded');
      return;
    }

    try {
      const res = await sendMessage('startRecording', {
        url,
        ...(insert && {
          insertTargetGuideId: insert.insertTargetGuideId,
          insertAtIndex: insert.insertAtIndex,
          timelineAnchorMs: insert.timelineAnchorMs,
          timelineOriginMs: insert.timelineOriginMs,
        }),
      });
      if (res.guideId) {
        setView({ name: 'recording', guideId: res.guideId, timelineOriginMs: res.timelineOriginMs });
        const { recordingCard } = await localStorage.get(['recordingCard']);
        if (recordingCard === true) closeSidebar();
      }
    } catch (err) {
      logger.error(' START_RECORDING error', err);
    }
  }, []);

  const handleStartRecording = useCallback(() => startRecording(), [startRecording]);

  const handleContinueGuide = useCallback(async (guideId: string) => {
    const data = await getGuide(guideId);
    if (!data) return;
    const insert = continueInsert(data.guide, data.steps, await getTranscripts(guideId));
    setPendingCapture({ insert });
  }, []);

  const handleStopRecording = useCallback(async () => {
    try {
      const res = await sendMessage('stopRecording', undefined);
      if (res.success) {
        if (res.guideId) {
          setView({ name: 'editor', guideId: res.guideId });
          void exportAllGuideAssetsToDisk(res.guideId);
          await openGuideInFullview(res.guideId);
        } else {
          setView({ name: 'library' });
        }
      }
    } catch (err) {
      logger.error(' STOP_RECORDING error', err);
    }
  }, []);

  const handleDiscardRecording = useCallback(async () => {
    try {
      await sendMessage('discardRecording', undefined);
      setView({ name: 'library' });
    } catch (err) {
      logger.error(' DISCARD_RECORDING error', err);
    }
  }, []);

  function renderView() {
    if (view.name === 'recording') {
      return (
        <RecordingView
          guideId={view.guideId}
          timelineOriginMs={view.timelineOriginMs}
          onStop={handleStopRecording}
          onDiscard={handleDiscardRecording}
          voice={voice}
          aiFailure={aiFailure}
          paused={paused}
          pauseReason={pauseReason}
        />
      );
    }

    if (view.name === 'guideme') {
      return (
        <GuideMeView
          guideId={view.guideId}
          onExit={() => {
            sendMessage('guideMeCancel', undefined).catch(() => {});
            setView({ name: 'library' });
          }}
          onComplete={(id) => setView({ name: 'guideme-done', guideId: id })}
        />
      );
    }

    if (view.name === 'guideme-done') {
      return (
        <GuideMeCompletion
          guideId={view.guideId}
          onDone={() => setView({ name: 'library' })}
          onRunAgain={async (id) => {
            await sendMessage('startGuideMe', { guideId: id });
            setView({ name: 'guideme', guideId: id });
          }}
        />
      );
    }

    if (view.name === 'editor') {
      return (
        <GuideEditor
          guideId={view.guideId}
          onBack={() => setView({ name: 'library' })}
          onGuideMe={(id) => setView({ name: 'guideme', guideId: id })}
          onContinue={(id) => void handleContinueGuide(id)}
        />
      );
    }

    if (view.name === 'settings') {
      return <SettingsView onBack={() => setView({ name: 'library' })} />;
    }

    return (
      <div className="min-h-screen bg-card flex flex-col">
        <div className="px-6 pt-6 pb-7 border-b border-border">
          <div className="flex items-center justify-between mb-5">
            <ClickFlowLogo height={36} />
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${isAlive ? 'bg-success' : 'bg-muted-foreground/40'}`}
                  aria-hidden="true"
                />
                {isAlive ? i18n.t('sidepanel.connected') : i18n.t('sidepanel.connecting')}
              </span>
              <button
                onClick={() => void createTab({ url: getExtensionURL('/fullview.html') })}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-accent hover:bg-secondary transition-colors"
                title="Открыть дашборд в новой вкладке"
                aria-label="Открыть дашборд"
              >
                <LayoutDashboard size={15} />
              </button>
              <button
                onClick={() => void openRecordingsFolder()}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-accent hover:bg-secondary transition-colors"
                title="Папка с записями (D:\ClickFlow\recordings)"
                aria-label="Папка с записями"
              >
                <Folder size={15} />
              </button>
              <button
                onClick={() => setView({ name: 'settings' })}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-accent hover:bg-secondary transition-colors"
              >
                <Settings size={15} />
              </button>
            </div>
          </div>

          <div className="text-center mb-5">
            <h3 className="text-base font-medium text-foreground">{i18n.t('sidepanel.heroTitle')}</h3>
            <p className="text-xs mt-1 text-muted-foreground">{i18n.t('sidepanel.heroSubtitle')}</p>
          </div>

          <div className="mb-4">
            {whisperStatus.status !== 'healthy' ? (
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-center mb-3">
                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-destructive mb-1">
                  <AlertCircle size={14} className="shrink-0" />
                  {i18n.t('capture.startWhisperFirst')}
                </div>
                <p className="text-[11px] text-muted-foreground mb-2.5 leading-snug">
                  {i18n.t('capture.startWhisperHint')}
                </p>
                <Button
                  onClick={handleStartWhisper}
                  disabled={isLaunchingWhisper}
                  variant="outline"
                  className="w-full h-8 text-xs font-semibold gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
                >
                  {isLaunchingWhisper ? (
                    <>
                      <Loader2 size={13} className="animate-spin shrink-0" />
                      {i18n.t('capture.launchingWhisper')}
                    </>
                  ) : (
                    <>
                      <Play size={13} className="fill-current shrink-0" />
                      {i18n.t('capture.launchWhisper')}
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 py-1.5 px-3 rounded-lg bg-success/10 border border-success/20 text-[11px] font-semibold text-success mb-3">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
                  {i18n.t('capture.whisperReady')}
                </span>
                <div className="flex items-center rounded border border-success/30 overflow-hidden text-[10px] font-mono">
                  <span className="px-1.5 py-0.5 text-success/80">medium</span>
                </div>
              </div>
            )}

            {isRecordableUrl(activeUrl) ? (
              <Button
                onClick={handleStartRecording}
                disabled={!isAlive || whisperStatus.status !== 'healthy'}
                className="w-full py-3 px-4 h-auto rounded-lg font-semibold text-sm hover:-translate-y-px shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                title={whisperStatus.status !== 'healthy' ? i18n.t('capture.startWhisperFirst') : undefined}
              >
                <Video size={18} />
                {i18n.t('capture.startCapture')}
              </Button>
            ) : (
              <p className="flex items-center justify-center gap-1.5 rounded-lg border border-border py-2.5 text-xs font-medium text-muted-foreground">
                <Globe size={14} className="shrink-0 text-accent" />
                {i18n.t('sidepanel.notRecordable')}
              </p>
            )}
          </div>
        </div>

        <div className="flex-1 px-5 pt-5">
          <div className="relative mb-5">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-purple" />
            <Input
              type="text"
              placeholder={i18n.t('sidepanel.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-3 rounded-xl border-border bg-search-field !text-[13px]"
            />
          </div>

          <p className="text-[11px] font-semibold uppercase tracking-wider mb-2.5 text-muted-foreground">
            {i18n.t('sidepanel.recentLabel')}
          </p>

          <LibraryView
            onOpen={(guideId) => setView({ name: 'editor', guideId })}
            onContinue={handleContinueGuide}
            isAlive={isAlive}
            searchQuery={search}
          />
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider>
      {renderView()}
      <CaptureTabDialog
        open={pendingCapture !== null}
        inserting={pendingCapture?.insert !== undefined}
        onCancel={() => setPendingCapture(null)}
        onStart={(tabId) => {
          const target = pendingCapture;
          setPendingCapture(null);
          if (target) void startRecordingInTab(tabId, target.insert);
        }}
      />
      {import.meta.env.BROWSER !== 'firefox' && view.name !== 'recording' && (
        <VoiceNotice
          update={voice}
          seenLive={voiceStarted}
          onOpenSettings={() => setView({ name: 'settings' })}
          placement="bottom"
        />
      )}
    </TooltipProvider>
  );
}
