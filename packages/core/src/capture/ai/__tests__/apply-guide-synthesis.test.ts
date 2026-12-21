import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  globalThis.BroadcastChannel = class BroadcastChannel {
    name: string;
    constructor(name: string) {
      this.name = name;
    }
    postMessage() {}
    addEventListener() {}
    removeEventListener() {}
    close() {}
    onmessage = null;
    onmessageerror = null;
    dispatchEvent() {
      return true;
    }
  } as unknown as typeof BroadcastChannel;
});

import { db } from '@/core/guides/db';
import type { Guide, Step } from '@/core/guides/types';
import { applyGuideSynthesis } from '../apply-guide-synthesis';

function makeStep(overrides: Partial<Step> & { id: string }): Step {
  return {
    guideId: 'g1',
    index: 0,
    description: 'Старый текст',
    action: 'click',
    url: 'https://example.com',
    timestamp: 1000,
    ...overrides,
  };
}

async function seedGuide(id: string, steps: Step[]): Promise<Guide> {
  const guide: Guide = {
    id,
    title: 'Старое название',
    description: 'Старое введение',
    createdAt: 100,
    updatedAt: 100,
    stepIds: steps.map((step) => step.id),
    starred: false,
    deletedAt: null,
  };
  await db.guides.add(guide);
  await db.steps.bulkAdd(steps.map((step, index) => ({ ...step, guideId: id, index })));
  return guide;
}

async function storedSteps(guideId: string): Promise<Step[]> {
  return db.steps.where('guideId').equals(guideId).sortBy('index');
}

beforeEach(async () => {
  await db.guides.clear();
  await db.steps.clear();
});

afterEach(async () => {
  await db.guides.clear();
  await db.steps.clear();
});

