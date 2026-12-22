import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCaseStudy, makeCaseStudyResult, noCaseStudy } from '@/test/case-study';
import { landingOrder, shortAnswer } from '@/components/case-study/story';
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

describe('case study page', () => {
  beforeEach(() => {
    fetchCaseStudy.mockReset();
    fetchCaseStudy.mockResolvedValue(makeCaseStudyResult(study));
  });

  it('puts the question and the short answer first, then the parts in order', async () => {
    await show();
    expect(screen.getByRole('heading', { level: 1, name: S.title })).toBeVisible();
    expect(screen.getByText(answerText(shortAnswer(study)))).toBeVisible();
    expect(screen.getByRole('img', { name: /statsbomb/i })).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      S.board.heading(3),
      S.whole.heading(15),
      S.wrong.heading,
      S.method.heading,
    ]);
  });

  it('draws the finished board in both orientations with a part for everything that moves', async () => {
    const { container } = await show();
    for (const orientation of ['horizontal', 'vertical']) {
      const svg = container.querySelector(`svg[data-orientation="${orientation}"]`)!;
      expect(svg.getAttribute('aria-label')).toContain(study.players[1]!.player_name);
      for (const part of ['magnet', 'trail', 'start-ring', 'cut'])
        expect(svg.querySelectorAll(`[data-part="${part}"][data-player]`)).toHaveLength(3);
      // A ring only for the players who were hits.
      expect(svg.querySelectorAll('[data-part="ring"]')).toHaveLength(2);
      expect(svg.querySelector('[data-part="cover"]')).toHaveAttribute('opacity', '0');
      expect(svg.querySelector('[data-part="hit-line"]')).toBeInTheDocument();
    }
    const results = [...container.querySelectorAll('[data-part="result"]')];
    expect(results.map((r) => r.querySelector('[data-part="stamp"]')!.textContent)).toEqual(
      landingOrder(study.players).map((p) => S.stamps[p.label]),
    );
    expect(container.querySelector('[data-part="closing"]')).toHaveTextContent(S.closing(3, 2, 1));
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

  it('shows both scorings, every check and the repository files', async () => {
    const { container } = await show();
    for (const view of ['vaep', 'vaep_no_shots']) {
      const chart = container.querySelector(`[data-view="${view}"]`)!;
      expect(chart.querySelectorAll('li[data-rule]')).toHaveLength(5);
    }
    expect(container.querySelectorAll('[data-part="pass-mark"]')).toHaveLength(5);
    const table = within(container.querySelector<HTMLElement>('[data-part="checks"]')!);
    expect(table.getAllByRole('row', { hidden: true })).toHaveLength(7);
    expect(screen.getByRole('link', { name: S.links.leakTest })).toHaveAttribute(
      'href',
      expect.stringContaining('/blob/main/'),
    );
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
