import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { makeCaseStudy } from '@/test/case-study';
import { PickBoard } from './PickBoard';
import { pickBoardData } from './pick-board-data';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const study = makeCaseStudy();
const data = pickBoardData(study);
const show = () => render(<PickBoard data={data}>{null}</PickBoard>);
const magnets = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>('[data-part="pick"]'),
];
const listed = (rule: 'scoutlens' | 'goals_assists') =>
  data.magnets.filter((m) => m.ranks[rule] !== undefined);

describe('pick board', () => {
  it('keeps a shared player in place when the list is switched', async () => {
    const { container } = show();
    expect(magnets(container)).toHaveLength(listed('scoutlens').length);
    const shared = listed('goals_assists').find((m) => m.ranks.scoutlens !== undefined)!;
    const place = () =>
      container.querySelector(`[data-player="${shared.id}"]`)!.getAttribute('style');
    const before = place();

    await userEvent.click(screen.getByRole('radio', { name: 'Goals plus assists' }));
    expect(magnets(container)).toHaveLength(listed('goals_assists').length);
    expect(place()).toBe(before);
    expect(container.querySelector('[data-tone="blue"]')).toBeInTheDocument();
  });

  it('opens a player by keyboard, with ranks and a profile link, and closes on Escape', async () => {
    show();
    const first = listed('scoutlens')[0]!;
    const button = screen.getByRole('button', { name: first.label });
    button.focus();
    const card = within(await screen.findByRole('group', { name: first.name }));
    expect(card.getByText(first.hit ? 'Hit' : 'Miss')).toBeVisible();
    expect(card.getByText(first.ranks.scoutlens!)).toBeVisible();
    expect(card.getByText(first.percentile)).toBeVisible();
    await userEvent.tab();
    expect(card.getByRole('link', { name: caseStudyStrings.whole.profile })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: first.name })).not.toBeInTheDocument();
  });

  it('opens on tap, shows one player at a time and closes on a tap outside', async () => {
    show();
    const [first, second] = listed('scoutlens');
    await userEvent.click(screen.getByRole('button', { name: first!.label }));
    expect(screen.getByRole('group', { name: first!.name })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: second!.label }));
    expect(screen.queryByRole('group', { name: first!.name })).not.toBeInTheDocument();
    await userEvent.click(document.body);
    expect(screen.queryByRole('group', { name: second!.name })).not.toBeInTheDocument();
  });

  it('lists who barely played and the goalkeepers under the board', () => {
    show();
    const scoutlens = data.lists[0]!;
    expect(scoutlens.notScored).toHaveLength(3);
    for (const name of [...scoutlens.bench, ...scoutlens.notScored])
      expect(screen.getByText(name)).toBeVisible();
  });
});
