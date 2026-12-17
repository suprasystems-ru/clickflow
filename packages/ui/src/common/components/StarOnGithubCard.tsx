import { i18n } from '@clickflow/core/env';
import { ExternalLink, Star } from 'lucide-react';
import { tabs } from '../../env';
import { CLICKFLOW_REPOSITORY_URL } from '../lib/repository-url';
import { SettingsCard } from './SettingsCard';

export function StarOnGithubCard() {
  return (
    <SettingsCard
      icon={Star}
      title={i18n.t('settings.starCtaTitle')}
      hint={i18n.t('settings.starCtaMessage')}
      action={
        <button
          type="button"
          onClick={() => void tabs.create(CLICKFLOW_REPOSITORY_URL)}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-semibold text-foreground transition-colors hover:border-accent hover:text-accent"
        >
          <ExternalLink size={12} />
          {i18n.t('settings.starOnGithub')}
        </button>
      }
    />
  );
}
