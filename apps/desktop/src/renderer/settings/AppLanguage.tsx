import { AI_LANGUAGES } from '@clickflow/core/capture/ai/prompts';
import { i18n, localStorage } from '@clickflow/core/env';
import { LanguageLabel, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@clickflow/ui';
import { useEffect, useState } from 'react';
import { REOPEN_SETTINGS } from './lib/reopen-settings';

export function AppLanguage() {
  const [chosen, setChosen] = useState('system');

  useEffect(() => {
    localStorage.get(['appLanguage']).then(({ appLanguage }) => appLanguage && setChosen(appLanguage));
  }, []);

  const change = async (next: string) => {
    setChosen(next);
    await localStorage.set({ appLanguage: next });
    sessionStorage.setItem(REOPEN_SETTINGS, 'general');
    window.clickflow.relocalise();
  };

  return (
    <Select value={chosen} onValueChange={change}>
      <SelectTrigger aria-label={i18n.t('desktop.appLanguage')} className="h-9 w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="system">{i18n.t('desktop.languageSystem')}</SelectItem>
        {AI_LANGUAGES.map((language) => (
          <SelectItem key={language.code} value={language.code}>
            <LanguageLabel language={language} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
