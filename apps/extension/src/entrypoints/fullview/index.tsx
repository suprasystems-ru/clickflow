import '@/lib/core-env';
import '@/lib/ui-env';
import { migrateLegacyDatabase } from '@clickflow/core/guides/legacy-db';
import ReactDOM from 'react-dom/client';
import { i18n } from '@/lib/i18n';
import { FullViewApp } from '@/ui/fullview/App';
import '@clickflow/ui/global.css';

void Promise.all([migrateLegacyDatabase(), i18n.ready()]).finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(<FullViewApp />);
});
