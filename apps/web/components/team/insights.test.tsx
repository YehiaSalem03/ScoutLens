import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '@/test/factories';
import { ActionsPanel, termsUsed, parseActions } from './ActionsPanel';
import { PressingCard } from './PressingCard';
import { StyleRanks } from './StyleRanks';
import { WeakPositions } from './WeakPositions';

/** jsdom has no IntersectionObserver; nothing scrolls into view in these tests. */
class IdleObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => vi.stubGlobal('IntersectionObserver', IdleObserver));
afterEach(() => vi.unstubAllGlobals());

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const styleCard = makeCard({
  id: 'team_style',
  type: 'percentile_bars',
  rows: [
    {
      metric_id: 'ppda',
      label: 'PPDA',
      percentile: 80,
      of: 20,
      display: '9.12 (5th of 20)',
    },
  ],
});

describe('Team style of play', () => {
  it('captions the bars as league rank and explains each metric in one line', () => {
    render(<StyleRanks card={styleCard} />);
    expect(screen.getByText(/Bar = league rank\. A full bar is 1st of 20/)).toBeInTheDocument();
    expect(screen.queryByText(/same position/)).not.toBeInTheDocument();
    expect(screen.getByText(/Lower means harder pressing/)).toBeInTheDocument();
    expect(screen.getByLabelText(/What is PPDA/)).toBeInTheDocument();
  });
});

describe('Team pressing', () => {
  it('reuses the rank bars, with a one-line note and a glossary hint for high turnovers', () => {
    render(
      <StyleRanks
        card={makeCard({
          id: 'team_pressing',
          type: 'percentile_bars',
          rows: [
            {
              metric_id: 'ppda',
              label: 'Pressing (PPDA)',
              percentile: 80,
              of: 20,
              display: '9.12 (5th of 20)',
            },
            {
              metric_id: 'high_turnovers',
              label: 'High turnovers',
              percentile: 100,
              of: 20,
              display: '2.79 (1st of 20)',
            },
          ],
        })}
      />,
    );
    expect(screen.getByText(/won the ball in open play within 40 m/)).toBeInTheDocument();
    expect(screen.getByLabelText(/What is high turnover/)).toBeInTheDocument();
  });
});

describe('Pressing card', () => {
  const rows = [
    {
      metric_id: 'ppda',
      label: 'Pressing (PPDA)',
      percentile: 80,
      of: 20,
      display: '9.12 (5th of 20)',
    },
    {
      metric_id: 'high_turnovers',
      label: 'High turnovers',
      percentile: 100,
      of: 20,
      display: '2.79 (1st of 20)',
    },
  ];
  const kpi = {
    id: 'high_turnover_shot_share',
    label: 'High turnovers ending in a shot',
    value: 0.21,
    high_turnovers: 1060,
    high_turnover_shots: 222,
    unit: 'share',
  };
  const withKpi = makeCard({ id: 'team_pressing', type: 'percentile_bars', rows, kpis: [kpi] });
  const without = makeCard({ id: 'team_pressing', type: 'percentile_bars', rows, kpis: [] });

  it('shows the final counts and the share in the funnel', () => {
    render(<PressingCard card={withKpi} />);
    const funnel = screen.getByTestId('pressing-funnel');
    expect(within(funnel).getByText('1,060')).toBeInTheDocument();
    expect(within(funnel).getByText('222')).toBeInTheDocument();
    expect(within(funnel).getByText('21%')).toBeInTheDocument();
    expect(funnel).toHaveTextContent(
      '1,060 high turnovers this season; 222 ended in a shot (21%).',
    );
  });

  it('draws the shot bar as its share of the one shared scale', () => {
    render(<PressingCard card={withKpi} />);
    const widths = [
      ...screen
        .getByTestId('pressing-funnel')
        .querySelectorAll<HTMLElement>('span[style*="width"]'),
    ].map((el) => el.style.width);
    expect(widths).toEqual(['100%', '21%']);
  });

  it('labels the shaded zone with the definition distance and explains the diagram in words', () => {
    render(<PressingCard card={withKpi} />);
    expect(screen.getByText('Within 40 m of goal')).toBeInTheDocument();
    expect(
      screen.getByText(/The last 40 metres in front of the opponent's goal/),
    ).toBeInTheDocument();
  });

  it('keeps the rank bars with their notes and glossary hint', () => {
    render(<PressingCard card={withKpi} />);
    expect(screen.getByText(/Lower means harder pressing/)).toBeInTheDocument();
    expect(screen.getByLabelText(/What is high turnover/)).toBeInTheDocument();
  });

  it('shows only the zone and the rank bars when the team never won a high turnover', () => {
    render(<PressingCard card={without} />);
    expect(screen.queryByTestId('pressing-funnel')).not.toBeInTheDocument();
    expect(screen.getByTestId('pressing-zone')).toBeInTheDocument();
    expect(screen.getByLabelText(/What is high turnover/)).toBeInTheDocument();
  });

  it('renders the finished state at once with reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { container } = render(<PressingCard card={withKpi} />);
    expect(container.querySelector('[data-reveal]')).toBeNull();
    expect(screen.getByText('21%')).toBeInTheDocument();
    expect(screen.getByText('Within 40 m of goal')).toBeInTheDocument();
  });
});

describe('Position strength', () => {
  it('explains the score and the Typical / Strong / Weak labels', () => {
    render(
      <WeakPositions
        card={makeCard({
          id: 'weak_positions',
          rows: [
            { position_group: 'CB', label: 'Centre-back', weighted_percentile: 20, status: 'weak' },
          ],
        })}
        comp="2_27"
      />,
    );
    expect(screen.getByTestId('weak-explain')).toHaveTextContent('minutes-weighted percentile');
    expect(screen.getByTestId('weak-explain')).toHaveTextContent('Typical');
  });
});

describe('Recommended actions in plain words', () => {
  const row = {
    fingerprint: 'f1',
    evidence_hash: 'h1',
    rule: 'finishing_gap',
    tone: 'opportunity',
    title: 'Chances are not turning into goals',
    detail: 'The team scored 8 fewer goals than its xG of 52.1.',
    why: 'It left 8 goals on the table.',
    explain: 'The team made good chances but did not score from them.',
    next: 'Check which strikers took the shots.',
    evidence: [],
    cta: null,
  };
  const actions = makeCard({ id: 'actions', type: 'table', rows: [row] });

  it('renders explain and next, and a short glossary of the terms used', () => {
    render(<ActionsPanel card={actions} comp="2_27" evidenceHref={() => '#'} />);
    expect(screen.getByTestId('action-explain')).toHaveTextContent('What this means');
    expect(screen.getByTestId('action-explain')).toHaveTextContent('did not score');
    expect(screen.getByTestId('action-next')).toHaveTextContent('What to look at next');
    const terms = screen.getByTestId('action-terms');
    expect(terms).toHaveTextContent('Terms used');
    expect(terms).toHaveTextContent('xG: Expected goals');
    expect(terms).not.toHaveTextContent('PPDA');
  });

  it('lists only the terms the actions mention', () => {
    expect(termsUsed(parseActions(actions)).map((t) => t.term)).toEqual(['xG']);
  });
});
