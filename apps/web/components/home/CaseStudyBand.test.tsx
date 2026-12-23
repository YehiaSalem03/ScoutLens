import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { shortAnswer } from '@/components/case-study/story';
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

describe('CaseStudyBand', () => {
  it('asks the question, answers it and links to the case study', () => {
    render(<CaseStudyBand study={study} />);
    expect(
      screen.getByRole('heading', { level: 2, name: caseStudyStrings.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(answerText(shortAnswer(study)))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read the case study' })).toHaveAttribute(
      'href',
      CASE_STUDY_PATH,
    );
  });

  it('shows the finished board, without stamps or cut marks on phones', () => {
    render(<CaseStudyBand study={study} />);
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
    const { container } = render(<CaseStudyBand study={study} />);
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
