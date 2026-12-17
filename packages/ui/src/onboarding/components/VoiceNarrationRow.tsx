import { type AiChoice, KEY_PROVIDER_LABELS, SERVER } from '@clickflow/core/capture/ai/keys';
import type { VoiceProvider } from '@clickflow/core/capture/voice/transcribe';
import { i18n, localStorage } from '@clickflow/core/env';
import { Mic } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { ProviderKeyRow } from '../../ai/components/ProviderKeyRow';
import { type ProviderOption, ProviderSelect } from '../../ai/components/ProviderSelect';
import { useApiKeys } from '../../ai/hooks/use-api-keys';
import type { ValidateKey } from '../../ai/types';
import { Switch } from '../../common/components/Switch';
import { Input } from '../../components/ui/input';
import { MicrophonePicker } from '../../voice/components/MicrophonePicker';
import { TranscriptionModelField } from '../../voice/components/TranscriptionModelField';
import { LOCAL_WHISPER_URL } from '../../voice/lib/local-whisper-url';

interface VoiceNarrationRowProps {
  aiProvider: AiChoice;
  validate: ValidateKey;
  requestMicrophoneAccess: () => Promise<void>;
  microphoneAccess?: ReactNode;
  microphoneLocked?: boolean;
}

export function VoiceNarrationRow({
  aiProvider,
  validate,
  requestMicrophoneAccess,
  microphoneAccess,
  microphoneLocked = false,
}: VoiceNarrationRowProps) {
  const keys = useApiKeys({ reloadOnFocus: true });
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<VoiceProvider>('openai');
  const [microphoneId, setMicrophoneId] = useState('');
  const [serverUrl, setServerUrl] = useState(LOCAL_WHISPER_URL);
  const [serverModel, setServerModel] = useState('medium');
  const sharesKey = aiProvider === 'openai';
  const serverReady = Boolean(serverUrl.trim());
  const options: ProviderOption<VoiceProvider>[] = [
    { value: 'openai', label: KEY_PROVIDER_LABELS.openai, logo: 'openai', available: true },
    { value: 'groq', label: KEY_PROVIDER_LABELS.groq, logo: 'groq', available: true },
    { value: SERVER, label: i18n.t('settings.ownServer'), logo: SERVER, available: serverReady },
  ];

  useEffect(() => {
    void localStorage
      .get(['voiceEnabled', 'voiceProvider', 'voiceMicrophoneId', 'voiceServerModel', 'voiceServerUrl'])
      .then((stored) => {
        setEnabled(stored.voiceEnabled === true);
        if (stored.voiceProvider === 'openai' || stored.voiceProvider === 'groq' || stored.voiceProvider === SERVER) {
          setProvider(stored.voiceProvider);
        }
        if (typeof stored.voiceMicrophoneId === 'string') setMicrophoneId(stored.voiceMicrophoneId);
        if (typeof stored.voiceServerUrl === 'string' && stored.voiceServerUrl.trim()) {
          setServerUrl(stored.voiceServerUrl);
        }
        if (typeof stored.voiceServerModel === 'string' && stored.voiceServerModel.trim()) {
          setServerModel(stored.voiceServerModel);
        }
      });
  }, []);

  const choose = (next: VoiceProvider) => {
    setProvider(next);
    void localStorage.set({ voiceProvider: next });
  };

  const toggle = (on: boolean) => {
    setEnabled(on);
    void localStorage.set({ voiceEnabled: on });
    if (on) void localStorage.set({ voiceProvider: provider });
  };

  return (
    <div className="flex w-full flex-col gap-2.5 rounded-xl border border-lavender/60 px-3 py-2.5">
      <div className="flex items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-secondary text-foreground">
          <Mic size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-foreground">{i18n.t('onboarding.voiceToggleTitle')}</p>
          <p className="text-[11.5px] leading-snug text-muted-foreground">{i18n.t('onboarding.voiceToggleHint')}</p>
        </div>
        <Switch checked={enabled} label={i18n.t('onboarding.voiceToggleTitle')} onChange={toggle} />
      </div>
      {enabled && (
        <>
          <div className="flex flex-col gap-2">
            {provider !== SERVER && !(provider === 'openai' && sharesKey) && (
              <p className="text-[11.5px] text-muted-foreground">{i18n.t('onboarding.voiceNeedsKey')}</p>
            )}
            <ProviderSelect
              value={provider}
              onChange={choose}
              options={options}
              triggerClassName="h-10 w-full rounded-[9px] px-3 text-[12.5px]"
            />
            {provider === SERVER ? (
              <>
                {!serverReady && <p className="text-[11.5px] text-muted-foreground">{i18n.t('settings.noServer')}</p>}
                <Input
                  value={serverUrl}
                  onChange={(e) => {
                    setServerUrl(e.target.value);
                    void localStorage.set({ voiceProvider: SERVER, voiceServerUrl: e.target.value });
                  }}
                  placeholder={LOCAL_WHISPER_URL}
                  aria-label={i18n.t('settings.voiceServerUrl')}
                  className="h-10 rounded-[9px] px-3 text-[12.5px]"
                />
                <p className="text-[11.5px] text-muted-foreground">{i18n.t('settings.voiceServerHint')}</p>
                <TranscriptionModelField
                  value={serverModel}
                  onChange={(next) => {
                    setServerModel(next);
                    void localStorage.set({ voiceProvider: SERVER, voiceServerModel: next });
                  }}
                  inputClassName="h-10 rounded-[9px] px-3 text-[12.5px]"
                />
              </>
            ) : provider === 'openai' && sharesKey ? null : (
              <ProviderKeyRow
                key={provider}
                bare
                provider={provider}
                value={keys.keys[provider] ?? ''}
                onChange={(next) => keys.setKey(provider, next)}
                validate={validate}
              />
            )}
          </div>
          {microphoneAccess}
          <MicrophonePicker
            live
            disabled={microphoneLocked}
            value={microphoneId}
            onChange={(id) => {
              setMicrophoneId(id);
              void localStorage.set({ voiceMicrophoneId: id });
            }}
            onRequestAccess={requestMicrophoneAccess}
            triggerClassName="h-10 px-3 text-[12.5px]"
          />
        </>
      )}
    </div>
  );
}
