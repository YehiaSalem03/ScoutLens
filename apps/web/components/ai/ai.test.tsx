import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type NarrationResult } from '@/lib/api';
import { makeCard } from '@/test/factories';
import { AiBadge } from './AiBadge';
import { DataCard } from '@/components/cards/DataCard';
import { ConfidenceBadge } from './ConfidenceBadge';
import { FactText } from './FactText';
import { NarrationScopeProvider } from './narration-scope';
import { SourcesConsidered } from './SourcesConsidered';

const fetchNarration = vi.fn();
const fetchWhy = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchNarration: (...a: unknown[]) => fetchNarration(...a),
  fetchWhy: (...a: unknown[]) => fetchWhy(...a),
}));

const facts = [
  { id: 'f1', kind: 'team', display: 'Alpha FC', card_ref: 'gd_bridge', field: 'subject' },
  {
    id: 'f2',
    kind: 'cause',
    display: 'Finishing (+3.2)',
    card_ref: 'gd_bridge',
    field: 'rows[1].value',
  },
];

function result(over: Partial<NarrationResult> = {}): NarrationResult {
  return {
    card_id: 'gd_bridge',
    insight_source: 'ai',
    insight_basis: 'Written by AI from this card.',
    text: 'Alpha FC leads on Finishing (+3.2).',
    template: '{f1} leads on {f2}.',
    facts,
    sentences: [{ text: '{f1} leads on {f2}.', fact_ids: ['f1', 'f2'] }],
    considered: [
      { id: 'f2', label: 'Finishing', display: 'Finishing (+3.2)' },
      { id: 'f3', label: 'Pressing', display: '-1.1' },
    ],
    confidence: 'ok',
    confidence_reason: 'Rated against the position group on enough minutes.',
    caveats: [],
    available: true,
    reason: null,
    evidenced: false,
    cached: false,
    ...over,
  };
}

const card = makeCard({
  id: 'gd_bridge',
  title: 'Bridge',
  type: 'waterfall',
  rows: [{ label: 'x', value: 1 }],
  insight: 'Computed bridge insight.',
  caveats: ['Two matches missing.'],
});

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Options for Bridge' }));
}

