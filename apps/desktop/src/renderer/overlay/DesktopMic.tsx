import { micToggleState } from '@clickflow/core/capture/voice/mic-toggle-state';
import { i18n } from '@clickflow/core/env';
import { MicButton } from '@clickflow/ui';
import { useVoiceSettings } from './use-voice-settings';

export function DesktopMic({ paused }: { paused: boolean }) {
  const voice = useVoiceSettings();
  const mic = micToggleState(voice.enabled, voice.blocker, paused);
  return (
    <MicButton
      id="mic"
      enabled={voice.enabled}
      locked={mic.locked}
      label={i18n.t(mic.labelKey)}
      onClick={() => window.clickflowOverlay.command(voice.enabled ? 'narration:stop' : 'narration:start')}
    />
  );
}
