export interface PiiTextSlot {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vw?: number;
  vh?: number;
}

export interface PiiRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[«»"'“”‘’„]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function textMatchesPii(slotText: string, piiList: readonly string[]): boolean {
  const text = normalizeMatchText(slotText);
  if (text.length < 3) return false;
  return piiList.some((raw) => {
    const pii = normalizeMatchText(raw);
    if (pii.length < 3) return false;
    return text === pii || (pii.length >= 5 && text.includes(pii)) || (text.length >= 5 && pii.includes(text));
  });
}

export function redactRectForSlot(
  slot: PiiTextSlot,
  screenshot: { width: number; height: number; pixelRatio?: number },
): PiiRect {
  const pad = 2;
  const ratio = screenshot.pixelRatio ?? 0;
  const scaleX = ratio > 0 ? ratio : slot.vw && slot.vw > 0 ? screenshot.width / slot.vw : 1;
  const scaleY = ratio > 0 ? ratio : slot.vh && slot.vh > 0 ? screenshot.height / slot.vh : 1;
  const x = Math.max(0, Math.round(slot.x * scaleX) - pad);
  const y = Math.max(0, Math.round(slot.y * scaleY) - pad);
  const w = Math.max(0, Math.min(Math.round(slot.w * scaleX) + pad * 2, screenshot.width - x));
  const h = Math.max(0, Math.min(Math.round(slot.h * scaleY) + pad * 2, screenshot.height - y));
  return { x, y, w, h };
}
