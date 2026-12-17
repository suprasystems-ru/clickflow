// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { patternsFor } from '../patterns';
import { PageRedactor } from '../redactor';
import { collectTextRuns } from '../text-runs';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('collectTextRuns', () => {
  it('joins inline-split text into one run', () => {
    document.body.innerHTML = '<p><b>Иванов</b> Иван Иванович</p>';
    const runs = collectTextRuns(document.body);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.text).toBe('Иванов Иван Иванович');
    expect(runs[0]!.nodes.map((n) => n.node.data)).toEqual(['Иванов', ' Иван Иванович']);
  });

  it('maps node offsets back to the joined text', () => {
    document.body.innerHTML = '<p><b>Иванов</b> Иван</p>';
    const [run] = collectTextRuns(document.body);
    expect(run!.nodes[0]).toMatchObject({ start: 0, end: 6 });
    expect(run!.nodes[1]).toMatchObject({ start: 6, end: 11 });
  });

  it('keeps separate blocks in separate runs', () => {
    document.body.innerHTML = '<p>Иванов Иван</p><p>Иванович</p>';
    const runs = collectTextRuns(document.body);
    expect(runs).toHaveLength(2);
  });

  it('preserves whitespace-only nodes between inline tags', () => {
    document.body.innerHTML = '<p><b>Иванов</b> <i>Иван</i></p>';
    const [run] = collectTextRuns(document.body);
    expect(run!.text).toBe('Иванов Иван');
  });

  it('skips excluded containers and redacted subtrees', () => {
    document.body.innerHTML =
      '<p>keep me</p><script>ada@example.com</script><p data-clickflow-redact="text">hidden</p>';
    const runs = collectTextRuns(document.body);
    expect(runs.map((r) => r.text)).toEqual(['keep me']);
  });
});

describe('PageRedactor cross-node matching', () => {
  const blurredText = () =>
    Array.from(document.querySelectorAll('.clickflow-redact'))
      .map((el) => el.textContent)
      .join('');

  it('blurs a name split across inline tags', () => {
    document.body.innerHTML = '<p>Клиент: <b>Иванов</b> Иван Иванович</p>';
    const scanner = new PageRedactor();
    scanner.start(['fullName']);
    scanner.detach();
    expect(blurredText()).toBe('Иванов Иван Иванович');
  });

  it('blurs an email split across inline tags', () => {
    document.body.innerHTML = '<p>Пишите на ada@<b>example</b>.com</p>';
    const scanner = new PageRedactor();
    scanner.start(['email']);
    scanner.detach();
    expect(blurredText()).toBe('ada@example.com');
  });

  it('does not join text across separate blocks', () => {
    document.body.innerHTML = '<p>Иванов Иван</p><p>Иванович</p>';
    const scanner = new PageRedactor();
    scanner.start(['fullName']);
    scanner.detach();
    expect(document.querySelectorAll('.clickflow-redact')).toHaveLength(0);
  });

  it('blurs a company with a name in one run', () => {
    document.body.innerHTML = '<td>Контрагент: <span>ООО «Ромашка»</span></td>';
    const scanner = new PageRedactor();
    scanner.start(['companyName']);
    scanner.detach();
    expect(blurredText()).toContain('ООО');
  });

  it('honours categories that used to be silently ignored', () => {
    document.body.innerHTML = '<p>Зеленый проспект, 5/12, стр. 1</p>';
    const scanner = new PageRedactor();
    scanner.start(['address']);
    scanner.detach();
    expect(blurredText()).toContain('Зеленый проспект');
    expect(patternsFor(['address'])).toHaveLength(1);
  });
});
