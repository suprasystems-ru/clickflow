export async function deleteDiskRecordingItem(folder: string, subfolder?: string, filename?: string): Promise<boolean> {
  const params = new URLSearchParams({ folder });
  if (subfolder) params.set('subfolder', subfolder);
  if (filename) params.set('filename', filename);
  const res = await fetch(`http://127.0.0.1:8787/v1/recordings/file?${params.toString()}`, {
    method: 'DELETE',
  });
  return res.ok;
}
