import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const share = vi.hoisted(() => ({ copyLink: vi.fn().mockResolvedValue(true) }));
vi.mock('@/lib/share', () => share);

import { ShareButton } from './ShareButton';

describe('ShareButton', () => {
  beforeEach(() => share.copyLink.mockClear());

  it('is a button named "Copy link" that copies the current page', async () => {
    render(<ShareButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(share.copyLink).toHaveBeenCalledWith(undefined);
  });

  it('copies an explicit address when given one', async () => {
    render(<ShareButton url="https://example.test/a" />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(share.copyLink).toHaveBeenCalledWith('https://example.test/a');
  });
});
