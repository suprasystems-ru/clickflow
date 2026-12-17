import type { Rect } from '@clickflow/core/rect';
import { contextBridge, ipcRenderer } from 'electron';
import type { OverlayView } from '../main/overlay';

const api = {
  region: (): Promise<Rect> => ipcRenderer.invoke('clickflow:overlay:region'),
  view: (): Promise<OverlayView> => ipcRenderer.invoke('clickflow:overlay:view'),
  setRegion: (region: Rect): void => ipcRenderer.send('clickflow:overlay:setRegion', region),
  command: (command: string): void => ipcRenderer.send('clickflow:overlay:command', command),
  size: (width: number, height: number): void => ipcRenderer.send('clickflow:overlay:size', width, height),
  onUpdate: (handler: (view: OverlayView) => void): void => {
    ipcRenderer.on('clickflow:overlay:update', (_event, view: OverlayView) => handler(view));
  },
};

contextBridge.exposeInMainWorld('clickflowOverlay', api);

export type ClickFlowOverlayApi = typeof api;
