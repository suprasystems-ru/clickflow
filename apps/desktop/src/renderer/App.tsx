import type { CaptureInsert } from '@clickflow/core/capture/capture-insert';
import { i18n, localStorage } from '@clickflow/core/env';
import {
  AppFrame,
  GuidePage,
  LibraryContent,
  navigate,
  SearchModal,
  TooltipProvider,
  useFullview,
  useRoute,
  VoiceNotice,
} from '@clickflow/ui';
import { useCallback, useEffect, useState } from 'react';
import { CaptureSheet } from './CaptureSheet';
import { DesktopOnboarding } from './DesktopOnboarding';
import { GuideZoom } from './GuideZoom';
import { useNarrationUpdate } from './hooks/use-narration-update';
import { PermissionsDialog } from './PermissionsDialog';
import { REOPEN_SETTINGS } from './settings/lib/reopen-settings';
import { SettingsDialog } from './settings/SettingsDialog';

export function App() {
  const route = useRoute();
  const narration = useNarrationUpdate();
  const [settingsOpen, setSettingsOpen] = useState(() => sessionStorage.getItem(REOPEN_SETTINGS) !== null);
  const [settingsOnKeys, setSettingsOnKeys] = useState(false);
  const [sheet, setSheet] = useState<{ insert?: CaptureInsert } | null>(null);
  const [guideKey, setGuideKey] = useState(0);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [version, setVersion] = useState('');
  const setImportFile = useFullview((s) => s.setImportFile);

  useEffect(() => {
    const take = () =>
      void window.clickflow.openedFile.take().then((opened) => {
        if (!opened) return;
        setSettingsOpen(false);
        setSheet(null);
        navigate({ page: 'library', category: 'all' });
        setImportFile(new File([new Uint8Array(opened.bytes)], opened.name));
      });
    take();
    window.clickflow.openedFile.onOpen(take);
  }, [setImportFile]);

  useEffect(() => {
    void window.clickflow.version().then(setVersion);
    window.clickflow.permissions.onShow(() => setPermissionsOpen(true));
    window.clickflow.capture.onOpenSheet(() => setSheet({}));
    window.clickflow.onOpen((target) => {
      setSettingsOpen(target === 'settings');
      setSheet(target === 'capture' ? {} : null);
      if (target === 'library') navigate({ page: 'library', category: 'all' });
    });
    void window.clickflow.permissions.get().then((found) => found.pending && setPermissionsOpen(true));
  }, []);

  const closePermissions = useCallback((granted: boolean) => {
    setPermissionsOpen(false);
    if (granted) window.clickflow.permissions.continue();
    else window.clickflow.permissions.cancel();
  }, []);

  useEffect(() => {
    void localStorage.get(['onboardingCompleted']).then((stored) => setOnboarded(stored.onboardingCompleted === true));
  }, []);

  useEffect(() => {
    window.clickflow.capture.onStateUpdate(({ command, currentGuideId: id }) => {
      if (command !== 'stop' || !id) return;
      setSettingsOpen(false);
      setSheet(null);
      navigate({ page: 'guide', guideId: id });
      setGuideKey((n) => n + 1);
    });
  }, []);

  if (onboarded === null) return null;

  if (!onboarded) {
    return (
      <TooltipProvider>
        <DesktopOnboarding onFinish={() => setOnboarded(true)} />
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider>
      <AppFrame
        route={route}
        onStartCapture={() => setSheet({})}
        onSettings={() => setSettingsOpen(true)}
        version={version && i18n.t('desktop.version', [version])}
        guideActions={
          route.page === 'guide' ? (
            <GuideZoom guideId={route.guideId} onDone={() => setGuideKey((n) => n + 1)} />
          ) : undefined
        }
      >
        {route.page === 'guide' ? (
          <GuidePage
            key={guideKey}
            guideId={route.guideId}
            initialStepId={route.stepId}
            initialTool={route.tool}
            copied={route.copied}
            onCaptureMore={(insert) => setSheet({ insert })}
          />
        ) : (
          <main className="flex-1 flex flex-col py-8 px-6">
            <LibraryContent
              category={route.category === 'starred' || route.category === 'trash' ? route.category : 'all'}
              onContinueGuide={(insert) => setSheet({ insert })}
            />
          </main>
        )}
      </AppFrame>
      <SearchModal />
      <SettingsDialog
        open={settingsOpen}
        startOnKeys={settingsOnKeys}
        onOpenChange={(open) => {
          setSettingsOpen(open);
          if (!open) setSettingsOnKeys(false);
        }}
      />
      <VoiceNotice
        update={narration.update}
        seenLive={narration.seenLive}
        onOpenSettings={() => {
          setSettingsOnKeys(true);
          setSettingsOpen(true);
        }}
      />
      {sheet && <CaptureSheet insert={sheet.insert} onClose={() => setSheet(null)} />}
      <PermissionsDialog open={permissionsOpen} onClose={closePermissions} />
    </TooltipProvider>
  );
}
