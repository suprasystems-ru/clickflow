import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  TextRun,
  UnderlineType,
} from 'docx';
import { i18n } from '@/core/env';
import { type Branding, dataUrlToBytes, fitLogo, loadBranding } from '@/core/export/branding';
import { type ExportOptions, loadExportOptions } from '@/core/export/options';
import { blobToArrayBuffer, extractDomain, formatDate, stepContext } from '@/core/export/utils';
import { actionSteps, calloutAccent, isBlock, stepNumbers, tint } from '@/core/guides/blocks';
import type { Guide, GuideTranscript, Screenshot, Step } from '@/core/guides/types';
import { logger } from '@/core/logger';
import { resolveViewport } from '@/core/screenshot/geometry';
import { renderScreenshot } from '@/core/screenshot/render';

const DOCX_MAX_IMAGE_WIDTH = 654;
const DOCX_MAX_IMAGE_HEIGHT = 410; // full content width, 2 steps fill the A4 page
const DOCX_STEP_IMAGE_MAX_HEIGHT = 780; // one step per page: text plus a tall screenshot
const DOCX_FONT_FAMILY = 'Helvetica';

const MM = 56.7;
const dxa = (mm: number) => Math.round(mm * MM);
const px = (mm: number) => Math.round((mm / 25.4) * 96);

const MARGIN_MM = 18.5;
const CONTENT_MM = 210 - MARGIN_MM * 2;
const LOGO_MAX_W = px(34);
const LOGO_MAX_H = px(15);
const BLOCK_SPACING_AFTER = 200;
const BLOCK_RULE_SIZE = 6;
const HEADING_SIZE = 28;
const CALLOUT_SIZE = 22;
const CALLOUT_BAR_SIZE = 18;
const CALLOUT_PAD_X_MM = 3;

const INK = '1E1B4B';
const MUTED = '6B7280';
const HAIR = 'E5E7EB';

const bare = (hex: string) => hex.slice(1).toUpperCase();

/** Scale screenshot to fit page bounds without upscaling or distorting. */
export function fitDocxImageSize(
  screenshotWidth: number,
  screenshotHeight: number,
  leftIndent = 0,
  maxHeight = DOCX_MAX_IMAGE_HEIGHT,
  upscale = false,
): { width: number; height: number } {
  const maxWidth = DOCX_MAX_IMAGE_WIDTH - Math.round(leftIndent / 20);
  const scale = Math.min(maxWidth / screenshotWidth, maxHeight / screenshotHeight, upscale ? Infinity : 1);
  return {
    width: Math.max(1, Math.round(screenshotWidth * scale)),
    height: Math.max(1, Math.round(screenshotHeight * scale)),
  };
}

function label(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 120 },
    children: [new TextRun({ text, bold: true, color: MUTED, size: 15, font: DOCX_FONT_FAMILY })],
  });
}

function buildLogoParagraph(brand: Branding): Paragraph | null {
  if (!brand.logo) return null;
  try {
    const { width, height } = fitLogo(brand.logo, LOGO_MAX_W, LOGO_MAX_H);
    return new Paragraph({
      spacing: { before: 240 },
      children: [
        new ImageRun({ type: 'png', data: dataUrlToBytes(brand.logo.dataUrl), transformation: { width, height } }),
      ],
    });
  } catch (err) {
    logger.warn('DOCX: failed to embed brand logo', err);
    return null;
  }
}

function buildCover(guide: Guide, steps: Step[], domain: string | null, brand: Branding): Paragraph[] {
  const accent = bare(brand.accent);
  const out: Paragraph[] = [
    new Paragraph({
      spacing: { after: 360 },
      children: [
        new TextRun({ text: 'Руководство пользователя', bold: true, color: MUTED, size: 16, font: DOCX_FONT_FAMILY }),
      ],
    }),
    new Paragraph({
      children: [new TextRun({ text: guide.title, bold: true, color: INK, size: 60, font: DOCX_FONT_FAMILY })],
    }),
    ...(guide.description
      ? [
          new Paragraph({
            spacing: { before: 220 },
            children: [new TextRun({ text: guide.description, color: MUTED, size: 22, font: DOCX_FONT_FAMILY })],
          }),
        ]
      : []),
  ];

  const logo = buildLogoParagraph(brand);
  if (logo) out.push(logo);

  out.push(
    new Paragraph({
      spacing: { before: 200, after: 280 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: INK, space: 4 } },
      children: [],
    }),
  );

  out.push(label(i18n.t('export.steps').toUpperCase()));
  out.push(
    new Paragraph({
      children: [
        new TextRun({
          text: String(actionSteps(steps).length).padStart(2, '0'),
          bold: true,
          color: accent,
          size: 60,
          font: DOCX_FONT_FAMILY,
        }),
      ],
    }),
  );
  out.push(label(i18n.t('export.created').toUpperCase()));
  out.push(
    new Paragraph({
      children: [new TextRun({ text: formatDate(guide.createdAt), color: INK, size: 22, font: DOCX_FONT_FAMILY })],
    }),
  );
  if (domain) {
    out.push(label(i18n.t('export.source').toUpperCase()));
    out.push(
      new Paragraph({
        children: [
          new ExternalHyperlink({
            link: `https://${domain}`,
            children: [new TextRun({ text: domain, color: accent, size: 22, font: DOCX_FONT_FAMILY })],
          }),
        ],
      }),
    );
  }

  return out;
}

