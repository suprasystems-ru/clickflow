import { blobToBase64 } from '@clickflow/core/export/utils';
import { getGuide, getTranscripts } from '@clickflow/core/guides/service';
import { exportTranscriptAsJson, formatStepTimestamp, timelineOriginMs } from '@clickflow/core/guides/transcript';
import { renderScreenshot } from '@clickflow/core/screenshot/render';

declare const chrome:
  | {
      runtime?: {
        sendNativeMessage?: (app: string, msg: unknown, cb: (response?: unknown) => void) => void;
        lastError?: { message?: string };
      };
    }
  | undefined;

export interface WhisperHealth {
  status: 'healthy' | 'loading' | 'unhealthy' | 'offline';
  model_loaded?: boolean;
  compute_type?: string;
  device?: string;
  model_path?: string;
}

export async function checkWhisperHealth(): Promise<WhisperHealth> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const res = await fetch('http://127.0.0.1:8787/health', {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = (await res.json()) as Record<string, unknown>;
      const status = data.status === 'healthy' ? 'healthy' : data.status === 'loading' ? 'loading' : 'unhealthy';
      return {
        status,
        model_loaded: Boolean(data.model_loaded),
        compute_type: typeof data.compute_type === 'string' ? data.compute_type : undefined,
        device: typeof data.device === 'string' ? data.device : undefined,
        model_path: typeof data.model_path === 'string' ? data.model_path : undefined,
      };
    }
    return { status: 'unhealthy' };
  } catch {
    return { status: 'offline' };
  }
}

let isLaunching = false;
let lastLaunchTime = 0;

export function launchWhisperNative(): Promise<boolean> {
  const now = Date.now();
  if (isLaunching || now - lastLaunchTime < 10000) {
    return Promise.resolve(false);
  }
  isLaunching = true;
  lastLaunchTime = now;

  return new Promise((resolve) => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendNativeMessage) {
        chrome.runtime.sendNativeMessage('com.smartguide.whisper', { command: 'start' }, () => {
          isLaunching = false;
          if (chrome?.runtime?.lastError) {
            console.warn('Native host error:', chrome?.runtime?.lastError.message);
            resolve(false);
          } else {
            resolve(true);
          }
        });
      } else {
        isLaunching = false;
        resolve(false);
      }
    } catch (e) {
      isLaunching = false;
      console.warn('Failed to call sendNativeMessage:', e);
      resolve(false);
    }
  });
}

export function openRecordingsFolder(folderName?: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendNativeMessage) {
        chrome.runtime.sendNativeMessage(
          'com.smartguide.whisper',
          { command: 'open_folder', folder_name: folderName },
          () => {
            if (chrome?.runtime?.lastError) {
              console.warn('Native host open_folder error:', chrome?.runtime?.lastError.message);
              resolve(false);
            } else {
              resolve(true);
            }
          },
        );
      } else {
        resolve(false);
      }
    } catch (e) {
      console.warn('Failed to call open_folder:', e);
      resolve(false);
    }
  });
}

export function createInstructionFolderNative(folderName: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendNativeMessage) {
        chrome.runtime.sendNativeMessage(
          'com.smartguide.whisper',
          { command: 'create_folder', folder_name: folderName },
          (response) => {
            if (chrome?.runtime?.lastError) {
              console.warn('Native host create_folder error:', chrome?.runtime?.lastError.message);
              resolve(null);
            } else {
              resolve((response as Record<string, string>)?.folder_name ?? folderName);
            }
          },
        );
      } else {
        resolve(null);
      }
    } catch (e) {
      console.warn('Failed to call create_folder:', e);
      resolve(null);
    }
  });
}

export function saveInstructionAssetNative(
  folderName: string,
  subfolder: 'video' | 'screenshots' | 'transcribe' | 'guide',
  filename: string,
  contentBase64: string,
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendNativeMessage) {
        chrome.runtime.sendNativeMessage(
          'com.smartguide.whisper',
          {
            command: 'save_asset',
            folder_name: folderName,
            subfolder,
            filename,
            content_base64: contentBase64,
          },
          (response) => {
            if (chrome?.runtime?.lastError) {
              console.warn('Native host save_asset error:', chrome?.runtime?.lastError.message);
              resolve(false);
            } else {
              resolve((response as Record<string, string>)?.status === 'ok');
            }
          },
        );
      } else {
        resolve(false);
      }
    } catch (e) {
      console.warn('Failed to call save_asset:', e);
      resolve(false);
    }
  });
}

