import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { officialRecord, shortAnswer } from '@/components/case-study/story';
import { CASE_STUDY_PATH } from '@/lib/repo-url';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';
import { makeCaseStudy } from '@/test/case-study';
import { CaseStudyBand } from './CaseStudyBand';
import { HomeBoard } from './HomeBoard';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const study = makeCaseStudy();
const drawings = () => screen.getAllByRole('img');
const S = caseStudyStrings;
/** No hit of ScoutLens's own, so the band keeps the question and the board. */
const nothingFound = { ...study, picks: study.picks.filter((p) => p.rule !== 'scoutlens') };
/** The fixture's combined list made better than both lists. */
const better = {
  ...study,
  rates: study.rates.map((r) => (r.rule === 'combined' ? { ...r, hits: 12 } : r)),
};

describe('CaseStudyBand', () => {
  it('leads with the finds as named magnets and the official result', () => {
    const { container } = render(<CaseStudyBand study={study} />);
    expect(
      screen.getByRole('heading', { level: 2, name: S.story.headline(2) }),
    ).toBeInTheDocument();
    expect(screen.getByText(S.story.official(officialRecord(study)))).toBeInTheDocument();
    const found = screen.getByRole('list', { name: S.finds.heading });
    expect(
      within(found)
        .getAllByRole('listitem')
        .map((li) => li.lastElementChild!.textContent),
    ).toEqual(['Sam Cedar', 'Sam Gorse']);
    expect(container.querySelectorAll('[data-part="hit-magnet"]')).toHaveLength(2);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.querySelector('[data-part="together"]')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read the case study' })).toHaveAttribute(
      'href',
      CASE_STUDY_PATH,
    );
  });

  it('adds the combined list, tagged as added later, only when it is better', () => {
    const { container } = render(<CaseStudyBand study={better} />);
    const pair = container.querySelector('[data-part="together"]')!;
    expect(pair).toHaveTextContent('you find 12 of 15, including ');
    expect(pair).toHaveTextContent(S.addedLater);
  });

  it('asks the question and answers it when nothing was found', () => {
    render(<CaseStudyBand study={nothingFound} />);
    expect(screen.getByRole('heading', { level: 2, name: S.title })).toBeInTheDocument();
    expect(screen.getByText(answerText(shortAnswer(nothingFound)))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read the case study' })).toHaveAttribute(
      'href',
      CASE_STUDY_PATH,
    );
  });

  it('shows the finished board, without stamps or cut marks on phones', () => {
    render(<CaseStudyBand study={nothingFound} />);
    const [phone, wide] = drawings();
    for (const svg of [phone!, wide!]) {
      expect(svg).toHaveAttribute('data-orientation', 'horizontal');
      for (const p of study.players)
        expect(svg.getAttribute('aria-label')).toContain(p.player_name);
      expect(svg.querySelectorAll('[data-part="magnet"]')).toHaveLength(study.players.length);
    }
    expect(phone!.querySelector('[data-part="stamp"], [data-part="cut"]')).toBeNull();
    expect(wide!.querySelectorAll('[data-part="stamp"]')).toHaveLength(study.players.length);
    // Nothing the reveal alone uses is sent along with the small picture.
    expect(phone!.querySelector('[data-part="cover"], [data-part="start-name"]')).toBeNull();
  });

  it('gives each drawing its own gradients', () => {
    const { container } = render(<CaseStudyBand study={nothingFound} />);
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('HomeBoard with the case study', () => {
  const board = (caseStudy: ReactNode) => (
    <HomeBoard
      compName={null}
      story={null}
      spotlight={[]}
      match={null}
      counts={{ players: null, teams: null, matches: null }}
      caseStudy={caseStudy}
    />
  );

  it('places the band after the hero and before what follows', () => {
    render(board(<p data-testid="band">band</p>));
    const band = screen.getByTestId('band');
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(screen.getByTestId('hero-pitch'), band)).toBe(true);
    expect(follows(band, screen.getByRole('heading', { name: 'Start here' }))).toBe(true);
  });
});
