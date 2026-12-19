import '@/lib/core-env';
import '@/lib/ui-env';
import ReactDOM from 'react-dom/client';
import { i18n } from '@/lib/i18n';
import { MicPermissionApp } from '@/ui/mic-permission/App';
import '@clickflow/ui/global.css';

void i18n.ready().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(<MicPermissionApp />);
});
