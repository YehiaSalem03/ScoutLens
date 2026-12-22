import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  parseInvestigateLine,
  type ChatResponse,
  type InvestigateEvent,
} from '@/lib/api';
import { InvestigatePanel } from './InvestigatePanel';

const streamInvestigate = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  streamInvestigate: (...a: unknown[]) => streamInvestigate(...a),
}));

function response(over: Partial<ChatResponse> = {}): ChatResponse {
  return {
    insight_source: 'ai',
    kind: 'data',
    insight_basis: 'Written by AI from tool results.',
    text: 'Alpha FC fell away across 10 matches.',
    template: '{f1} fell away across {f2} matches.',
    facts: [
      { id: 'f1', kind: 'team', display: 'Alpha FC', card_ref: null, field: 'q1 / team.name' },
      {
        id: 'f2',
        kind: 'number',
        display: '10',
        card_ref: null,
        field: 'q1 / flag_scan / kpis[0].value',
      },
    ],
    caveats: ['Synthetic data.'],
    available: true,
    reason: null,
    evidenced: true,
    tools_used: [],
    cards: [],
    rounds: 2,
    ...over,
  };
}

const step = (n: number, tool: string): InvestigateEvent => ({
  type: 'step',
  n,
  tool,
  handle: `q${n}`,
  ok: true,
  note: `Ran ${tool}`,
});

beforeEach(() => {
  streamInvestigate.mockReset();
});

describe('parseInvestigateLine', () => {
  it('reads an event and ignores anything else', () => {
    expect(
      parseInvestigateLine('{"type":"step","n":1,"tool":"x","handle":null,"ok":true,"note":""}'),
    ).toMatchObject({ type: 'step' });
    expect(parseInvestigateLine('{"type":"mystery"}')).toBeNull();
    expect(parseInvestigateLine('not json')).toBeNull();
  });
});

describe('InvestigatePanel', () => {
  it('shows each step as it arrives, then the answer with evidence placeholders and a badge', async () => {
    streamInvestigate.mockImplementation(
      async (_body: unknown, onEvent: (e: InvestigateEvent) => void) => {
        onEvent({ type: 'start', team_id: 901, question: 'q' });
        onEvent(step(1, 'flag_series'));
        onEvent(step(2, 'query_matches'));
        onEvent({ type: 'answer', response: response() });
      },
    );
    render(<InvestigatePanel teamId={901} comp="9001_1" />);
    await userEvent.type(screen.getByLabelText(/What should it look into/), 'Where did it change?');
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));

    expect(streamInvestigate.mock.calls[0]?.[0]).toEqual({
      team_id: 901,
      comp: '9001_1',
      question: 'Where did it change?',
    });
    const steps = await screen.findByTestId('investigate-steps');
    expect(steps.querySelectorAll('li')).toHaveLength(2);
    expect(steps).toHaveTextContent('flag_series');
    expect(await screen.findByTestId('ai-text')).toHaveTextContent(
      'Alpha FC fell away across 10 matches.',
    );
    expect(screen.getByText('Synthetic data.')).toBeInTheDocument();
    expect(screen.getByTestId('investigate-answer')).toHaveTextContent(/AI/);
  });

  it('shows a computed answer with the reason when the AI is off', async () => {
    streamInvestigate.mockImplementation(
      async (_b: unknown, onEvent: (e: InvestigateEvent) => void) => {
        onEvent({
          type: 'answer',
          response: response({
            insight_source: 'deterministic',
            available: false,
            reason: 'No AI provider is configured.',
            text: 'The AI analyst is not available right now.',
            template: 'The AI analyst is not available right now.',
            facts: [],
            evidenced: false,
          }),
        });
      },
    );
    render(<InvestigatePanel teamId={901} />);
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    expect(await screen.findByTestId('investigate-answer')).toHaveTextContent(
      'not available right now',
    );
    expect(streamInvestigate.mock.calls[0]?.[0]).toEqual({ team_id: 901 });
  });

  it('says the limit was hit on a 429 and a plain failure otherwise', async () => {
    streamInvestigate.mockRejectedValueOnce(new ApiError('limited', 429));
    render(<InvestigatePanel teamId={901} />);
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('limited to two a minute');

    streamInvestigate.mockRejectedValueOnce(new Error('boom'));
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('could not be reached'),
    );
  });

  it("shows the API's sentence for a refused question, and why there is no AI answer", async () => {
    streamInvestigate.mockRejectedValueOnce(
      new ApiError(JSON.stringify({ message: 'Try again tomorrow.' }), 429),
    );
    render(<InvestigatePanel teamId={901} />);
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again tomorrow.');

    streamInvestigate.mockImplementationOnce(
      async (_b: unknown, onEvent: (e: InvestigateEvent) => void) =>
        onEvent({
          type: 'answer',
          response: response({
            insight_source: 'deterministic',
            available: false,
            reason: 'The AI has used its budget for today.',
          }),
        }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    expect(await screen.findByTestId('investigate-reason')).toHaveTextContent(
      'The AI has used its budget for today.',
    );
  });

  it('reports a stream that ends without an answer, and an error event, as failures', async () => {
    streamInvestigate.mockImplementationOnce(
      async (_b: unknown, onEvent: (e: InvestigateEvent) => void) =>
        onEvent(step(1, 'flag_series')),
    );
    render(<InvestigatePanel teamId={901} />);
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ended without an answer');

    streamInvestigate.mockImplementationOnce(
      async (_b: unknown, onEvent: (e: InvestigateEvent) => void) =>
        onEvent({ type: 'error', message: 'The investigation failed.' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('The investigation failed.'),
    );
  });

  it('stops on request: aborts the fetch and keeps the steps already shown', async () => {
    streamInvestigate.mockImplementation(
      (_b: unknown, onEvent: (e: InvestigateEvent) => void, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          onEvent(step(1, 'flag_series'));
          signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    render(<InvestigatePanel teamId={901} />);
    await userEvent.click(screen.getByRole('button', { name: 'Investigate' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(await screen.findByText(/Stopped/)).toBeInTheDocument();
    expect(screen.getByTestId('investigate-steps')).toHaveTextContent('flag_series');
  });
});
