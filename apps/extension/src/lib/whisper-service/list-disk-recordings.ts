import type { DiskRecordingFolder } from './disk-recording-folder';

export async function listDiskRecordings(): Promise<{ recordings_dir: string; folders: DiskRecordingFolder[] }> {
  const res = await fetch('http://127.0.0.1:8787/v1/recordings');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { recordings_dir: string; folders: DiskRecordingFolder[] };
}
