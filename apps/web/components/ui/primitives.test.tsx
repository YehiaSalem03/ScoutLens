import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { BoardSection } from './BoardSection';
import { Dialog } from './Dialog';
import { HalfwayDivider } from './HalfwayDivider';
import { MagnetToken, initialsOf } from './MagnetToken';
import { ProgressBar } from './ProgressBar';

describe('MagnetToken', () => {
  it('shows initials but names the player for assistive tech', () => {
    render(<MagnetToken name="Jamie Vardy" tone="red" />);
    expect(screen.getByText('JV')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Jamie Vardy')).toHaveClass('sr-only');
  });

  it('uses a label in place of the name, and a link when given an href', () => {
    render(
      <MagnetToken
        name="Riyad Mahrez"
        tone="blue"
        href="/players/3"
        label="Riyad Mahrez, winger"
      />,
    );
    const link = screen.getByRole('link', { name: 'Riyad Mahrez, winger' });
    expect(link).toHaveAttribute('href', '/players/3');
    expect(link).toHaveAttribute('data-tone', 'blue');
  });

  it('takes the first and last word for initials', () => {
    expect(initialsOf('Harry Edward Kane')).toBe('HK');
    expect(initialsOf('Hulk')).toBe('H');
    expect(initialsOf('  ')).toBe('');
  });
});

function Harness({ variant }: { variant?: 'center' | 'sheet' | 'dock' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="Example" {...(variant ? { variant } : {})}>
        <button type="button">Inside</button>
      </Dialog>
    </>
  );
}

describe('Dialog', () => {
  it('is named by its title, marks itself modal, and restores focus on Escape', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open it' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Example' });
    expect(dialog).toHaveAttribute('data-scoutlens-modal');
    expect(screen.getByRole('button', { name: 'Inside' })).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(opener).toHaveFocus();
  });

  it('traps Tab inside a modal variant', async () => {
    const user = userEvent.setup();
    render(<Harness variant="sheet" />);
    await user.click(screen.getByRole('button', { name: 'Open it' }));
    await user.tab();
    await user.tab();
    expect(screen.getByRole('dialog', { name: 'Example' })).toContainElement(
      document.activeElement as HTMLElement,
    );
  });

  it('a docked variant is not modal and stays open when the page is clicked', async () => {
    const user = userEvent.setup();
    render(<Harness variant="dock" />);
    await user.click(screen.getByRole('button', { name: 'Open it' }));
    expect(screen.getByRole('dialog', { name: 'Example' })).not.toHaveAttribute(
      'data-scoutlens-modal',
    );
    await user.click(document.body);
    expect(screen.getByRole('dialog', { name: 'Example' })).toBeVisible();
  });
});

describe('board structure pieces', () => {
  it('BoardSection labels its region with the heading and shows the finding', () => {
    render(
      <BoardSection title="Shooting" finding="Takes shots from good places.">
        <p>body</p>
      </BoardSection>,
    );
    expect(screen.getByRole('region', { name: 'Shooting' })).toHaveTextContent(
      'Takes shots from good places.',
    );
  });

  it('HalfwayDivider is hidden from assistive tech', () => {
    const { container } = render(<HalfwayDivider />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('ProgressBar reports a value, or runs with none', () => {
    const { rerender } = render(<ProgressBar label="Updating" value={40} />);
    expect(screen.getByRole('progressbar', { name: 'Updating' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    rerender(<ProgressBar label="Updating" />);
    expect(screen.getByRole('progressbar', { name: 'Updating' })).not.toHaveAttribute(
      'aria-valuenow',
    );
  });
});
