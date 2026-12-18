import { sendNativeCommand } from './send-native-command';

type AssetSubfolder = 'video' | 'screenshots' | 'transcribe' | 'guide';

export async function saveInstructionAssetNative(
  folderName: string,
  subfolder: AssetSubfolder,
  filename: string,
  contentBase64: string,
): Promise<boolean> {
  const response = await sendNativeCommand({
    command: 'save_asset',
    folder_name: folderName,
    subfolder,
    filename,
    content_base64: contentBase64,
  });
  return response?.status === 'ok';
}
