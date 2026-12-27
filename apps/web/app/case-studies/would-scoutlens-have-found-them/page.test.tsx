import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCaseStudy, makeCaseStudyResult, noCaseStudy } from '@/test/case-study';
import {
  COMBINED_ANCHOR,
  combinedRecord,
  headToHead,
  hitsOnlyBy,
  landingOrder,
  officialRecord,
  shortAnswer,
} from '@/components/case-study/story';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';
import CaseStudyRoute from './page';

const fetchCaseStudy = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchCaseStudy: () => fetchCaseStudy(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const study = makeCaseStudy();
const S = caseStudyStrings;
const show = async () => render(await CaseStudyRoute());
/** The fixture's combined list made better than both lists. */
const better = {
  ...study,
  rates: study.rates.map((r) => (r.rule === 'combined' ? { ...r, hits: 12 } : r)),
};
/** No hit of ScoutLens's own, so the page leads with the question. */
const nothingFound = { ...study, picks: study.picks.filter((p) => p.rule !== 'scoutlens') };

describe('case study page', () => {
  beforeEach(() => {
    fetchCaseStudy.mockReset();
    fetchCaseStudy.mockResolvedValue(makeCaseStudyResult(study));
  });

  it('puts what was found and the official result first, then the parts in order', async () => {
    const { container } = await show();
    expect(screen.getByRole('heading', { level: 1, name: S.story.headline(2) })).toBeVisible();
    expect(screen.getByText(S.story.official(officialRecord(study)))).toBeVisible();
    expect(screen.getByText(/Both were in the top third/)).toHaveTextContent(
      S.story.featured('1 January 2001', ['Sam Cedar', 'Sam Gorse'], study.hit_percentile),
    );
    expect(screen.getByRole('link', { name: S.story.seePlayers(3) })).toHaveAttribute(
      'href',
      '#case-players',
    );
    expect(screen.getByRole('img', { name: /statsbomb/i })).toBeVisible();
    expect(screen.getByText(answerText(shortAnswer(study)))).toBeVisible();
    const asked = container.querySelector<HTMLElement>('[data-part="asked"]')!;
    expect(asked).toHaveTextContent(
      S.story.asked(landingOrder(study.players).map((p) => p.player_name)),
    );
    expect(asked).toHaveTextContent(S.question('1 January 2001', 90, 110));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      S.finds.heading,
      S.steps.heading('1 January 2001'),
      S.title,
      S.whole.heading(15),
      S.wrong.heading,
      S.method.heading,
    ]);
  });

  it('counts each list in words and dots, the combined one only when it is better', async () => {
    const { container, unmount } = await show();
    const tallyText = () =>
      within(container.querySelector<HTMLElement>('[data-part="tally"]')!)
        .getAllByRole('listitem')
        .map((li) => li.textContent);
    expect(tallyText()).toEqual([
      'ScoutLens11 of 15',
      'Goals plus assists10 of 15',
      'Random picksabout 5 of 15',
    ]);
    expect(container.querySelectorAll('[data-rule="scoutlens"] [data-dot="hit"]')).toHaveLength(11);
    expect(container.querySelector('[data-part="together"]')).not.toBeInTheDocument();
    unmount();

    fetchCaseStudy.mockResolvedValue(makeCaseStudyResult(better));
    const again = await show();
    const hero = again.container.querySelector<HTMLElement>('[data-part="question"]')!;
    expect(hero.querySelector('[data-part="tally"] li')).toHaveTextContent(
      `${S.story.tallyRows.combined}12 of 15${S.addedLater}`,
    );
    expect(hero.querySelector('[data-part="together"]')).toHaveTextContent(
      S.story.together(12, 15, combinedRecord(better)!.including),
    );
    expect(within(hero).getByRole('link', { name: S.story.seeCombined })).toHaveAttribute(
      'href',
      `#${COMBINED_ANCHOR}`,
    );
    expect(hero).toHaveTextContent('The official result is still Partly.');
  });

  it('names every find with its place and profile, and what it works both ways on', async () => {
    const { container } = await show();
    const section = container.querySelector<HTMLElement>('[data-part="finds"]')!;
    const links = within(section).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/players/990003?comp=9001_1');
    expect(links[0]).toHaveTextContent('Sam Cedar');
    expect(links[0]).toHaveTextContent('3rd of 8 centre-backs after 1 January');
    expect(links[1]).toHaveTextContent('3rd of 7 full-backs after 1 January');
    expect(section.querySelectorAll('[data-part="hit-magnet"]')).toHaveLength(2);
    expect(
      within(section).getByText(
        `${S.finds.placeNote(study.min_minutes_after)} ${S.cards.fullSeason}`,
      ),
    ).toBeVisible();
    // Both are on the most minutes list too, so no sentence says they were not.
    expect(section).not.toHaveTextContent('most minutes');
    expect(section).toHaveTextContent(S.finds.bothWays(hitsOnlyBy(study).length));
    expect(section).not.toHaveTextContent(S.finds.bestTogether);
  });

  it('says the two work best together only when they do, and who minutes missed', async () => {
    const unlisted = {
      ...better,
      picks: better.picks.filter((p) => p.rule !== 'most_minutes'),
    };
    fetchCaseStudy.mockResolvedValue(makeCaseStudyResult(unlisted));
    const { container } = await show();
    const section = container.querySelector('[data-part="finds"]')!;
    expect(section).toHaveTextContent(S.finds.notMinutes(2, 2));
    expect(section).toHaveTextContent(S.finds.bestTogether);
    expect(S.finds.notMinutes(11, 12)).toBe('11 of them were not on the most minutes list either.');
  });

  it('says how the test was kept honest and links the rules', async () => {
    const { container } = await show();
    const steps = container.querySelector<HTMLElement>('[data-part="steps"]')!;
    expect(
      within(steps)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Freeze', 'Hide', 'Check']);
    expect(steps).toHaveTextContent('ScoutLens saw only the 90 matches played before that date.');
    expect(steps).toHaveTextContent('The other 110 stayed hidden while it picked 15.');
    expect(steps).toHaveTextContent('who was in the top third for their position');
    expect(within(steps).getByRole('link', { name: S.steps.rulesLink })).toHaveAttribute(
      'href',
      expect.stringContaining('/blob/main/docs/case-study/PROTOCOL.md'),
    );
  });

  it('keeps the question and the short answer when nothing was found', async () => {
    fetchCaseStudy.mockResolvedValue(makeCaseStudyResult(nothingFound));
    const { container } = await show();
    expect(screen.getByRole('heading', { level: 1, name: S.title })).toBeVisible();
    expect(screen.getByText(answerText(shortAnswer(nothingFound)))).toBeVisible();
    expect(container.querySelector('[data-part="backdrop"]')).toBeInTheDocument();
    expect(container.querySelector('[data-part="tally"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-part="finds"]')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: S.board.heading(3) })).toBeVisible();
    expect(container.querySelector('[data-part="asked"]')).not.toBeInTheDocument();
  });

  it('draws the finished board in both orientations with a part for everything that moves', async () => {
    const { container } = await show();
    for (const orientation of ['horizontal', 'vertical']) {
      const svg = container.querySelector(`svg[data-orientation="${orientation}"]`)!;
      expect(svg.getAttribute('aria-label')).toContain(study.players[1]!.player_name);
      for (const part of ['magnet', 'trail', 'start-ring', 'cut', 'cut-label', 'stamp'])
        expect(svg.querySelectorAll(`[data-part="${part}"][data-player]`)).toHaveLength(3);
      // A ring only for the players who were hits.
      expect(svg.querySelectorAll('[data-part="ring"]')).toHaveLength(2);
      expect(svg.querySelector('[data-part="cover"]')).toHaveAttribute('opacity', '0');
      expect(svg.querySelector('[data-part="hit-line"]')).toBeInTheDocument();
    }
    const results = [...container.querySelectorAll('[data-part="result"]')];
    expect(results.map((r) => r.querySelector('[data-part="result-stamp"]')!.textContent)).toEqual(
      landingOrder(study.players).map((p) => S.stamps[p.label]),
    );
    expect(container.querySelector('[data-part="closing"]')).toHaveTextContent(S.closing(3, 2, 1));
  });

  it('says above or below the line, never hit or miss, of the named players', async () => {
    const { container } = await show();
    const board = container.querySelector('[data-part="stage"]')!.parentElement!;
    const said = [...board.querySelectorAll('svg[data-orientation]')].map((svg) =>
      svg.getAttribute('aria-label'),
    );
    for (const text of [...said, board.textContent]) {
      expect(text).toContain('below the line.');
      expect(text).not.toMatch(/a hit|a miss/);
    }
    for (const stamp of board.querySelectorAll('svg [data-part="stamp"]')) {
      const player = study.players.find((p) => p.key === stamp.getAttribute('data-player'))!;
      expect(stamp.textContent).toBe(S.stamps[player.label]);
    }
  });

  it('opens parts four and five with their counts and lists names by position', async () => {
    const { container } = await show();
    const counts = headToHead(study);
    expect([...container.querySelectorAll('[data-part="lead"]')].map((p) => p.textContent)).toEqual(
      [
        S.whole.lead(counts.hits, counts.picks, counts.theirHits, counts.shared),
        S.wrong.lead(counts.missed, counts.picks, counts.theirsOnly),
      ],
    );
    const lists = container.querySelector<HTMLElement>('[data-part="name-lists"]')!;
    expect(within(lists).getAllByText(S.cards.fullSeason)).toHaveLength(1);
    expect(lists.querySelectorAll('[data-part="position"]')).toHaveLength(10);
    expect(lists.querySelectorAll('[data-swatch="miss"]')).toHaveLength(counts.missed);
    expect(lists.querySelectorAll('[data-swatch="theirs"]')).toHaveLength(counts.theirsOnly);
    expect(container.querySelectorAll('[data-part="score-line"]')).toHaveLength(1);
  });

  it('gives each player a card with a profile link beside the full-season note', async () => {
    const { container } = await show();
    const cards = [...container.querySelectorAll<HTMLElement>('[data-part="card"]')];
    expect(cards).toHaveLength(3);
    const player = landingOrder(study.players)[0]!;
    const card = within(cards[0]!);
    expect(card.getByRole('link', { name: S.cards.profile(player.player_name) })).toHaveAttribute(
      'href',
      `/players/${player.player_id}?comp=${study.comp_season}`,
    );
    expect(card.getByText(S.cards.fullSeason)).toBeVisible();
  });

  it('shows every scoring, every check and the repository files', async () => {
    const { container } = await show();
    for (const view of ['vaep', 'vaep_no_shots', 'vaep_danger_stopped']) {
      const chart = container.querySelector(`[data-view="${view}"]`)!;
      expect(chart.querySelectorAll('li[data-rule]')).toHaveLength(6);
    }
    // On the main chart only.
    expect(container.querySelectorAll('[data-part="pass-mark"]')).toHaveLength(6);
    const table = within(container.querySelector<HTMLElement>('[data-part="checks"]')!);
    expect(table.getAllByRole('row', { hidden: true })).toHaveLength(7);
    expect(screen.getByRole('link', { name: S.links.leakTest })).toHaveAttribute(
      'href',
      expect.stringContaining('/blob/main/'),
    );
  });

  it('tags what was added later and states its limits', async () => {
    const { container } = await show();
    const chart = container.querySelector<HTMLElement>('[data-view="vaep_danger_stopped"]')!;
    expect(within(chart).getAllByText(S.addedLater)).toHaveLength(2);
    const notes = container.querySelector<HTMLElement>('[data-part="danger-notes"]')!;
    expect(notes).toHaveTextContent(S.danger.lead(4, 6));
    expect(within(notes).getAllByRole('listitem')).toHaveLength(4);

    const block = container.querySelector<HTMLElement>('[data-part="combined"]')!;
    const record = combinedRecord(study)!;
    expect(within(block).getByText(S.addedLater)).toBeVisible();
    expect(block).toHaveTextContent(
      S.combined.lead(record.names, record.hits, record.including, record.random),
    );
    expect(within(block).getAllByRole('listitem')).toHaveLength(4);

    const lines = [...container.querySelectorAll('[data-part="result-danger"]')];
    expect(lines.map((l) => l.textContent)).toEqual(
      landingOrder(study.players).map(
        (p) =>
          `${S.board.afterDanger(p.after.percentile_danger!, p.after.hit_danger)} ${S.addedLater}`,
      ),
    );
    // A second line, never another stamp.
    expect(container.querySelectorAll('[data-part="result-stamp"]')).toHaveLength(3);
    expect(screen.getByText(S.method.originalRatings)).toBeVisible();
  });

  it('leaves out what results scored earlier do not hold', async () => {
    const before = makeCaseStudy({ additions: false });
    fetchCaseStudy.mockResolvedValue(makeCaseStudyResult(before));
    const { container } = await show();
    expect(container.querySelectorAll('[data-view]')).toHaveLength(2);
    expect(container.querySelector('[data-part="combined"]')).not.toBeInTheDocument();
    expect(container.querySelector('[data-part="result-danger"]')).not.toBeInTheDocument();
    expect(screen.queryByText(S.addedLater)).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
    expect(screen.getByText(S.method.originalRatings)).toBeVisible();
  });

  it('says so when nobody was missed', async () => {
    const found = study.players.filter((p) => p.label !== 'missed');
    fetchCaseStudy.mockResolvedValue(makeCaseStudyResult({ ...study, players: found }));
    await show();
    expect(screen.getByText(S.wrong.noneMissed)).toBeVisible();
  });

  it('keeps the heading and explains an unscored database', async () => {
    fetchCaseStudy.mockResolvedValue(noCaseStudy());
    await show();
    expect(screen.getByRole('heading', { level: 1, name: S.title })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(S.empty);
    expect(screen.getByRole('link', { name: S.emptyHow })).toHaveAttribute('href', '/how-it-works');
  });

  it('shows an error with a retry when the API is down', async () => {
    fetchCaseStudy.mockRejectedValue(new Error('down'));
    await show();
    expect(screen.getByRole('alert')).toHaveTextContent(S.errorTitle);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});
