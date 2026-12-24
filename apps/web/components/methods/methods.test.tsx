import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/api';
import type { Meta, ReliabilityRow } from '@/lib/api';
import { strings } from '@/lib/strings';
import { axisMax } from './CalibrationChart';
import { methods } from './methods-data';
import {
  DataSection,
  DecisionsSection,
  EvalSection,
  HonestSection,
  ReliabilitySection,
  runDate,
  SpeedSection,
  XgSection,
} from './Sections';

vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchReliability: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const M = strings.methods;

function wrap(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const row = (over: Partial<ReliabilityRow>): ReliabilityRow => ({
  metric_id: 'm',
  label: 'Metric',
  r_half: 0.5,
  n_players: 120,
  minutes_to_reliable: 900,
  ...over,
});

describe('ReliabilitySection', () => {
  beforeEach(() => {
    vi.mocked(api.fetchReliability).mockReset();
  });

  it('shows a loading status while the table loads', () => {
    vi.mocked(api.fetchReliability).mockReturnValue(new Promise(() => {}));
    wrap(<ReliabilitySection targetR={0.7} seasonMinutes={3420} />);
    expect(screen.getByRole('status', { name: M.reliability.loading })).toBeInTheDocument();
  });

  it('lists the shortest need first and says so when a metric needs more than a season', async () => {
    vi.mocked(api.fetchReliability).mockResolvedValue([
      row({ metric_id: 'a', label: 'Slow metric', minutes_to_reliable: 5000 }),
      row({ metric_id: 'b', label: 'Fast metric', minutes_to_reliable: 400 }),
      row({ metric_id: 'c', label: 'Unmeasured', r_half: null, minutes_to_reliable: null }),
    ]);
    wrap(<ReliabilitySection targetR={0.7} seasonMinutes={3420} />);
    const table = await screen.findByTestId('reliability-table');
    const names = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('cell')[0]?.textContent);
    expect(names).toEqual(['Fast metric', 'Slow metric', 'Unmeasured']);
    expect(within(table).getByText(/5,000/)).toBeInTheDocument();
    expect(within(table).getByText(M.reliability.luckHeavy)).toBeInTheDocument();
    expect(
      within(table).getAllByText(M.reliability.notMeasured, { selector: 'td' }).length,
    ).toBeGreaterThan(0);
  });

  it('says there is nothing to show for an empty table', async () => {
    vi.mocked(api.fetchReliability).mockResolvedValue([]);
    wrap(<ReliabilitySection targetR={0.7} seasonMinutes={3420} />);
    expect(await screen.findByText(M.reliability.empty)).toBeInTheDocument();
  });

  it('shows an error with a retry that loads the table', async () => {
    vi.mocked(api.fetchReliability).mockRejectedValueOnce(new Error('down'));
    wrap(<ReliabilitySection targetR={0.7} seasonMinutes={3420} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(M.reliability.errorTitle);
    vi.mocked(api.fetchReliability).mockResolvedValueOnce([row({ label: 'Back again' })]);
    await userEvent.click(screen.getByRole('button', { name: M.reliability.retry }));
    expect(await screen.findByText('Back again')).toBeInTheDocument();
  });
});

describe('XgSection', () => {
  it('lists the three models, marks the one ScoutLens uses, and gives the finding', () => {
    render(<XgSection xg={methods.xg} />);
    const table = screen.getByTestId('xg-table');
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByText(M.xg.used)).toBeInTheDocument();
    expect(within(table).getByText(M.xg.models['statsbomb_xg'] ?? '')).toBeInTheDocument();
    expect(screen.getByText(/ScoutLens uses the Logistic regression model/)).toBeInTheDocument();
  });

  it('draws the calibration with a table of the same numbers', () => {
    render(<XgSection xg={methods.xg} />);
    expect(screen.getByRole('img', { name: /Calibration of/ })).toBeInTheDocument();
    expect(screen.getAllByRole('graphics-symbol')).toHaveLength(30);
    expect(screen.getByText(M.xg.binRow(10))).toBeInTheDocument();
  });

  it('keeps both axes on the same scale so the diagonal is the line of a perfect model', () => {
    expect(axisMax([{ name: 'x', bins: [{ n: 1, mean_pred: 0.34, observed: 0.37 }] }])).toBeCloseTo(
      0.4,
    );
    expect(axisMax([])).toBeCloseTo(0.05);
  });
});

describe('EvalSection', () => {
  it('labels each run as live or offline and dates it', () => {
    render(<EvalSection runs={methods.evals} />);
    const table = screen.getByTestId('eval-table');
    for (const run of methods.evals) {
      const label = M.evals.labels[run.label] ?? run.label;
      expect(
        within(table).getByText(M.evals.runLabel(label, runDate(run.generated_at))),
      ).toBeInTheDocument();
    }
    expect(within(table).getAllByText(M.evals.mustBeZero)).toHaveLength(3);
  });

  it('reads an ISO time as a date and leaves an unreadable one alone', () => {
    expect(runDate('2026-12-15T08:16:57.947Z')).toBe('15 Dec 2026 08:16 UTC');
    expect(runDate('later')).toBe('later');
  });

  it('says so when no run has been recorded', () => {
    render(<EvalSection runs={[]} />);
    expect(screen.getByText(M.evals.empty)).toBeInTheDocument();
  });
});

describe('DataSection', () => {
  const meta = {
    competitions: [{ comp_season: '2_27', competition: 'Premier League', season: '2015/2016' }],
    coverage: [{ comp_season: '2_27', claimed: 380, listed: 380, retrieved: 378 }],
    age_coverage: { players: 500, players_with_age: 450, pct: 90 },
    attribution: {
      text: 'Data provided by StatsBomb',
      url: 'https://example.org/sb',
      logo_required: true,
    },
  } as unknown as Meta;

  it('shows coverage, the age caveat and the attribution with the logo', () => {
    render(<DataSection meta={meta} />);
    const table = screen.getByTestId('coverage-table');
    expect(within(table).getByText('Premier League 2015/2016')).toBeInTheDocument();
    expect(within(table).getByText('378')).toBeInTheDocument();
    expect(screen.getByText(/90\.0% of players/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: M.data.attribution })).toHaveAttribute(
      'href',
      'https://example.org/sb',
    );
    expect(screen.getByAltText(strings.footer.logoAlt)).toBeInTheDocument();
  });

  it('says the coverage could not be loaded when the summary is missing', () => {
    render(<DataSection meta={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent(M.data.unavailableTitle);
  });
});

describe('static sections', () => {
  it('lists the five checks in order', () => {
    render(<HonestSection />);
    const steps = within(screen.getByRole('list', { name: M.honest.stepsLabel })).getAllByRole(
      'listitem',
    );
    expect(steps.map((s) => s.textContent)).toEqual(
      M.honest.steps.map((s, i) => expect.stringContaining(`${i + 1}${s.title}`)),
    );
  });

  it('shows the speed figures with their date', () => {
    render(<SpeedSection perf={methods.performance} />);
    expect(screen.getByText(M.speed.intro(methods.performance.measured))).toBeInTheDocument();
    expect(screen.getByText(M.speed.accessibility)).toBeInTheDocument();
    expect(screen.getByText('91 to 100')).toBeInTheDocument();
  });

  it('links every decision record', async () => {
    render(<DecisionsSection />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(M.decisions.list.length);
    await waitFor(() =>
      expect(links[0]).toHaveAttribute('href', expect.stringContaining('/docs/adr/0002-')),
    );
  });
});
