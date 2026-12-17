import type { ClickFlowDesktopApi } from './preload/index';
import type { ClickFlowOverlayApi } from './preload/overlay';

declare global {
  interface ImportMetaEnv {
    readonly COMMAND?: string;
    readonly BROWSER?: string;
  }

  interface Window {
    clickflow: ClickFlowDesktopApi;
    clickflowOverlay: ClickFlowOverlayApi;
  }
}
