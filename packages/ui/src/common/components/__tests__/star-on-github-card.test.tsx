// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { configureUi } from '../../../env';
import { StarOnGithubCard } from '../StarOnGithubCard';

describe('StarOnGithubCard', () => {
  it('asks for a star and opens the ClickFlow repository', async () => {
    const createTab = vi.fn().mockResolvedValue(null);
    configureUi({
      tabs: { create: createTab },
      ai: {
        rewriteSelection: vi.fn(),
        describeGuide: vi.fn(),
      },
    });

    render(<StarOnGithubCard />);

    expect(screen.getByText('settings.starCtaTitle')).toBeInTheDocument();
    expect(screen.getByText('settings.starCtaMessage')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'settings.starOnGithub' }));
    expect(createTab).toHaveBeenCalledWith('https://github.com/suprasystems-ru/clickflow');
  });
});
