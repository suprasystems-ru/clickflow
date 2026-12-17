// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ClickFlowLogo } from '../ClickFlowLogo';

describe('ClickFlowLogo', () => {
  it('draws the Cursor C lockup with the coral cursor over the C', () => {
    const { container } = render(<ClickFlowLogo />);
    const logo = screen.getByRole('img', { name: 'ClickFlow' });

    expect(logo.getAttribute('viewBox')).toBe('0 0 430 124');
    expect(logo.querySelector('text')?.textContent).toBe('ClickFlow');
    expect(logo.querySelector('text')?.getAttribute('fill')).toBe('#101935');

    const cursor = container.querySelector('path');
    expect(cursor?.getAttribute('d')).toBe('M4 2 L20 12 L12.4 13.4 L9 21 Z');
    expect(cursor?.getAttribute('fill')).toBe('#FF5A36');
    expect(cursor?.getAttribute('transform')).toBe('translate(16,14) rotate(-14) scale(2.4)');
  });

  it('switches to the cream wordmark and ink cursor outline on a dark background', () => {
    const { container } = render(<ClickFlowLogo tone="cream" />);

    expect(container.querySelector('text')?.getAttribute('fill')).toBe('#FAF7F2');
    expect(container.querySelector('path')?.getAttribute('stroke')).toBe('#101935');
  });
});
