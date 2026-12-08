import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NarrationResult } from '@/lib/api';
import { makeCard } from '@/test/factories';
import { AiBadge } from './AiBadge';
import { DataCard } from '@/components/cards/DataCard';
import { FactText } from './FactText';
import { NarrationScopeProvider } from './narration-scope';

const fetchNarration = vi.fn();
const fetchWhy = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchNarration: (...a: unknown[]) => fetchNarration(...a),
  fetchWhy: (...a: unknown[]) => fetchWhy(...a),
}));

const facts = [
  { id: 'f1', kind: 'team', display: 'Alpha FC', card_ref: 'gd_bridge', field: 'subject' },
  { id: 'f2', kind: 'cause', display: 'Finishing (+3.2)', card_ref: 'gd_bridge', field: 'rows[1].value' },
];

function result(over: Partial<NarrationResult> = {}): NarrationResult {
  return {
    card_id: 'gd_bridge',
    insight_source: 'ai',
    insight_basis: 'Written by AI from this card.',
    text: 'Alpha FC leads on Finishing (+3.2).',
    template: '{f1} leads on {f2}.',
    facts,
    caveats: [],
    available: true,
    reason: null,
    evidenced: false,
    cached: false,
    ...over,
  };
}

const card = makeCard({ id: 'gd_bridge', title: 'Bridge', type: 'waterfall', rows: [{ label: 'x', value: 1 }], insight: 'Computed bridge insight.', caveats: ['Two matches missing.'] });

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Options for Bridge' }));
}

function renderCard(withScope = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const body = <DataCard card={card} visual={<p>Chart stand-in</p>} />;
  return render(
    <QueryClientProvider client={client}>
      {withScope ? (
        <NarrationScopeProvider scope={{ view: 'team', id: 901, comp: '9001_1', dataVersion: 'dv1' }}>{body}</NarrationScopeProvider>
      ) : (
        body
      )}
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchNarration.mockReset();
  fetchWhy.mockReset();
});

describe('FactText', () => {
  it('draws each placeholder as an evidence link whose tooltip names the card and field', () => {
    render(<FactText template="{f1} leads on {f2}." facts={facts} />);
    const link = screen.getByRole('link', { name: 'Finishing (+3.2)' });
    expect(link).toHaveAttribute('href', '#card-gd_bridge');
    expect(link).toHaveAttribute('title', 'From the gd_bridge card, field rows[1].value');
    expect(screen.getByTestId('ai-text')).toHaveTextContent('Alpha FC leads on Finishing (+3.2).');
    expect(screen.getByTestId('ai-text')).toHaveClass('text-ai-accent');
  });

  it('drops a placeholder the facts do not know instead of showing the raw token', () => {
    render(<FactText template="{f1} and {f9}." facts={facts} />);
    expect(screen.getByTestId('ai-text')).toHaveTextContent('Alpha FC and .');
  });

  it('keeps a fact with no card focusable and still explained', () => {
    render(<FactText template="{f1}" facts={[{ ...facts[0]!, card_ref: null }]} />);
    expect(screen.getByText('Alpha FC')).toHaveAttribute('tabindex', '0');
  });
});

describe('AiBadge', () => {
  it('labels the three provenances', () => {
    const { rerender } = render(<AiBadge kind="ai" />);
    expect(screen.getByTestId('ai-badge')).toHaveTextContent(/^AI$/);
    rerender(<AiBadge kind="evidenced" />);
    expect(screen.getByTestId('ai-badge')).toHaveTextContent('AI · evidenced');
    rerender(<AiBadge kind="computed" hint="because" />);
    expect(screen.getByTestId('ai-badge')).toHaveAttribute('title', 'because');
  });
});

describe('DataCard commentary', () => {
  it('outside a narration scope shows only the computed insight and asks for nothing', async () => {
    renderCard(false);
    expect(screen.getByText('Computed bridge insight.')).toBeInTheDocument();
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Ask why' })).toBeNull();
    expect(screen.getByText('Computed')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-badge')).toBeNull();
    expect(fetchNarration).not.toHaveBeenCalled();
  });

  it('shows the computed insight at once and swaps in the AI text with evidence links when it arrives', async () => {
    fetchNarration.mockResolvedValue(result());
    renderCard();
    expect(screen.getByText('Computed bridge insight.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('ai-text')).toHaveTextContent('Alpha FC leads on Finishing (+3.2).'));
    expect(screen.queryByText('Computed bridge insight.')).toBeNull();
    expect(screen.getByTestId('ai-badge')).toHaveAttribute('data-kind', 'ai');
    expect(fetchNarration).toHaveBeenCalledWith({ view: 'team', id: 901, comp: '9001_1' }, 'gd_bridge');
  });

  it('keeps the computed insight and explains why when AI is off', async () => {
    fetchNarration.mockResolvedValue(
      result({ insight_source: 'deterministic', text: 'Computed bridge insight.', template: 'Computed bridge insight.', facts: [], available: false, reason: 'AI is switched off.' }),
    );
    renderCard();
    await waitFor(() => expect(fetchNarration).toHaveBeenCalled());
    expect(screen.getByText('Computed bridge insight.')).toBeInTheDocument();
    // The AI badge only shows when a model wrote the text; the reason lives in the card menu.
    expect(screen.queryByTestId('ai-badge')).toBeNull();
    await openMenu();
    await waitFor(() => expect(screen.getByText('AI commentary is off: AI is switched off.')).toBeInTheDocument());
  });

  it('keeps the computed insight when the narration request itself fails', async () => {
    fetchNarration.mockRejectedValue(new Error('network'));
    renderCard();
    await waitFor(() => expect(fetchNarration).toHaveBeenCalled());
    expect(screen.getByText('Computed bridge insight.')).toBeInTheDocument();
  });

  it('answers Ask why with an evidenced badge and only the caveats the card does not already show', async () => {
    fetchNarration.mockResolvedValue(result({ insight_source: 'deterministic', facts: [], text: 'Computed bridge insight.', template: 'Computed bridge insight.', available: false, reason: 'off' }));
    fetchWhy.mockResolvedValue(result({ evidenced: true, caveats: ['Two matches missing.', 'The contributors explain 40% of the change.'] }));
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    const region = await screen.findByRole('region', { name: 'Why this card looks this way' });
    expect(region).toHaveTextContent('Alpha FC leads on Finishing (+3.2).');
    expect(region).toHaveTextContent('The contributors explain 40% of the change.');
    expect(region).not.toHaveTextContent('Two matches missing.');
    expect(region.querySelector('[data-kind="evidenced"]')).not.toBeNull();
    expect(fetchWhy).toHaveBeenCalledWith({ view: 'team', id: 901, comp: '9001_1' }, 'gd_bridge', undefined);
  });

  it('says so, locally, when Ask why fails', async () => {
    fetchNarration.mockRejectedValue(new Error('x'));
    fetchWhy.mockRejectedValue(new Error('x'));
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load an explanation.');
  });
});
