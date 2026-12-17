import { createTab } from '@/lib/browser-api/create-tab';
import { focusWindow } from '@/lib/browser-api/focus-window';
import { getExtensionURL } from '@/lib/browser-api/get-extension-url';
import { queryTabs } from '@/lib/browser-api/query-tabs';
import { updateTab } from '@/lib/browser-api/update-tab';

export async function openGuideInFullview(guideId: string): Promise<void> {
  const url = getExtensionURL(`/fullview.html?guideId=${guideId}`);
  const tabs = await queryTabs({});
  const prefix = getExtensionURL('/fullview.html');
  const tab = tabs.find((t) => t.url && t.url.startsWith(prefix));
  if (tab?.id) {
    await updateTab(tab.id, { active: true, url });
    if (tab.windowId) await focusWindow(tab.windowId);
  } else {
    await createTab({ url });
  }
}
