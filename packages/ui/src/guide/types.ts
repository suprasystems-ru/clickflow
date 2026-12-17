import type { Screenshot, Step } from '@clickflow/core/guides/types';

export interface PreviewData {
  snapshotId: string;
  steps: Step[];
  screenshots: Map<string, Screenshot>;
}
