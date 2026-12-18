import { Button } from '@clickflow/ui';
import { Camera, FileText, Folder, FolderOpen, HardDrive, Loader2, Mic, RefreshCw, Trash2, Video } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { deleteDiskRecordingItem } from '@/lib/whisper-service/delete-disk-recording-item';
import type { DiskRecordingFolder } from '@/lib/whisper-service/disk-recording-folder';
import { getDiskRecordingFileUrl } from '@/lib/whisper-service/get-disk-recording-file-url';
import { listDiskRecordings } from '@/lib/whisper-service/list-disk-recordings';
import { openRecordingsFolder } from '@/lib/whisper-service/open-recordings-folder';
import { formatBytes } from '../lib/format-bytes';

export function DiskRecordingsBrowser() {
  const [folders, setFolders] = useState<DiskRecordingFolder[]>([]);
  const [recordingsDir, setRecordingsDir] = useState('D:\\ClickFlow\\recordings');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listDiskRecordings();
      setFolders(data.folders);
      setRecordingsDir(data.recordings_dir);
    } catch (err) {
      setError(`Не удалось загрузить список файлов (проверьте, запущен ли локальный сервер): ${String(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDeleteFolder = async (folder: string) => {
    if (!window.confirm(`Удалить папку "${folder}" и все файлы внутри?`)) return;
    const ok = await deleteDiskRecordingItem(folder);
    if (ok) await load();
  };

  const handleDeleteFile = async (folder: string, subfolder: string, filename: string) => {
    const ok = await deleteDiskRecordingItem(folder, subfolder, filename);
    if (ok) await load();
  };

  return (
    <div className="mx-auto w-full max-w-[960px] space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2.5">
            <HardDrive size={22} className="text-accent" />
            Файлы на диске
          </h1>
          <p className="text-xs text-muted-foreground mt-1 font-mono">{recordingsDir}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void openRecordingsFolder()} className="gap-1.5 text-xs">
            <FolderOpen size={14} />
            Открыть в проводнике
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            className="gap-1.5 text-xs"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Обновить
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
          {error}
        </div>
      )}

      {loading && folders.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground gap-2 text-sm">
          <Loader2 size={18} className="animate-spin" />
          Загрузка файлов...
        </div>
      ) : folders.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          На диске пока нет сохраненных записей.
        </div>
      ) : (
        <div className="space-y-3">
          {folders.map((item) => {
            const isOpen = expanded[item.folder] ?? false;
            const totalFiles =
              item.assets.video.length +
              item.assets.screenshots.length +
              item.assets.transcribe.length +
              item.assets.guide.length;

            return (
              <div key={item.folder} className="rounded-xl border border-border bg-card overflow-hidden">
                <div
                  onClick={() => setExpanded((prev) => ({ ...prev, [item.folder]: !isOpen }))}
                  className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-secondary/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Folder size={18} className="text-accent shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{item.folder}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {totalFiles} файлов · {formatBytes(item.total_size)} ·{' '}
                        {new Date(item.mtime * 1000).toLocaleString('ru-RU')}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => void openRecordingsFolder(item.folder)}
                      title="Открыть папку"
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                    >
                      <FolderOpen size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFolder(item.folder)}
                      title="Удалить всю папку"
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-border p-4 bg-secondary/10 space-y-4">
                    {(
                      [
                        { key: 'video', label: 'Видео', icon: Video },
                        { key: 'screenshots', label: 'Скриншоты', icon: Camera },
                        { key: 'transcribe', label: 'Сырые транскрибации', icon: Mic },
                        { key: 'guide', label: 'Гайды (JSON / DOCX)', icon: FileText },
                      ] as const
                    ).map(({ key, label, icon: Icon }) => {
                      const files = item.assets[key];
                      if (files.length === 0) return null;
                      return (
                        <div key={key} className="space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Icon size={13} className="text-accent" />
                            {label} ({files.length})
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {files.map((f) => {
                              const url = getDiskRecordingFileUrl(item.folder, key, f.name);
                              const isImage = /\.(png|jpg|jpeg|webp)$/i.test(f.name);
                              return (
                                <div
                                  key={f.name}
                                  className="flex items-center justify-between gap-2 p-2 rounded-lg border border-border bg-card"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {isImage && (
                                      <a href={url} target="_blank" rel="noreferrer" className="shrink-0">
                                        <img
                                          src={url}
                                          alt={f.name}
                                          className="w-12 h-8 object-cover rounded border border-border"
                                        />
                                      </a>
                                    )}
                                    <div className="min-w-0">
                                      <a
                                        href={url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-xs font-medium text-foreground hover:text-accent truncate block"
                                      >
                                        {f.name}
                                      </a>
                                      <span className="text-[10px] text-muted-foreground">{formatBytes(f.size)}</span>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteFile(item.folder, key, f.name)}
                                    title="Удалить файл"
                                    className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
