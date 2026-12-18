interface NativeRuntime {
  sendNativeMessage?: (app: string, message: unknown, callback: (response?: unknown) => void) => void;
  lastError?: { message?: string };
}

export function sendNativeCommand(message: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    try {
      const runtime = (globalThis as { chrome?: { runtime?: NativeRuntime } }).chrome?.runtime;
      if (!runtime?.sendNativeMessage) {
        resolve(null);
        return;
      }
      runtime.sendNativeMessage('com.smartguide.whisper', message, (response) => {
        if (runtime.lastError) {
          resolve(null);
          return;
        }
        resolve((response as Record<string, unknown> | undefined) ?? {});
      });
    } catch {
      resolve(null);
    }
  });
}
