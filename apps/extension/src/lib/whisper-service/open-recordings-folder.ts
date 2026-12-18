import { sendNativeCommand } from './send-native-command';

export async function openRecordingsFolder(folderName?: string): Promise<boolean> {
  return (await sendNativeCommand({ command: 'open_folder', folder_name: folderName })) !== null;
}
