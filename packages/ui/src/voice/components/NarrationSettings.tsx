import { localStorage } from '@clickflow/core/env';
import { Mic } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { SecretInput } from '../../ai/components/SecretInput';
import type { ApiKeysState } from '../../ai/hooks/use-api-keys';
import { SettingsCard } from '../../common/components/SettingsCard';
import { Input } from '../../components/ui/input';
import { MicrophonePicker } from './MicrophonePicker';

interface NarrationSettingsProps {
  keys: ApiKeysState;
  onOpenKeys?: () => void;
  onChange?: (patch: Record<string, unknown>) => void;
  onRequestAccess?: () => Promise<void>;
  access?: ReactNode;
  microphoneLocked?: boolean;
  liveMeter?: boolean;
}

const DEFAULT_DICTIONARY =
  'JSON, API, Chrome, Whisper, Native Messaging, RecordingView, TypeScript, Python, cmd.exe, WebSocket, DOCX, SmartGuide';

export function NarrationSettings({
  onChange,
  onRequestAccess,
  access,
  microphoneLocked = false,
  liveMeter = false,
}: NarrationSettingsProps) {
  const [microphoneId, setMicrophoneId] = useState('');
  const [serverModel, setServerModel] = useState('medium');
  const [serverUrl, setServerUrl] = useState('http://127.0.0.1:8787/v1');
  const [apiKey, setApiKey] = useState('');
  const [customDictionary, setCustomDictionary] = useState(DEFAULT_DICTIONARY);

  useEffect(() => {
    localStorage
      .get(['voiceMicrophoneId', 'voiceServerModel', 'voiceServerUrl', 'voiceApiKey', 'voiceCustomDictionary'] as never)
      .then((stored: Record<string, unknown>) => {
        setMicrophoneId(typeof stored.voiceMicrophoneId === 'string' ? stored.voiceMicrophoneId : '');
        setServerModel(
          typeof stored.voiceServerModel === 'string' && stored.voiceServerModel.trim()
            ? stored.voiceServerModel
            : 'medium',
        );
        setServerUrl(
          typeof stored.voiceServerUrl === 'string' && stored.voiceServerUrl.trim()
            ? stored.voiceServerUrl
            : 'http://127.0.0.1:8787/v1',
        );
        setApiKey(typeof stored.voiceApiKey === 'string' ? stored.voiceApiKey : '');
        setCustomDictionary(
          typeof stored.voiceCustomDictionary === 'string' ? stored.voiceCustomDictionary : DEFAULT_DICTIONARY,
        );
      });
  }, []);

  const save = (patch: Record<string, unknown>) => {
    void localStorage.set({ voiceProvider: 'server', ...patch } as never);
    onChange?.(patch);
  };

  return (
    <SettingsCard
      icon={Mic}
      title="Транскрибация голоса в текст"
      hint="Локальный Whisper или любой OpenAI-совместимый STT-сервер"
    >
      <div className="space-y-3">
        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">URL сервера STT</label>
          <Input
            value={serverUrl}
            onChange={(e) => {
              setServerUrl(e.target.value);
              save({ voiceServerUrl: e.target.value });
            }}
            placeholder="http://127.0.0.1:8787/v1"
            className="h-8 text-[13px] rounded-lg border-border"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">
            API-ключ STT (опционально для локального)
          </label>
          <SecretInput
            value={apiKey}
            onChange={(value) => {
              setApiKey(value);
              save({ voiceApiKey: value });
            }}
            placeholder="local-whisper"
            ariaLabel="API-ключ STT"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">Модель по умолчанию</label>
          <Input
            value={serverModel}
            onChange={(e) => {
              setServerModel(e.target.value);
              save({ voiceServerModel: e.target.value });
            }}
            placeholder="medium"
            className="h-8 text-[13px] rounded-lg border-border"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-foreground mb-1">
            Кастомный словарь (подсказка для Whisper)
          </label>
          <textarea
            value={customDictionary}
            onChange={(e) => {
              setCustomDictionary(e.target.value);
              save({ voiceCustomDictionary: e.target.value });
            }}
            rows={3}
            placeholder="JSON, API, Chrome, Whisper, RecordingView..."
            className="w-full rounded-lg border border-border bg-transparent px-3 py-2 text-[12px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-accent resize-y"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Термины, аббревиатуры и названия через запятую — подаются в Whisper при транскрибации.
          </p>
        </div>
      </div>

      {access}

      {onRequestAccess && (
        <MicrophonePicker
          live={liveMeter}
          disabled={microphoneLocked}
          value={microphoneId}
          onChange={(next) => {
            setMicrophoneId(next);
            save({ voiceMicrophoneId: next });
          }}
          onRequestAccess={onRequestAccess}
          triggerClassName="h-8"
        />
      )}
    </SettingsCard>
  );
}
