// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GuideTitleHeading } from '../GuideTitleHeading';

describe('GuideTitleHeading', () => {
  it('keeps the title in the same font as the writing animation', () => {
    render(<GuideTitleHeading>Создание сделки</GuideTitleHeading>);

    const title = screen.getByRole('heading', { level: 1 });
    expect(title.className).toContain('guide-title-font');
    expect(title.className).toContain('text-[32px]');
    expect(title.className).toContain('font-extrabold');
  });
});
