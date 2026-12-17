import { i18n } from '@clickflow/core/env';
import { ClickFlowLogo } from '@clickflow/ui';

export function SplashScreen() {
  return (
    <main className="box-border flex h-full flex-col items-center justify-center gap-3.5 rounded-[14px] border border-lavender bg-[#f5f6fb]">
      <div id="wordmark">
        <ClickFlowLogo height={44} />
      </div>
      <div
        id="meter"
        role="progressbar"
        aria-label={i18n.t('common.loading')}
        className="relative h-[3px] w-[140px] overflow-hidden rounded-[3px] bg-lavender"
      >
        <span className="absolute top-0 left-0 h-[3px] w-2/5 animate-[sweep_1.6s_ease-in-out_infinite] rounded-[3px] bg-accent" />
      </div>
    </main>
  );
}