async function buildImageParagraph(
  screenshot: Screenshot,
  stepIndex: number,
  scale: number,
): Promise<Paragraph | null> {
  try {
    const arrayBuffer = await blobToArrayBuffer(await renderScreenshot(screenshot, { format: 'image/png' }));
    const viewport = resolveViewport(screenshot);
    const fitted = fitDocxImageSize(viewport.width, viewport.height, 0, DOCX_STEP_IMAGE_MAX_HEIGHT, true);
    const width = Math.max(1, Math.round(fitted.width * scale));
    const height = Math.max(1, Math.round(fitted.height * scale));

    return new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 120 },
      children: [new ImageRun({ type: 'png', data: new Uint8Array(arrayBuffer), transformation: { width, height } })],
    });
  } catch (err) {
    logger.warn('DOCX: failed to render screenshot for step', stepIndex, err);
    return null;
  }
}

function buildHeadingParagraph(step: Step): Paragraph {
  return new Paragraph({
    border: { bottom: { style: BorderStyle.SINGLE, size: BLOCK_RULE_SIZE, color: INK, space: 4 } },
    children: [
      new TextRun({ text: step.description, bold: true, color: INK, size: HEADING_SIZE, font: DOCX_FONT_FAMILY }),
    ],
  });
}

function buildCalloutParagraph(step: Step): Paragraph {
  const accent = calloutAccent(step);

  return new Paragraph({
    spacing: { before: 120, after: 120 },
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: bare(tint(accent)) },
    border: { left: { style: BorderStyle.SINGLE, size: CALLOUT_BAR_SIZE, color: bare(accent), space: 8 } },
    indent: { left: dxa(CALLOUT_PAD_X_MM), right: dxa(CALLOUT_PAD_X_MM) },
    children: [new TextRun({ text: step.description, color: INK, size: CALLOUT_SIZE, font: DOCX_FONT_FAMILY })],
  });
}

function buildTextBlockParagraphs(step: Step): Paragraph[] {
  return step.description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const bullet = /^[-*•]\s+/.exec(line);
      return new Paragraph({
        spacing: { before: 80, after: 100 },
        ...(bullet ? { bullet: { level: 0 } } : {}),
        children: [
          new TextRun({
            text: bullet ? line.slice(bullet[0].length) : line,
            color: INK,
            size: 22,
            font: DOCX_FONT_FAMILY,
          }),
        ],
      });
    });
}

async function buildStepParagraphs(
  step: Step,
  number: number,
  screenshot: Screenshot | undefined,
  brand: Branding,
  opts: ExportOptions,
): Promise<Paragraph[]> {
  const accent = bare(brand.accent);
  const stepNumber = String(number).padStart(2, '0');
  const stepCtx = opts.stepUrls ? stepContext(step, 64) : null;

  const [lead = '', ...more] = step.description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const heading = new Paragraph({
    spacing: { after: 140 },
    keepNext: true,
    children: [
      new TextRun({ text: stepNumber, bold: true, color: accent, size: 52, font: DOCX_FONT_FAMILY }),
      new TextRun({ text: `   ${lead}`, bold: true, color: INK, size: 22, font: DOCX_FONT_FAMILY }),
      ...(stepCtx
        ? [
            new TextRun({ text: '   ·   ', color: MUTED, size: 18, font: DOCX_FONT_FAMILY }),
            stepCtx.href
              ? new ExternalHyperlink({
                  link: stepCtx.href,
                  children: [
                    new TextRun({
                      text: stepCtx.label,
                      color: accent,
                      underline: { type: UnderlineType.SINGLE, color: accent },
                      size: 18,
                      font: DOCX_FONT_FAMILY,
                    }),
                  ],
                })
              : new TextRun({ text: stepCtx.label, color: accent, size: 18, font: DOCX_FONT_FAMILY }),
          ]
        : []),
    ],
  });

  const out: Paragraph[] = [heading];
  for (const line of more) {
    out.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: line, color: INK, size: 22, font: DOCX_FONT_FAMILY })],
      }),
    );
  }

  const imageParagraph = screenshot ? await buildImageParagraph(screenshot, step.index, 1) : null;
  if (imageParagraph) out.push(imageParagraph);

  return out;
}

