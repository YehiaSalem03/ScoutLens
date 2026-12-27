import { render, screen, waitFor, within } from '@testing-library/react';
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
  it('switches to the combined list when its link is followed, also a second time', async () => {
    const { container } = render(
      <>
        <a href={`#${data.combinedAnchor}`}>See it</a>
        <PickBoard data={data}>{null}</PickBoard>
      </>,
    );
    const combined = () => container.querySelector('input[value="combined"]');
    expect(combined()).not.toBeChecked();
    await userEvent.click(screen.getByRole('link', { name: 'See it' }));
    await waitFor(() => expect(combined()).toBeChecked());
    await userEvent.click(screen.getByRole('radio', { name: 'Goals plus assists' }));
    expect(combined()).not.toBeChecked();
    await userEvent.click(screen.getByRole('link', { name: 'See it' }));
    await waitFor(() => expect(combined()).toBeChecked());
    window.location.hash = '';
  });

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

  it('shows the list added later, with where each name came from', async () => {
    const { container } = show();
    expect(container.querySelector('[data-part="sources"]')).not.toBeInTheDocument();
    const combined = data.lists.at(-1)!;
    await userEvent.click(
      screen.getByRole('radio', {
        name: `${caseStudyStrings.rules.combined} ${caseStudyStrings.addedLater}`,
      }),
    );
    const sources = container.querySelector<HTMLElement>('[data-part="sources"]')!;
    const { from } = caseStudyStrings.whole;
    expect(
      within(sources)
        .getAllByRole('heading')
        .map((h) => h.textContent),
    ).toEqual([from.both, from.scoutlens, from.goals_assists]);
    expect(within(sources).getAllByRole('listitem')).toHaveLength(
      combined.sources!.reduce((n, s) => n + s.names.length, 0),
    );

    const theirs = data.magnets.find((m) => m.source === from.goals_assists)!;
    await userEvent.click(screen.getByRole('button', { name: theirs.label }));
    const card = within(screen.getByRole('group', { name: theirs.name }));
    expect(card.getByText(from.goals_assists)).toBeVisible();
    expect(card.getByText(theirs.ranks.combined!)).toBeVisible();
  });

  it('keeps the combined place off the cards of the other lists', async () => {
    show();
    const first = data.magnets.find((m) => m.ranks.scoutlens && m.ranks.combined)!;
    await userEvent.click(screen.getByRole('button', { name: first.label }));
    const card = within(screen.getByRole('group', { name: first.name }));
    expect(card.queryByText(first.ranks.combined!)).not.toBeInTheDocument();
    expect(card.queryByText(first.source!)).not.toBeInTheDocument();
  });

  it('lists who barely played and the goalkeepers under the board', () => {
    show();
    const scoutlens = data.lists[0]!;
    expect(scoutlens.notScored).toHaveLength(3);
    for (const name of [...scoutlens.bench, ...scoutlens.notScored])
      expect(screen.getByText(name)).toBeVisible();
  });
});
