import { showStartNotification } from '@clickflow/core/capture/start-notification';

export function intro(): void {
  void showStartNotification().then(() => window.clickflowOverlay.command('intro:done'));
}