describe('applyGuideSynthesis', () => {
  it('clears the pending flag on every step it rewrites, even when the text does not change', async () => {
    await seedGuide('g1', [
      makeStep({ id: 's1', description: 'Old step 1', aiPending: true }),
      makeStep({ id: 's2', description: 'Old step 2', aiPending: true }),
    ]);

    await applyGuideSynthesis('g1', {
      title: 'New title',
      intro: '',
      summary: '',
      steps: [
        { stepId: 's1', description: 'Old step 1', delete: false },
        { stepId: 's2', description: 'New step 2', delete: false },
      ],
    });

    expect((await db.steps.get('s1'))?.aiPending).toBe(false);
    expect((await db.steps.get('s2'))?.aiPending).toBe(false);
  });

  it('updates matched steps, deletes doomed ones and stores the summary as a final callout', async () => {
    await seedGuide('g1', [
      makeStep({ id: 's1', description: 'Старый шаг 1', screenshotId: 'shot-1' }),
      makeStep({ id: 's2', description: 'Лишний попап', screenshotId: 'shot-2' }),
      makeStep({ id: 's3', description: 'Старый шаг 3', screenshotId: 'shot-3' }),
    ]);

    await applyGuideSynthesis('g1', {
      title: 'Новое название',
      intro: 'Новое введение',
      summary: 'Проверяйте реквизиты перед отправкой.',
      steps: [
        { stepId: 's1', description: 'Откройте карточку', delete: false },
        { stepId: 's2', description: 'Попап', delete: true },
        { stepId: 's3', description: 'Сохраните договор', delete: false },
      ],
    });

    const guide = await db.guides.get('g1');
    expect(guide?.title).toBe('Новое название');
    expect(guide?.description).toBe('Новое введение');

    const steps = await storedSteps('g1');
    expect(
      steps.map((step) => ({
        id: step.id === 's1' || step.id === 's3' ? step.id : 'summary',
        description: step.description,
      })),
    ).toEqual([
      { id: 's1', description: 'Откройте карточку' },
      { id: 's3', description: 'Сохраните договор' },
      { id: 'summary', description: 'Проверяйте реквизиты перед отправкой.' },
    ]);
    expect(steps[2]!.blockType).toBe('callout');
    expect(steps[2]!.descriptionSource).toBe('ai');
    expect(steps.map((step) => step.index)).toEqual([0, 1, 2]);
    expect(guide?.stepIds).toEqual(steps.map((step) => step.id));
  });

  it('creates text-only steps from speech when the guide has no screenshots', async () => {
    await seedGuide('g1', []);

    await applyGuideSynthesis('g1', {
      title: 'Как оформить договор',
      intro: 'Разбираем порядок оформления.',
      summary: 'Главное — проверить реквизиты.',
      steps: [
        { stepId: '', description: 'Проверьте карточку контрагента', delete: false },
        { stepId: '', description: 'Заполните реквизиты договора', delete: false },
      ],
    });

    const guide = await db.guides.get('g1');
    expect(guide?.title).toBe('Как оформить договор');
    expect(guide?.description).toBe('Разбираем порядок оформления.');

    const steps = await storedSteps('g1');
    expect(
      steps.map((step) => ({
        description: step.description,
        action: step.action,
        hasScreenshot: step.screenshotId !== undefined,
        source: step.descriptionSource,
      })),
    ).toEqual([
      {
        description: 'Проверьте карточку контрагента',
        action: 'text',
        hasScreenshot: false,
        source: 'ai',
      },
      {
        description: 'Заполните реквизиты договора',
        action: 'text',
        hasScreenshot: false,
        source: 'ai',
      },
      {
        description: 'Главное — проверить реквизиты.',
        action: 'callout',
        hasScreenshot: false,
        source: 'ai',
      },
    ]);
    expect(steps.map((step) => step.index)).toEqual([0, 1, 2]);
    expect(guide?.stepIds).toEqual(steps.map((step) => step.id));
  });

  it('refines speech text blocks in place and never deletes them even if marked deleted', async () => {
    await seedGuide('g1', [
      makeStep({ id: 's1', screenshotId: 'shot-1' }),
      makeStep({
        id: 'b1',
        blockType: 'text',
        action: 'text',
        description: 'Сырая речь без скриншота',
        descriptionSource: 'narration',
        url: '',
        timestamp: 2000,
        transcriptStart: 2,
        transcriptEnd: 4,
      }),
      makeStep({ id: 's2', screenshotId: 'shot-2', timestamp: 5000 }),
    ]);

    await applyGuideSynthesis('g1', {
      title: 'Название',
      intro: 'Введение',
      summary: '',
      steps: [
        { stepId: 's1', description: 'Первый шаг', delete: false },
        { stepId: 'b1', description: 'Отредактированное пояснение.', delete: false },
        { stepId: 's2', description: 'Второй шаг', delete: false },
      ],
    });

    let steps = await storedSteps('g1');
    expect(steps.map((step) => step.id)).toEqual(['s1', 'b1', 's2']);
    expect(steps.find((step) => step.id === 'b1')?.description).toBe('Отредактированное пояснение.');
    expect(steps.find((step) => step.id === 'b1')?.blockType).toBe('text');
    expect(steps.find((step) => step.id === 'b1')?.descriptionSource).toBe('ai');

    await applyGuideSynthesis('g1', {
      title: 'Название',
      intro: 'Введение',
      summary: '',
      steps: [
        { stepId: 's1', description: 'Первый шаг', delete: false },
        { stepId: 'b1', description: '', delete: true },
        { stepId: 's2', description: 'Второй шаг', delete: false },
      ],
    });

    steps = await storedSteps('g1');
    expect(steps.map((step) => step.id)).toEqual(['s1', 'b1', 's2']);
    expect(steps.find((step) => step.id === 'b1')?.description).toBe('Отредактированное пояснение.');
  });

  it('keeps manually authored heading and callout blocks while refining steps and text blocks', async () => {
    await seedGuide('g1', [
      makeStep({ id: 'h1', blockType: 'heading', action: 'heading', description: 'Раздел', url: '' }),
      makeStep({ id: 's1', screenshotId: 'shot-1', timestamp: 2000 }),
      makeStep({ id: 'c1', blockType: 'callout', action: 'callout', description: 'Примечание', url: '' }),
      makeStep({ id: 'b1', blockType: 'text', action: 'text', description: 'Сырой текст', url: '', timestamp: 3000 }),
    ]);

    await applyGuideSynthesis('g1', {
      title: 'Название',
      intro: 'Введение',
      summary: '',
      steps: [
        { stepId: 's1', description: 'Шаг', delete: false },
        { stepId: 'b1', description: 'Отредактированный текст', delete: false },
      ],
    });

    const steps = await storedSteps('g1');
    expect(steps.map((step) => step.id)).toEqual(['h1', 's1', 'c1', 'b1']);
    expect(steps.find((step) => step.id === 'h1')?.description).toBe('Раздел');
    expect(steps.find((step) => step.id === 'c1')?.description).toBe('Примечание');
    expect(steps.find((step) => step.id === 'b1')?.description).toBe('Отредактированный текст');
  });

  it('updates the existing AI summary callout instead of adding a duplicate on regeneration', async () => {
    await seedGuide('g1', [
      makeStep({ id: 's1', screenshotId: 'shot-1' }),
      makeStep({
        id: 'summary',
        blockType: 'callout',
        action: 'callout',
        calloutVariant: 'info',
        description: 'Старые итоги',
        descriptionSource: 'ai',
        url: '',
      }),
    ]);

    await applyGuideSynthesis('g1', {
      title: 'Название',
      intro: 'Введение',
      summary: 'Новые итоги',
      steps: [{ stepId: 's1', description: 'Обновлённый шаг', delete: false }],
    });

    const steps = await storedSteps('g1');
    expect(steps.filter((step) => step.blockType === 'callout')).toHaveLength(1);
    expect(steps.find((step) => step.blockType === 'callout')?.description).toBe('Новые итоги');
    expect(steps.map((step) => step.index)).toEqual([0, 1]);
  });
});
