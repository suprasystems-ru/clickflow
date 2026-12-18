import { sendNativeCommand } from './send-native-command';

export async function createInstructionFolderNative(folderName: string): Promise<string | null> {
  const response = await sendNativeCommand({ command: 'create_folder', folder_name: folderName });
  if (!response) return null;
  return typeof response.folder_name === 'string' ? response.folder_name : folderName;
}
