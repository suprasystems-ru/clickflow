import { sendNativeCommand } from './send-native-command';

let isLaunching = false;
let lastLaunchTime = 0;

export async function launchWhisperNative(): Promise<boolean> {
  const now = Date.now();
  if (isLaunching || now - lastLaunchTime < 10000) return false;
  isLaunching = true;
  lastLaunchTime = now;
  try {
    return (await sendNativeCommand({ command: 'start' })) !== null;
  } finally {
    isLaunching = false;
  }
}
