export const DEFAULT_PLAIN_SCREENSHOT_BINDING = 'mouse:middle';

export type PlainScreenshotBinding = { kind: 'mouse'; button: number } | { kind: 'keyboard'; shortcut: string };

const MOUSE_BUTTONS: Record<string, number> = {
  'mouse:middle': 1,
  'mouse:right': 2,
  'mouse:back': 3,
  'mouse:forward': 4,
};

const KEYBOARD = /^(?:(?:Ctrl|MacCtrl|Command|Alt|Shift)\+)+(?:[A-Z]|\d|F\d{1,2})$/;

export function parsePlainScreenshotBinding(value: unknown): PlainScreenshotBinding | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  const button = MOUSE_BUTTONS[text];
  if (button !== undefined) return { kind: 'mouse', button };
  if (KEYBOARD.test(text)) return { kind: 'keyboard', shortcut: text };
  return null;
}
