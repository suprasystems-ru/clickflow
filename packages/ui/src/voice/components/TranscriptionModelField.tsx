import { SERVER_MODEL } from '@clickflow/core/capture/voice/transcribe';
import { i18n } from '@clickflow/core/env';
import { Input } from '../../components/ui/input';

interface TranscriptionModelFieldProps {
  value: string;
  onChange: (value: string) => void;
  inputClassName: string;
}

export function TranscriptionModelField({ value, onChange, inputClassName }: TranscriptionModelFieldProps) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-foreground mb-1">
        {i18n.t('settings.transcriptionModel')}
      </label>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={SERVER_MODEL}
        aria-label={i18n.t('settings.transcriptionModel')}
        className={inputClassName}
      />
    </div>
  );
}
