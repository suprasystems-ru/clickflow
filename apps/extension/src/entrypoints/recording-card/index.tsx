import '@/lib/core-env';
import '@/lib/ui-env';
import { TooltipProvider } from '@clickflow/ui';
import ReactDOM from 'react-dom/client';
import { i18n } from '@/lib/i18n';
import { PageCard } from '@/ui/recording-card/PageCard';
import '@clickflow/ui/global.css';

void i18n.ready().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <TooltipProvider disableHoverableContent>
      <PageCard />
    </TooltipProvider>,
  );
});
