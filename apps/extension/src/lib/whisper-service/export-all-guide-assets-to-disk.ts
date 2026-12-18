import { blobToBase64 } from '@clickflow/core/export/utils';
import { getGuide, getTranscripts } from '@clickflow/core/guides/service';
import { exportTranscriptAsJson, formatStepTimestamp, timelineOriginMs } from '@clickflow/core/guides/transcript';
import { renderScreenshot } from '@clickflow/core/screenshot/render';
import { createInstructionFolderNative } from './create-instruction-folder-native';
import { saveInstructionAssetNative } from './save-instruction-asset-native';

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
      if (!screenshot) continue;
      try {
        const rendered = await renderScreenshot(screenshot, { format: 'image/png' });
        const b64 = await blobToBase64(rendered);
        const timeLabel = formatStepTimestamp(step.timestamp, originMs).replace(':', '-');
        await saveInstructionAssetNative(folderName, 'screenshots', `shot_${i + 1}_${timeLabel}.png`, b64);
      } catch {}
    }

    try {
      const sessionJson = JSON.stringify({ guide: data.guide, steps: data.steps }, null, 2);
      const sessionB64 = btoa(unescape(encodeURIComponent(sessionJson)));
      await saveInstructionAssetNative(folderName, 'guide', 'raw_session.json', sessionB64);
    } catch {}

    try {
      if (transcripts.length > 0) {
        const transJson = exportTranscriptAsJson(transcripts, originMs);
        const transB64 = btoa(unescape(encodeURIComponent(transJson)));
        await saveInstructionAssetNative(folderName, 'transcribe', 'transcript_timestamps.json', transB64);
      }
    } catch {}

    return folderName;
  } catch {
    return null;
  }
}