function renderCard(withScope = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const body = <DataCard card={card} visual={<p>Chart stand-in</p>} />;
  return render(
    <QueryClientProvider client={client}>
      {withScope ? (
        <NarrationScopeProvider
          scope={{ view: 'team', id: 901, comp: '9001_1', dataVersion: 'dv1' }}
        >
          {body}
        </NarrationScopeProvider>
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
    expect(screen.getByTestId('ai-text')).toHaveClass('text-chalk-2');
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

describe('FactText citations', () => {
  const sentences = [{ text: '{f1} leads on {f2}.', fact_ids: ['f1', 'f2'] }];

  it('numbers a chip per cited fact and highlights that fact while the chip is hovered', async () => {
    render(<FactText template="{f1} leads on {f2}." facts={facts} sentences={sentences} />);
    const chip = screen.getByRole('button', { name: 'Source 2: Finishing (+3.2)' });
    expect(chip).toHaveTextContent('2');
    const link = screen.getByRole('link', { name: 'Finishing (+3.2)' });
    expect(link).not.toHaveAttribute('data-active');
    await userEvent.hover(chip);
    expect(link).toHaveAttribute('data-active', 'true');
    expect(screen.getByText('Alpha FC')).not.toHaveAttribute('data-active');
    await userEvent.unhover(chip);
    expect(link).not.toHaveAttribute('data-active');
  });

  it('draws no chips without sentences', () => {
    render(<FactText template="{f1} leads on {f2}." facts={facts} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ConfidenceBadge and SourcesConsidered', () => {
  it('flags low sample only, and stays silent when ok or not rated', () => {
    const { rerender } = render(<ConfidenceBadge confidence="low_sample" reason="few minutes" />);
    expect(screen.getByTestId('confidence-badge')).toHaveTextContent('Low sample');
    expect(screen.getByTestId('confidence-badge')).toHaveAttribute('title', 'few minutes');
    rerender(<ConfidenceBadge confidence="not_rated" />);
    expect(screen.queryByTestId('confidence-badge')).toBeNull();
    rerender(<ConfidenceBadge confidence="ok" />);
    expect(screen.queryByTestId('confidence-badge')).toBeNull();
  });

  it('lists the considered figures and marks the cited ones', () => {
    render(
      <SourcesConsidered
        considered={[
          { id: 'f2', label: 'Finishing', display: '+3.2' },
          { id: 'f3', label: 'Pressing', display: '-1.1' },
        ]}
        citedIds={new Set(['f2'])}
      />,
    );
    expect(screen.getByText('Sources considered (2)')).toBeInTheDocument();
    const items = screen.getAllByRole('listitem', { hidden: true });
    expect(items[0]).toHaveTextContent('Finishing: +3.2 (cited)');
    expect(items[1]).toHaveTextContent('Pressing: -1.1');
    expect(items[1]).not.toHaveTextContent('cited');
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
    // Ask Scout Desk about the card, or save it as an image: nothing else to do here.
    await userEvent.setup().click(screen.getByRole('button', { name: 'Options for Bridge' }));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Ask Scout Desk about this',
      'Download image',
    ]);
    expect(screen.queryByTestId('ai-badge')).toBeNull();
    expect(fetchNarration).not.toHaveBeenCalled();
  });

  it('shows the computed insight at once and swaps in the AI text with evidence links when it arrives', async () => {
    fetchNarration.mockResolvedValue(result());
    renderCard();
    expect(screen.getByText('Computed bridge insight.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('ai-text')).toHaveTextContent(
        'Alpha FC leads on Finishing (+3.2).',
      ),
    );
    expect(screen.queryByText('Computed bridge insight.')).toBeNull();
    expect(screen.getByTestId('ai-badge')).toHaveAttribute('data-kind', 'ai');
    expect(fetchNarration).toHaveBeenCalledWith(
      { view: 'team', id: 901, comp: '9001_1' },
      'gd_bridge',
    );
  });

  it('labels AI text as a draft, lists the sources considered and numbers the citations', async () => {
    fetchNarration.mockResolvedValue(result());
    renderCard();
    await waitFor(() => expect(screen.getByTestId('ai-text')).toBeInTheDocument());
    expect(screen.getByTestId('ai-draft-label')).toHaveTextContent('AI draft: check the numbers');
    expect(screen.getByText('Sources considered (2)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Source 1: Alpha FC' })).toBeInTheDocument();
    expect(screen.queryByTestId('confidence-badge')).toBeNull();
  });

  it('shows a Low sample badge when the API rates the text low sample', async () => {
    fetchNarration.mockResolvedValue(
      result({ confidence: 'low_sample', confidence_reason: 'Too few minutes.' }),
    );
    renderCard();
    const badge = await screen.findByTestId('confidence-badge');
    expect(badge).toHaveTextContent('Low sample');
    expect(badge).toHaveAttribute('title', 'Too few minutes.');
  });

  it('shows no AI draft label on computed text', async () => {
    fetchNarration.mockResolvedValue(
      result({
        insight_source: 'deterministic',
        text: 'Computed bridge insight.',
        template: 'Computed bridge insight.',
        facts: [],
        sentences: [],
        available: false,
        reason: 'off',
      }),
    );
    renderCard();
    await waitFor(() => expect(fetchNarration).toHaveBeenCalled());
    expect(screen.queryByTestId('ai-draft-label')).toBeNull();
  });

  it('keeps the computed insight and explains why when AI is off', async () => {
    fetchNarration.mockResolvedValue(
      result({
        insight_source: 'deterministic',
        text: 'Computed bridge insight.',
        template: 'Computed bridge insight.',
        facts: [],
        available: false,
        reason: 'AI is switched off.',
      }),
    );
    renderCard();
    await waitFor(() => expect(fetchNarration).toHaveBeenCalled());
    expect(screen.getByText('Computed bridge insight.')).toBeInTheDocument();
    // The AI badge only shows when a model wrote the text; the reason lives in the card menu.
    expect(screen.queryByTestId('ai-badge')).toBeNull();
    await openMenu();
    await waitFor(() =>
      expect(screen.getByText('AI commentary is off: AI is switched off.')).toBeInTheDocument(),
    );
  });

  it('keeps the computed insight when the narration request itself fails', async () => {
    fetchNarration.mockRejectedValue(new Error('network'));
    renderCard();
    await waitFor(() => expect(fetchNarration).toHaveBeenCalled());
    expect(screen.getByText('Computed bridge insight.')).toBeInTheDocument();
  });

  it('answers Ask why with an evidenced badge and only the caveats the card does not already show', async () => {
    fetchNarration.mockResolvedValue(
      result({
        insight_source: 'deterministic',
        facts: [],
        text: 'Computed bridge insight.',
        template: 'Computed bridge insight.',
        available: false,
        reason: 'off',
      }),
    );
    fetchWhy.mockResolvedValue(
      result({
        evidenced: true,
        caveats: ['Two matches missing.', 'The contributors explain 40% of the change.'],
      }),
    );
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    const region = await screen.findByRole('region', { name: 'Why this card looks this way' });
    expect(region).toHaveTextContent('Alpha FC leads on Finishing (+3.2).');
    expect(region).toHaveTextContent('The contributors explain 40% of the change.');
    expect(region).not.toHaveTextContent('Two matches missing.');
    expect(region.querySelector('[data-kind="evidenced"]')).not.toBeNull();
    expect(fetchWhy).toHaveBeenCalledWith(
      { view: 'team', id: 901, comp: '9001_1' },
      'gd_bridge',
      undefined,
    );
  });

  it('shows a loading line, then the answer under the header with focus on it and the AI note beneath', async () => {
    fetchNarration.mockRejectedValue(new Error('x'));
    let resolve: (v: NarrationResult) => void = () => undefined;
    fetchWhy.mockReturnValue(new Promise<NarrationResult>((r) => (resolve = r)));
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Working out why…');
    resolve(result({ evidenced: true }));
    const region = await screen.findByRole('region', { name: 'Why this card looks this way' });
    await waitFor(() => expect(region).toHaveFocus());
    expect(screen.queryByText('Working out why…')).toBeNull();
    // Directly under the header, ahead of the card's visual.
    const visual = screen.getByText('Chart stand-in');
    expect(region.compareDocumentPosition(visual) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(region).getByTestId('why-source')).toHaveTextContent('A model wrote this text');
    // The AI note is not in the menu.
    await openMenu();
    expect(within(screen.getByRole('menu')).queryByText('Written by AI')).toBeNull();
  });

  it('says plainly that rejected AI text was replaced by the computed answer', async () => {
    fetchNarration.mockRejectedValue(new Error('x'));
    fetchWhy.mockResolvedValue(
      result({ insight_source: 'deterministic', text: 'Alpha FC leads 9 of 16.', available: true }),
    );
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    const region = await screen.findByRole('region', { name: 'Why this card looks this way' });
    expect(within(region).getByTestId('why-source')).toHaveTextContent(
      'did not pass the evidence check',
    );
  });

  it('says so, locally, when Ask why fails', async () => {
    fetchNarration.mockRejectedValue(new Error('x'));
    fetchWhy.mockRejectedValue(new Error('x'));
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load an explanation.');
  });

  it("shows the API's sentence when Ask why is over a limit", async () => {
    fetchNarration.mockRejectedValue(new Error('x'));
    fetchWhy.mockRejectedValue(
      new ApiError(JSON.stringify({ message: 'Try again tomorrow.' }), 429),
    );
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again tomorrow.');
  });

  it('shows why the AI could not answer as text under an Ask why answer', async () => {
    fetchNarration.mockRejectedValue(new Error('x'));
    fetchWhy.mockResolvedValue(
      result({
        insight_source: 'deterministic',
        available: false,
        reason: 'The AI has used its budget for today.',
      }),
    );
    renderCard();
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ask why' }));
    const region = await screen.findByRole('region', { name: 'Why this card looks this way' });
    expect(within(region).getByTestId('why-source')).toHaveTextContent(
      'The AI has used its budget for today.',
    );
  });
});
