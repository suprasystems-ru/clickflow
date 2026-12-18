import type { WhisperHealth } from './whisper-health';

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
