import { generateDescriptionOnDemand } from '@clickflow/core/capture/ai/guide-description';
import { rewriteSelection } from '@clickflow/core/capture/ai/rewrite';
import { configureUi } from '@clickflow/ui/env';

configureUi({
  tabs: {
    create: async (url) => {
      window.open(url, '_blank');
      return null;
    },
  },
  ai: {
    rewriteSelection,
    describeGuide: generateDescriptionOnDemand,
  },
  appIconUrl: (id) =>
    /^([/\\]|[A-Za-z]:)/.test(id) ? `clickflow-app-icon://icon/?path=${encodeURIComponent(id)}` : null,
  relocalise: () => window.clickflow.relocalise(),
});
