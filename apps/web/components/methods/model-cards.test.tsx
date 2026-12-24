import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { strings } from '@/lib/strings';
import { formatDifference, formatInterval, LearningCurve, ModelsSection } from './ModelCards';
import { methods } from './methods-data';

const M = strings.methods.models;
const loss = { label: 'Held-out log loss', direction: 'lower', digits: 4, percent: false } as const;

describe('number formatting', () => {
  it('shows an interval, or a bare value when the report has none', () => {
    expect(formatInterval({ estimate: 0.25871, lo: 0.2353, hi: 0.28269 }, loss)).toBe(
      '0.2587 [0.2353, 0.2827]',
    );
    expect(formatInterval({ estimate: 0.2585, lo: null, hi: null }, loss)).toBe('0.2585');
    expect(
      formatInterval(
        { estimate: 0.265, lo: 0.239, hi: 0.286 },
        { ...loss, percent: true, digits: 1 },
      ),
    ).toBe('26.5% [23.9%, 28.6%]');
  });

  it('signs a difference at both ends', () => {
    expect(formatDifference({ estimate: 0.0009, lo: -0.0038, hi: 0.0055 }, loss)).toBe(
      '+0.0009 [-0.0038, +0.0055]',
    );
  });
});

describe('learning curve ticks', () => {
  it('take as many decimals as they need to differ', () => {
    const { container } = render(
      <LearningCurve
        name="Test model"
        direction="lower"
        curve={{
          xLabel: 'Matches',
          yLabel: 'Log loss',
          series: [
            {
              name: 'Model',
              points: [
                { x: 100, mean: 0.0436, sd: 0.0006 },
                { x: 200, mean: 0.0432, sd: 0.0002 },
              ],
            },
          ],
        }}
      />,
    );
    const ticks = [...container.querySelectorAll('svg text[text-anchor="end"]')].map(
      (t) => t.textContent ?? '',
    );
    expect(ticks.length).toBeGreaterThan(2);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(ticks).toContain('0.0435');
  });
});

describe('ModelsSection', () => {
  it('names the roles rows by position, not by code', () => {
    render(<ModelsSection models={methods.models.filter((m) => m.id === 'roles')} />);
    const card = screen.getByTestId('model-roles');
    expect(within(card).getByRole('cell', { name: 'Midfielder, 3 roles' })).toBeInTheDocument();
    expect(within(card).queryByText(/DM_CM|k = /)).not.toBeInTheDocument();
  });

  it('has a card for every model with a results table, a link to its model card and plain facts', () => {
    render(<ModelsSection models={methods.models} />);
    expect(screen.getByRole('heading', { level: 2, name: M.title })).toBeInTheDocument();
    for (const model of methods.models) {
      const card = screen.getByTestId(`model-${model.id}`);
      expect(
        within(card).getByRole('heading', { level: 3, name: M.list[model.id]?.title }),
      ).toBeInTheDocument();
      expect(
        within(card).getByRole('table', { name: M.tableLabel(M.list[model.id]?.title ?? '') }),
      ).toBeInTheDocument();
      const link = within(card).getByRole('link', { name: new RegExp(M.cardLink) });
      expect(link).toHaveAttribute('href', expect.stringContaining(`/blob/main/${model.card}`));
    }
  });

  it('states the negative result of the neural benchmark and the recall of the shipped similarity variant', () => {
    render(<ModelsSection models={methods.models} />);
    const nn = screen.getByTestId('model-nn');
    expect(within(nn).getByText(/XGBoost ships/)).toBeInTheDocument();
    expect(within(nn).getAllByText(M.distinct).length).toBeGreaterThan(0);
    const sim = screen.getByTestId('model-similarity');
    expect(within(sim).getAllByText(/Noise-whitened cosine \(ships\)/).length).toBeGreaterThan(0);
  });

  it('draws a learning curve with the numbers in a hidden table', () => {
    const withCurve = methods.models.find((m) => m.curve);
    expect(withCurve?.curve).toBeTruthy();
    const { container } = render(
      <LearningCurve curve={withCurve!.curve!} name="Test model" direction="lower" />,
    );
    expect(screen.getByRole('img', { name: M.curveLabel('Test model') })).toBeInTheDocument();
    expect(container.querySelectorAll('table tbody tr')).toHaveLength(
      withCurve!.curve!.series[0]!.points.length,
    );
  });

  it('renders nothing without models', () => {
    const { container } = render(<ModelsSection models={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('methods.json paired differences', () => {
  it('gives every comparison in a model a distinct label', () => {
    for (const model of methods.models) {
      const labels = model.paired.map((d) => d.label);
      expect(new Set(labels).size, model.id).toBe(labels.length);
    }
  });
});
