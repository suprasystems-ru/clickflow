export function getDiskRecordingFileUrl(folder: string, subfolder: string, filename: string): string {
  const params = new URLSearchParams({ folder, subfolder, filename });
  return `http://127.0.0.1:8787/v1/recordings/file?${params.toString()}`;
}
