// @vitest-environment jsdom
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { exportGuideAsDOCX, fitDocxImageSize } from '@/core/export/docx-export';
import type { Guide, Screenshot, Step } from '@/core/guides/types';

const rendered = vi.hoisted(() => vi.fn(async () => new Blob(['rendered'], { type: 'image/png' })));

vi.mock('@/core/screenshot/render', () => ({ renderScreenshot: rendered }));

function makeGuide(overrides: Partial<Guide> = {}): Guide {
  return {
    id: 'guide-1',
    title: 'Test Guide',
    createdAt: new Date('2025-06-01T00:00:00Z').getTime(),
    updatedAt: new Date('2025-06-01T00:00:00Z').getTime(),
    stepIds: [],
    starred: false,
    deletedAt: null,
    ...overrides,
  };
}

function makeStep(overrides: Partial<Step> = {}): Step {
  return {
    id: 'step-1',
    guideId: 'guide-1',
    index: 0,
    description: 'Click the button',
    action: 'click',
    url: 'https://example.com',
    timestamp: Date.now(),
    ...overrides,
  };
}

function makeScreenshot(stepId: string, content = 'image-data'): Screenshot {
  return {
    id: `ss-${stepId}`,
    stepId,
    blob: new Blob([content], { type: 'image/png' }),
    mimeType: 'image/png',
    width: 800,
    height: 600,
  };
}

async function unzipDocx(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return unzipSync(bytes);
}

async function readDocumentXml(blob: Blob): Promise<string> {
  const files = await unzipDocx(blob);
  return strFromU8(files['word/document.xml']!);
}

