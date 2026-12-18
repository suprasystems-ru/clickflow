import type { DiskAssetFile } from './disk-asset-file';

export interface DiskRecordingFolder {
  folder: string;
  mtime: number;
  total_size: number;
  assets: {
    video: DiskAssetFile[];
    screenshots: DiskAssetFile[];
    transcribe: DiskAssetFile[];
    guide: DiskAssetFile[];
  };
}