export function saveRecordingFileNative(filename: string, contentBase64: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendNativeMessage) {
        chrome.runtime.sendNativeMessage(
          'com.smartguide.whisper',
          { command: 'save_file', filename, content_base64: contentBase64 },
          () => {
            if (chrome?.runtime?.lastError) {
              console.warn('Native host save_file error:', chrome?.runtime?.lastError.message);
              resolve(false);
            } else {
              resolve(true);
            }
          },
        );
      } else {
        resolve(false);
      }
    } catch (e) {
      console.warn('Failed to call save_file:', e);
      resolve(false);
    }
  });
}

export async function exportAllGuideAssetsToDisk(guideId: string): Promise<string | null> {
  try {
    const data = await getGuide(guideId);
    if (!data) return null;

    const dateStr = new Date(data.guide.createdAt).toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const safeTitle = (data.guide.title || 'instruction')
      .replace(/[^\wа-яА-ЯёЁ]/gi, '_')
      .replace(/_+/g, '_')
      .slice(0, 40);
    const folderName = `${dateStr}_${safeTitle}`;

    const created = await createInstructionFolderNative(folderName);
    if (!created) return null;

    const transcripts = await getTranscripts(guideId).catch(() => []);
    const originMs = timelineOriginMs(data.guide.createdAt, transcripts, data.steps[0]?.timestamp);

    for (let i = 0; i < data.steps.length; i++) {
      const step = data.steps[i]!;
      const screenshot = data.screenshots.get(step.id);
      if (screenshot) {
        try {
          const rendered = await renderScreenshot(screenshot, { format: 'image/png' });
          const b64 = await blobToBase64(rendered);
          const timeLabel = formatStepTimestamp(step.timestamp, originMs).replace(':', '-');
          const filename = `shot_${i + 1}_${timeLabel}.png`;
          await saveInstructionAssetNative(folderName, 'screenshots', filename, b64);
        } catch {
          // ignore individual screenshot render error
        }
      }
    }

    try {
      const rawSession = {
        guide: data.guide,
        steps: data.steps,
      };
      const sessionJson = JSON.stringify(rawSession, null, 2);
      const sessionB64 = btoa(unescape(encodeURIComponent(sessionJson)));
      await saveInstructionAssetNative(folderName, 'guide', 'raw_session.json', sessionB64);
    } catch {
      // ignore
    }

    try {
      if (transcripts.length > 0) {
        const transJson = exportTranscriptAsJson(transcripts, originMs);
        const transB64 = btoa(unescape(encodeURIComponent(transJson)));
        await saveInstructionAssetNative(folderName, 'transcribe', 'transcript_timestamps.json', transB64);
      }
    } catch {
      // ignore
    }

    return folderName;
  } catch (err) {
    console.warn('Failed to export guide assets to disk:', err);
    return null;
  }
}

export interface DiskAssetFile {
  name: string;
  size: number;
  mtime: number;
}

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

export async function listDiskRecordings(): Promise<{ recordings_dir: string; folders: DiskRecordingFolder[] }> {
  const res = await fetch('http://127.0.0.1:8787/v1/recordings');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { recordings_dir: string; folders: DiskRecordingFolder[] };
}

export function getDiskRecordingFileUrl(folder: string, subfolder: string, filename: string): string {
  const params = new URLSearchParams({ folder, subfolder, filename });
  return `http://127.0.0.1:8787/v1/recordings/file?${params.toString()}`;
}

export async function deleteDiskRecordingItem(folder: string, subfolder?: string, filename?: string): Promise<boolean> {
  const params = new URLSearchParams({ folder });
  if (subfolder) params.set('subfolder', subfolder);
  if (filename) params.set('filename', filename);
  const res = await fetch(`http://127.0.0.1:8787/v1/recordings/file?${params.toString()}`, {
    method: 'DELETE',
  });
  return res.ok;
}
