const SKIP_PARENTS = 'input, textarea, select, option, script, style, noscript, iframe';
const BLOCK_SELECTOR =
  'p, div, li, td, th, dd, dt, h1, h2, h3, h4, h5, h6, blockquote, figcaption, legend, pre, summary, button, label';

export interface TextRunNode {
  node: Text;
  start: number;
  end: number;
}

export interface TextRun {
  root: Element;
  text: string;
  nodes: TextRunNode[];
}

export function collectTextRuns(root: Node): TextRun[] {
  const runs = new Map<Element, TextRun>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const parent = text.parentElement;
    if (!parent || parent.matches(SKIP_PARENTS) || parent.closest('[data-clickflow-redact]')) continue;
    if (!text.data) continue;
    const runRoot = parent.closest(BLOCK_SELECTOR) ?? parent;
    let run = runs.get(runRoot);
    if (!run) {
      run = { root: runRoot, text: '', nodes: [] };
      runs.set(runRoot, run);
    }
    const start = run.text.length;
    run.text += text.data;
    run.nodes.push({ node: text, start, end: start + text.data.length });
  }
  return [...runs.values()];
}