function buildFooter(brand: Branding): Footer {
  const children: TextRun[] = [
    new TextRun({ text: brand.footer, color: MUTED, size: 16, font: DOCX_FONT_FAMILY }),
    new TextRun({
      text: `\t${brand.attribution ? i18n.t('export.madeWith') : ''}\t`,
      color: MUTED,
      size: 16,
      font: DOCX_FONT_FAMILY,
    }),
    new TextRun({
      children: [PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES],
      color: MUTED,
      size: 16,
      font: DOCX_FONT_FAMILY,
    }),
  ];

  return new Footer({
    children: [
      new Paragraph({
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: HAIR, space: 6 } },
        tabStops: [
          { type: 'center', position: dxa(CONTENT_MM / 2) },
          { type: 'right', position: dxa(CONTENT_MM) },
        ],
        children,
      }),
    ],
  });
}

function buildHeader(guide: Guide, brand: Branding, withLogo: boolean): Header {
  const titleRun = new TextRun({ text: guide.title, bold: true, color: INK, size: 16, font: DOCX_FONT_FAMILY });
  const rule = { bottom: { style: BorderStyle.SINGLE, size: 4, color: HAIR, space: 4 } } as const;

  if (!withLogo || !brand.logo) {
    return new Header({
      children: [new Paragraph({ border: rule, children: [titleRun] })],
    });
  }

  const { width, height } = fitLogo(brand.logo, px(18), px(7));
  return new Header({
    children: [
      new Paragraph({
        border: rule,
        tabStops: [{ type: 'right', position: dxa(CONTENT_MM) }],
        children: [
          titleRun,
          new TextRun({ text: '\t', size: 16 }),
          new ImageRun({ type: 'png', data: dataUrlToBytes(brand.logo.dataUrl), transformation: { width, height } }),
        ],
      }),
    ],
  });
}

export async function exportGuideAsDOCX(
  guide: Guide,
  steps: Step[],
  screenshots: Map<string, Screenshot>,
  options?: ExportOptions,
  _transcripts?: readonly GuideTranscript[],
): Promise<Blob> {
  const opts = options ?? (await loadExportOptions());
  const domain = extractDomain(steps);
  const brand = await loadBranding();

  const children: Paragraph[] = opts.cover
    ? buildCover(guide, steps, domain, brand)
    : guide.description
      ? [
          new Paragraph({
            spacing: { after: 320 },
            children: [new TextRun({ text: guide.description, color: MUTED, size: 22, font: DOCX_FONT_FAMILY })],
          }),
        ]
      : [];
  const numbers = stepNumbers(steps);

  for (const step of steps) {
    if (isBlock(step)) {
      if (step.blockType === 'heading') children.push(buildHeadingParagraph(step));
      else if (step.blockType === 'callout') children.push(buildCalloutParagraph(step));
      else children.push(...buildTextBlockParagraphs(step));
      children.push(new Paragraph({ spacing: { after: BLOCK_SPACING_AFTER }, children: [] }));
      continue;
    }
    children.push(
      ...(await buildStepParagraphs(
        step,
        numbers.get(step.id) ?? 0,
        opts.screenshots ? screenshots.get(step.id) : undefined,
        brand,
        opts,
      )),
    );
    children.push(new Paragraph({ spacing: { after: 180 }, children: [] }));
  }

  const doc = new Document({
    styles: { default: { document: { run: { font: DOCX_FONT_FAMILY } } } },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: dxa(MARGIN_MM),
              bottom: dxa(MARGIN_MM),
              left: dxa(MARGIN_MM),
              right: dxa(MARGIN_MM),
            },
          },
        },
        headers: {
          default: buildHeader(guide, brand, true),
        },
        footers: {
          default: buildFooter(brand),
        },
        children,
      },
    ],
  });

  return await Packer.toBlob(doc);
}
