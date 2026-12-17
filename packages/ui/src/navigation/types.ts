export type Route =
  | { page: 'library'; category: 'all' | 'starred' | 'trash' | 'disk' }
  | {
      page: 'guide';
      guideId: string;
      stepId?: string;
      tool?: 'annotate' | 'redact' | 'crop' | 'target';
      copied?: { stepIds: string[]; from: string };
    };
