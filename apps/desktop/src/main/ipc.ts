import type { CaptureStateUpdate } from '@clickflow/core/capture/capture-state-update';
import type { CaptureStepData } from '@clickflow/core/capture/sink';
import type { OverlayCommand } from './overlay';

export interface DesktopStateUpdate extends CaptureStateUpdate {
  command: OverlayCommand | null;
  narrationWasLive: boolean;
  timelineShiftMs: number;
}

export type DesktopCaptureStepData = CaptureStepData & {
  inputValue?: string;
  zoomLevel?: number;
  timelineShiftMs?: number;
};

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

export interface RendererRequests {
  'clickflow:capture:createGuide': [{ guideId?: string | null; staging?: boolean }, string];
  'clickflow:capture:captureStep': [DesktopCaptureStepData, { stepId: string; title: string; pending: boolean }];
  'clickflow:capture:deleteStep': [{ guideId: string; stepId: string }, boolean];
  'clickflow:capture:discardRecording': [{ guideId: string; staging: boolean }, boolean];
  'clickflow:capture:finishGuide': [string, boolean];
  'clickflow:capture:mergeGuideInto': [
    { guideId: string; insertTargetGuideId: string; insertAtIndex: number },
    boolean,
  ];
  'clickflow:check:cleanup': [string[], boolean];
  'clickflow:check:defaultLogo': [undefined, boolean];
  'clickflow:check:screenshotIds': [undefined, string[]];
  'clickflow:check:screenshotSrc': [string, string | null];
  'clickflow:check:steps': [string, string[] | null];
  'clickflow:check:title': [string, string | null];
  'clickflow:check:trashed': [string, boolean | null];
  'clickflow:check:verify': [string, CheckResult[]];
}

export type RendererRequest = keyof RendererRequests;
