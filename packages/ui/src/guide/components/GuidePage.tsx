import type { ComponentProps } from 'react';
import { ErrorBoundary } from '../../common/components/ErrorBoundary';
import { GuideContent } from './GuideContent';

export function GuidePage(props: ComponentProps<typeof GuideContent>) {
  return (
    <main className="flex-1 py-10 px-6">
      <ErrorBoundary>
        <GuideContent {...props} />
      </ErrorBoundary>
    </main>
  );
}
