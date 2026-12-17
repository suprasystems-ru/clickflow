import { finishGuide } from '@clickflow/core/capture/ai/finish-guide';
import { mergeRecording } from '@clickflow/core/capture/ai/merge-recording';
import { CaptureState } from '@clickflow/core/capture/machine';
import { i18n, localStorage } from '@clickflow/core/env';
import { getMostCommonApp } from '@clickflow/core/guides/most-common-app';
import {
  allScreenshotIds,
  deleteStep,
  getStepsForGuide,
  permanentlyDeleteGuide,
  softDeleteGuide,
} from '@clickflow/core/guides/service';
import { DesktopCaptureSink } from './capture-sink';
import { desktopNarration as narration } from './desktop-narration';

const sink = new DesktopCaptureSink(narration);

allScreenshotIds().then((ids) => window.clickflow.screenshots.sweep(ids));

window.clickflow.onRequest('clickflow:capture:createGuide', (payload) => sink.createGuide(payload));
window.clickflow.onRequest('clickflow:capture:captureStep', (payload) => sink.captureStep(payload));

window.clickflow.capture.onStateUpdate(
  async ({ command, state, currentGuideId, narrationWasLive, timelineShiftMs }) => {
    if (command === 'narration:start' || command === 'narration:stop') {
      await localStorage.set({ voiceEnabled: command === 'narration:start' });
    }
    if (!currentGuideId) return;
    const recording = state === CaptureState.RECORDING;
    if (
      command === 'start' ||
      (command === 'resume' && narrationWasLive) ||
      (command === 'narration:start' && recording)
    ) {
      narration.start(currentGuideId, timelineShiftMs);
    } else if (command === 'pause') narration.stop();
    else if (command === 'narration:stop') narration.turnOff();
  },
);

window.clickflow.onRequest('clickflow:capture:deleteStep', async (payload) => {
  const { guideId, stepId } = payload;
  await deleteStep(guideId, stepId);
  return true;
});

async function appTitle(guideId: string): Promise<string> {
  const app = getMostCommonApp(await getStepsForGuide(guideId))?.name;
  return app ? i18n.t('desktop.guideInApp', [app]) : i18n.t('guide.newGuide');
}

window.clickflow.onRequest('clickflow:capture:finishGuide', async (payload) => {
  await finishGuide(payload, { fallbackTitle: appTitle, settleNarration: () => narration.settle() });
  return true;
});

window.clickflow.onRequest('clickflow:capture:discardRecording', async (payload) => {
  const { guideId, staging } = payload;
  narration.turnOff();
  if (staging) await permanentlyDeleteGuide(guideId);
  else await softDeleteGuide(guideId);
  return true;
});

window.clickflow.onRequest('clickflow:capture:mergeGuideInto', async (payload) => {
  const { guideId, insertTargetGuideId, insertAtIndex } = payload;
  await mergeRecording(guideId, { insertTargetGuideId, insertAtIndex }, () => narration.settle());
  return true;
});

window.clickflow.onRequest('clickflow:check:cleanup', async (payload) => {
  for (const id of payload) await permanentlyDeleteGuide(id);
  return true;
});
