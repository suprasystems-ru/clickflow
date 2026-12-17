import type { AiFailureUpdate } from '@clickflow/core/capture/ai/errors';
import type { CaptureInsert } from '@clickflow/core/capture/capture-insert';
import type { CardNarration } from '@clickflow/core/capture/card-view';
import type { Rect } from '@clickflow/core/rect';
import { contextBridge, ipcRenderer } from 'electron';
import type { CaptureSettings } from '../main/capture/settings';
import type { DesktopStateUpdate, RendererRequest, RendererRequests } from '../main/ipc';
import type { CapturePermissions, MicrophoneAccess, PermissionKind } from '../main/permissions';

const api = {
  version: (): Promise<string> => ipcRenderer.invoke('clickflow:version'),
  capture: {
    region: (): Promise<Rect> => ipcRenderer.invoke('clickflow:capture:region'),
    edit: (insert?: CaptureInsert): Promise<void> => ipcRenderer.invoke('clickflow:capture:edit', insert),
    arm: (insert?: CaptureInsert): Promise<void> => ipcRenderer.invoke('clickflow:capture:arm', insert),
    described: (
      stepId: string,
      description: string | null,
      failure: AiFailureUpdate | null,
      source: 'ai' | 'narration' = 'ai',
    ): void => ipcRenderer.send('clickflow:capture:described', stepId, description, failure, source),
    narration: (narration: CardNarration | null): void => ipcRenderer.send('clickflow:capture:narration', narration),
    settings: {
      get: (): Promise<CaptureSettings> => ipcRenderer.invoke('clickflow:capture:settings:get'),
      set: (patch: Partial<CaptureSettings>): Promise<CaptureSettings> =>
        ipcRenderer.invoke('clickflow:capture:settings:set', patch),
    },
    onOpenSheet: (handler: () => void): void => {
      ipcRenderer.on('clickflow:capture:openSheet', () => handler());
    },
    getState: (): Promise<DesktopStateUpdate> => ipcRenderer.invoke('clickflow:capture:getState'),
    onStateUpdate: (handler: (update: DesktopStateUpdate) => void): void => {
      ipcRenderer.on('clickflow:capture:stateUpdate', (_event, update: DesktopStateUpdate) => handler(update));
    },
  },
  microphone: {
    get: (): Promise<MicrophoneAccess> => ipcRenderer.invoke('clickflow:microphone:get'),
    request: (): Promise<MicrophoneAccess> => ipcRenderer.invoke('clickflow:microphone:request'),
  },
  permissions: {
    get: (): Promise<CapturePermissions & { pending: boolean }> => ipcRenderer.invoke('clickflow:permissions:get'),
    request: (kind: PermissionKind): Promise<void> => ipcRenderer.invoke('clickflow:permissions:request', kind),
    continue: (): void => ipcRenderer.send('clickflow:permissions:continue'),
    cancel: (): void => ipcRenderer.send('clickflow:permissions:cancel'),
    restart: (): void => ipcRenderer.send('clickflow:permissions:restart'),
    onShow: (handler: () => void): void => {
      ipcRenderer.on('clickflow:permissions:show', () => handler());
    },
  },
  ai: {
    fetch: (request: unknown): Promise<unknown> => ipcRenderer.invoke('clickflow:ai:fetch', request),
    abort: (id: string): void => ipcRenderer.send('clickflow:ai:abort', id),
  },
  onRequest: <K extends RendererRequest>(
    channel: K,
    handler: (payload: RendererRequests[K][0]) => Promise<RendererRequests[K][1]> | RendererRequests[K][1],
  ): void => {
    ipcRenderer.on(channel, async (_event, replyChannel: string, payload: RendererRequests[K][0]) => {
      try {
        ipcRenderer.send(replyChannel, await handler(payload));
      } catch (error) {
        ipcRenderer.send(replyChannel, { error: error instanceof Error ? error.message : String(error) });
      }
    });
  },
  relocalise: (): void => ipcRenderer.send('clickflow:app:relocalise'),
  onOpen: (handler: (target: 'library' | 'capture' | 'settings') => void): void => {
    ipcRenderer.on('clickflow:app:open', (_event, target) => handler(target));
  },
  locale: (code: string): void => ipcRenderer.send('clickflow:app:locale', code),
  screenshots: {
    sweep: (keep: string[]): Promise<number> => ipcRenderer.invoke('clickflow:screenshots:sweep', keep),
  },
  openedFile: {
    take: (): Promise<{ name: string; bytes: Uint8Array } | null> => ipcRenderer.invoke('clickflow:app:takeOpenedFile'),
    onOpen: (handler: () => void): void => {
      ipcRenderer.on('clickflow:app:fileOpened', () => handler());
    },
  },
  openAtLogin: {
    get: (): Promise<boolean> => ipcRenderer.invoke('clickflow:openAtLogin:get'),
    set: (enabled: boolean): Promise<boolean> => ipcRenderer.invoke('clickflow:openAtLogin:set', enabled),
  },
};

contextBridge.exposeInMainWorld('clickflow', api);

export type ClickFlowDesktopApi = typeof api;
