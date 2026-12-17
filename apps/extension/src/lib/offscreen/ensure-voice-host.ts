import { localVoiceHost } from '../voice/local-voice-host';
import { IS_FIREFOX } from './constants';
import { ensureOffscreenDocument } from './ensure-offscreen-document';

export async function ensureVoiceHost(): Promise<boolean> {
  if (localVoiceHost.current) return true;
  if (IS_FIREFOX) return true;
  try {
    const created = await ensureOffscreenDocument();
    if (created) return true;
  } catch {
    // fallback to local host
  }
  return Boolean(localVoiceHost.current);
}
