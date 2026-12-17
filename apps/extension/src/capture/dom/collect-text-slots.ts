import { type FramePlacement, locateFrame } from '@/core/capture/dom/frame-placement';

export interface TextSlot {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vw?: number;
  vh?: number;
}

const MAX_TEXT = 2000;
const MAX_SLOTS_DEFAULT = 5000;

export async function collectVisibleTextSlots(maxSlots = MAX_SLOTS_DEFAULT): Promise<TextSlot[]> {
  if (typeof document === 'undefined' || !document.body) return [];
  const at: FramePlacement = await locateFrame();
  const vw = window.innerWidth * at.scale;
  const vh = window.innerHeight * at.scale;
  const slots: TextSlot[] = [];
  const seen = new Set<string>();

  const pushSlot = (raw: string, rect: DOMRect) => {
    if (slots.length >= maxSlots) return;
    if (raw.length < 3 || raw.length > MAX_TEXT) return;
    if (rect.width < 2 || rect.height < 2) return;
    if (rect.right < 0 || rect.bottom < 0 || rect.left > window.innerWidth || rect.top > window.innerHeight) return;

    const key = `${raw}@${Math.round(rect.left)}:${Math.round(rect.top)}`;
    if (seen.has(key)) return;
    seen.add(key);

    slots.push({
      text: raw,
      x: at.x + rect.left * at.scale,
      y: at.y + rect.top * at.scale,
      w: rect.width * at.scale,
      h: rect.height * at.scale,
      vw,
      vh,
    });
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node !== null) {
    if (slots.length >= maxSlots) break;
    const raw = node.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (raw.length >= 3 && raw.length <= MAX_TEXT) {
      const parent = node.parentElement;
      const tag = parent?.tagName ?? '';
      const hidden =
        !parent ||
        Boolean(parent.closest('[data-clickflow-ignore]')) ||
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'NOSCRIPT';
      if (!hidden && parent) {
        const style = window.getComputedStyle(parent);
        if (style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0') {
          const range = document.createRange();
          range.selectNodeContents(node);
          pushSlot(raw, range.getBoundingClientRect());
        }
      }
    }
    node = walker.nextNode();
  }

  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    'input, textarea, select',
  );
  for (const el of fields) {
    if (slots.length >= maxSlots) break;
    if (el.closest('[data-clickflow-ignore]')) continue;
    if (el instanceof HTMLInputElement && el.type === 'password') continue;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;

    const values = [el.value ?? ''];
    if (el instanceof HTMLInputElement && !el.value) values.push(el.placeholder ?? '');
    if (el instanceof HTMLSelectElement) values.push(el.selectedOptions[0]?.text ?? '');
    for (const value of values) {
      const raw = value.replace(/\s+/g, ' ').trim();
      if (raw.length >= 3 && raw.length <= MAX_TEXT) pushSlot(raw, el.getBoundingClientRect());
    }
  }

  return slots;
}