describe('exportGuideAsDOCX', () => {
  it('creates a non-empty docx blob with guide metadata and step content', async () => {
    const guide = makeGuide({ title: 'My Guide' });
    const steps = [makeStep()];
    const blob = await exportGuideAsDOCX(guide, steps, new Map());

    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');

    const xml = await readDocumentXml(blob);
    expect(xml).toContain('My Guide');
    expect(xml).toContain('EXPORT.STEPS');
    expect(xml).toContain('>01</w:t>');
    expect(xml).toContain('EXPORT.CREATED');
    expect(xml).toContain('EXPORT.SOURCE');
    expect(xml).toContain('example.com');
    expect(xml).not.toContain('<w:br w:type="page"/>');
    expect(xml).not.toContain('[0:');
    expect(xml).not.toContain('🎤');
    expect(xml).toContain('Click the button');
  });

  it('handles guides with no steps', async () => {
    const blob = await exportGuideAsDOCX(makeGuide(), [], new Map());
    const xml = await readDocumentXml(blob);

    expect(xml).toContain('Test Guide');
    expect(xml).toContain('EXPORT.STEPS');
    expect(xml).toContain('>00</w:t>');
    expect(xml).not.toContain('Click the button');
  });

  it('embeds screenshot media when steps have screenshots', async () => {
    const step = makeStep();
    const screenshots = new Map<string, Screenshot>([[step.id, makeScreenshot(step.id)]]);

    const blob = await exportGuideAsDOCX(makeGuide(), [step], screenshots);
    const files = await unzipDocx(blob);

    expect(Object.keys(files).some((name) => name.startsWith('word/media/'))).toBe(true);
  });

  it('does not add media files when screenshots are missing', async () => {
    const blob = await exportGuideAsDOCX(makeGuide(), [makeStep()], new Map());
    const files = await unzipDocx(blob);

    expect(Object.keys(files).some((name) => name.startsWith('word/media/'))).toBe(false);
  });

  it('includes the guide description', async () => {
    const guide = makeGuide({ description: 'A short SOP narrative.' });
    const xml = await readDocumentXml(await exportGuideAsDOCX(guide, [makeStep()], new Map()));

    expect(xml).toContain('A short SOP narrative.');
  });

  it('embeds the rendered screenshot so annotations and redactions are applied', async () => {
    rendered.mockClear();
    const step = makeStep();
    const screenshot = makeScreenshot(step.id, 'raw-pixels');
    screenshot.edits = {
      annotations: [{ id: 'r1', type: 'redact', x: 0, y: 0, w: 10, h: 10, style: 'solid' }],
    };

    const blob = await exportGuideAsDOCX(makeGuide(), [step], new Map([[step.id, screenshot]]));
    const files = await unzipDocx(blob);
    const media = Object.keys(files).filter((name) => name.startsWith('word/media/') && files[name]!.length > 0);

    expect(rendered).toHaveBeenCalledWith(screenshot, expect.objectContaining({ format: 'image/png' }));
    expect(media).toHaveLength(1);
    expect(strFromU8(files[media[0]!]!)).toBe('rendered');
  });

  it('sizes the image from the cropped viewport, not the original bitmap', async () => {
    const step = makeStep();
    const screenshot = makeScreenshot(step.id);
    screenshot.edits = { viewport: { x: 0, y: 0, width: 400, height: 100 } };

    const xml = await readDocumentXml(await exportGuideAsDOCX(makeGuide(), [step], new Map([[step.id, screenshot]])));

    const extent = xml.match(/<wp:extent cx="(\d+)" cy="(\d+)"/);
    expect(extent).not.toBeNull();
    expect(Number(extent?.[1]) / Number(extent?.[2])).toBeCloseTo(4, 1);
  });

  it('lays steps out as plain paragraphs without any tables', async () => {
    const steps = [
      makeStep({ id: 'step-1', index: 0, description: 'First step' }),
      makeStep({ id: 'step-2', index: 1, description: 'Second step' }),
      makeStep({ id: 'callout-1', index: 2, description: 'Important note', blockType: 'callout' }),
    ];
    const screenshots = new Map<string, Screenshot>(steps.map((s) => [s.id, makeScreenshot(s.id)]));

    const xml = await readDocumentXml(await exportGuideAsDOCX(makeGuide(), steps, screenshots));

    expect(xml).not.toMatch(/<w:tbl[ >]/);
    expect(xml).toContain('First step');
    expect(xml).toContain('Important note');
  });

  it('flows steps continuously without page breaks', async () => {
    const steps = [
      makeStep({ id: 'step-1', index: 0, description: 'First step' }),
      makeStep({ id: 'step-2', index: 1, description: 'Second step' }),
      makeStep({ id: 'step-3', index: 2, description: 'Third step' }),
    ];
    const screenshots = new Map<string, Screenshot>(steps.map((s) => [s.id, makeScreenshot(s.id)]));

    const blob = await exportGuideAsDOCX(makeGuide(), steps, screenshots);
    const xml = await readDocumentXml(blob);

    expect(xml).not.toContain('<w:br w:type="page"/>');
    expect(xml.indexOf('First step')).toBeGreaterThan(-1);
    expect(xml.indexOf('First step')).toBeLessThan(xml.indexOf('Second step'));
    expect(xml.indexOf('Second step')).toBeLessThan(xml.indexOf('Third step'));
  });

  it('embeds screenshots whose stored mime type is not natively supported by docx', async () => {
    const step = makeStep();
    const screenshot = makeScreenshot(step.id);
    screenshot.mimeType = 'image/webp';

    const blob = await exportGuideAsDOCX(makeGuide(), [step], new Map([[step.id, screenshot]]));
    const files = await unzipDocx(blob);

    expect(Object.keys(files).some((name) => name.startsWith('word/media/'))).toBe(true);
  });

  it('renders speech text blocks in chronological position without numbering them as steps', async () => {
    const steps = [
      makeStep({ id: 'step-1', index: 0, description: 'First step' }),
      makeStep({
        id: 'speech-1',
        index: 1,
        description: 'Первое пояснение между шагами.\n- Важный пункт',
        action: 'text',
        blockType: 'text',
        url: '',
      }),
      makeStep({ id: 'step-2', index: 2, description: 'Second step' }),
    ];

    const xml = await readDocumentXml(await exportGuideAsDOCX(makeGuide(), steps, new Map()));

    expect(xml.indexOf('First step')).toBeLessThan(xml.indexOf('Первое пояснение между шагами.'));
    expect(xml.indexOf('Первое пояснение между шагами.')).toBeLessThan(xml.indexOf('Second step'));
    expect(xml).toContain('Важный пункт');
    expect(xml).toContain('>01</w:t>');
    expect(xml).toContain('>02</w:t>');
    expect(xml).not.toContain('>03</w:t>');
  });
});

describe('fitDocxImageSize', () => {
  it('preserves aspect ratio and never upscales by default', () => {
    expect(fitDocxImageSize(400, 300)).toEqual({ width: 400, height: 300 });
  });

  it('clamps wide screenshots to the full content width', () => {
    const { width, height } = fitDocxImageSize(1040, 600);
    expect(width).toBe(654);
    expect(height).toBe(377);
  });

  it('clamps tall screenshots to the page height', () => {
    const { width, height } = fitDocxImageSize(400, 2000);
    expect(height).toBe(410);
    expect(width).toBe(82);
  });

  it('accounts for left indent when clamping width', () => {
    const { width, height } = fitDocxImageSize(800, 600, 900);
    expect(width).toBe(547);
    expect(height).toBe(410);
  });

  it('lets a step image grow to the full content width', () => {
    expect(fitDocxImageSize(400, 300, 0, 780, true)).toEqual({ width: 654, height: 491 });
  });

  it('caps a tall step image by the step page height', () => {
    expect(fitDocxImageSize(2000, 3000, 0, 780, true)).toEqual({ width: 520, height: 780 });
  });
});
