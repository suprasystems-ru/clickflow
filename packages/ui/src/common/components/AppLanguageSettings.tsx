import { i18n, localStorage } from '@clickflow/core/env';
import { Languages } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { relocalise } from '../../env';
import { SettingsCard } from './SettingsCard';

const UI_LANGUAGES = [
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
  { code: 'zh-CN', label: '简体中文' },
];

export function AppLanguageSettings() {
  const [chosen, setChosen] = useState('system');

  useEffect(() => {
    localStorage.get(['appLanguage']).then(({ appLanguage }) => {
      if (typeof appLanguage === 'string') setChosen(appLanguage);
    });
  }, []);

  const change = async (next: string) => {
    setChosen(next);
    await localStorage.set({ appLanguage: next });
    relocalise.run();
  };

  return (
    <SettingsCard
      icon={Languages}
      title={i18n.t('desktop.cardLanguage')}
      hint={i18n.t('desktop.appLanguageHint')}
      action={
        <Select value={chosen} onValueChange={change}>
          <SelectTrigger aria-label={i18n.t('desktop.appLanguage')} className="h-8 w-[160px] shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="system">{i18n.t('desktop.languageSystem')}</SelectItem>
            {UI_LANGUAGES.map((language) => (
              <SelectItem key={language.code} value={language.code}>
                {language.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}
