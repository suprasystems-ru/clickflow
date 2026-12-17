import type { BlurDetector } from './detector';
import { type PresetKey, patternsFor, sensitiveSpans, type TextSpan } from './patterns';
import { addRedactStyles, PICKED_CLASS, REDACT_CLASS, SHOWN_CLASS } from './styles';
import { collectTextRuns } from './text-runs';

export const REDACT_ATTR = 'data-clickflow-redact';

const FIELD_FILTER = 'blur(10px)';
const RESCAN_AFTER_MS = 300;

export class PageRedactor implements BlurDetector {
  private kinds: PresetKey[] = [];
  private peeking = false;
  private watcher: MutationObserver | null = null;
  private pending: ReturnType<typeof setTimeout> | undefined;
  private readonly seen = new WeakMap<Element, string>();
  private readonly rescanSoon = () => {
    clearTimeout(this.pending);
    this.pending = setTimeout(() => this.redact(), RESCAN_AFTER_MS);
  };

  start(kinds: PresetKey[]) {
    this.kinds = kinds;
    this.peeking = true;
    addRedactStyles();
    this.redact();
    this.watcher = new MutationObserver(this.rescanSoon);
    this.watcher.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
    document.addEventListener('input', this.rescanSoon, true);
  }

  updatePresets(kinds: PresetKey[]) {
    this.unblurAll();
    this.kinds = kinds;
    this.redact();
  }

  stop() {
    this.detach();
    this.unblurAll();
  }

  detach() {
    this.peeking = false;
    this.coverPeeks();
    this.watcher?.disconnect();
    this.watcher = null;
    document.removeEventListener('input', this.rescanSoon, true);
    clearTimeout(this.pending);
  }

  unblurAll() {
    for (const mark of Array.from(document.querySelectorAll(`span[${REDACT_ATTR}]`))) {
      const parent = mark.parentNode;
      mark.replaceWith(mark.textContent ?? '');
      parent?.normalize();
    }
    for (const field of Array.from(document.querySelectorAll<HTMLElement>(`[${REDACT_ATTR}="field"]`))) {
      field.style.removeProperty('filter');
      field.removeAttribute(REDACT_ATTR);
    }
    for (const picked of Array.from(document.getElementsByClassName(PICKED_CLASS)))
      picked.classList.remove(PICKED_CLASS);
  }

  private coverPeeks() {
    for (const mark of Array.from(document.querySelectorAll(`span[${REDACT_ATTR}].${SHOWN_CLASS}`)))
      mark.classList.remove(SHOWN_CLASS);
    for (const field of Array.from(document.querySelectorAll<HTMLElement>(`[${REDACT_ATTR}="field"]`)))
      field.style.setProperty('filter', FIELD_FILTER, 'important');
  }

  private peekOnClick(target: HTMLElement, toggle: () => void) {
    target.addEventListener('click', (event) => {
      if (!this.peeking) return;
      event.preventDefault();
      event.stopPropagation();
      toggle();
    });
  }

  private redact() {
    const patterns = patternsFor(this.kinds);
    if (patterns.length === 0) return;
    const watcher = this.watcher;
    watcher?.disconnect();
    try {
      for (const run of collectTextRuns(document.body)) {
        if (this.seen.get(run.root) === run.text) continue;
        const spans = sensitiveSpans(run.text, patterns);
        if (spans.length > 0) {
          this.markRun(run.nodes, spans);
          continue;
        }
        this.seen.set(run.root, run.text);
      }
      for (const field of Array.from(
        document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          'input, textarea, select',
        ),
      )) {
        if (field.hasAttribute(REDACT_ATTR)) continue;
        const value = fieldValue(field);
        if (value && sensitiveSpans(value, patterns).length > 0) this.coverField(field);
      }
    } finally {
      if (watcher && this.watcher === watcher && this.peeking) {
        watcher.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
      }
    }
  }

  private markRun(nodes: readonly { node: Text; start: number; end: number }[], spans: readonly TextSpan[]) {
    const perNode = new Map<Text, TextSpan[]>();
    for (const span of spans) {
      for (const piece of nodes) {
        const start = Math.max(span.start, piece.start);
        const end = Math.min(span.end, piece.end);
        if (start >= end) continue;
        const list = perNode.get(piece.node) ?? [];
        list.push({ start: start - piece.start, end: end - piece.start });
        perNode.set(piece.node, list);
      }
    }
    for (const [node, nodeSpans] of perNode) this.markSpans(node, nodeSpans);
  }

  private markSpans(text: Text, spans: TextSpan[]) {
    for (const { start, end } of [...spans].reverse()) {
      if (end < text.data.length) text.splitText(end);
      const piece = start > 0 ? text.splitText(start) : text;
      const mark = document.createElement('span');
      mark.className = REDACT_CLASS;
      mark.setAttribute(REDACT_ATTR, 'text');
      piece.replaceWith(mark);
      mark.append(piece);
      this.peekOnClick(mark, () => mark.classList.toggle(SHOWN_CLASS));
    }
  }

  private coverField(field: HTMLElement) {
    field.style.setProperty('filter', FIELD_FILTER, 'important');
    field.setAttribute(REDACT_ATTR, 'field');
    this.peekOnClick(field, () => {
      if (field.style.filter) field.style.removeProperty('filter');
      else field.style.setProperty('filter', FIELD_FILTER, 'important');
    });
  }
}

function fieldValue(field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string {
  const parts = [field.value];
  if (field instanceof HTMLInputElement) parts.push(field.placeholder);
  if (field instanceof HTMLSelectElement) parts.push(field.selectedOptions[0]?.text ?? '');
  return parts.filter(Boolean).join(' ');
}
