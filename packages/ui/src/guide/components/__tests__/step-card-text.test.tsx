// @vitest-environment jsdom

import type { Step } from '@clickflow/core/guides/types';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../../../components/ui/tooltip';

vi.mock('@clickflow/core/guides/service', () => ({
  replaceScreenshot: vi.fn(),
  restoreNarratedDescription: vi.fn(),
}));
vi.mock('@clickflow/core/screenshot/render', () => ({ imageDimensions: vi.fn(), renderScreenshot: vi.fn() }));

import { StepCard } from '../StepCard';

const textStep: Step = {
  id: 's-text',
  guideId: 'g1',
  index: 0,
  description: 'Проверьте карточку контрагента',
  action: 'text',
  url: '',
  timestamp: 1,
  descriptionSource: 'ai',
};

describe('StepCard for a text-only step', () => {
  it('shows the generated text without a missing-screenshot placeholder', () => {
    render(
      <TooltipProvider>
        <StepCard step={textStep} number={1} screenshot={undefined} readOnly />
      </TooltipProvider>,
    );

    expect(screen.getByText('Проверьте карточку контрагента')).toBeTruthy();
    expect(screen.queryByText('editor.noScreenshot')).toBeNull();
    expect(screen.queryByText('screenshotView.addImage')).toBeNull();
  });
});
