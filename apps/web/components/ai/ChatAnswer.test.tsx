import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ChatResponse } from '@/lib/api';
import { ChatAnswer, splitCaution } from './ChatAnswer';

const fact = (id: string, kind: string, display: string, entity_id?: string) => ({
  id,
  kind,
  display,
  card_ref: null,
  field: 'q1 / headers won per 90',
  ...(entity_id ? { entity_id } : {}),
});

function response(over: Partial<ChatResponse> = {}): ChatResponse {
  return {
    insight_source: 'ai',
    kind: 'data',
    insight_basis: 'Written by AI from tool results.',
    text: 'Alex Example is the pick.\n• Wins 5.11 headers.',
    template: '{f1} is the pick.\n• Wins {f2} headers.',
    facts: [
      fact('f1', 'player', 'Alex Example', '7'),
      fact('f2', 'number', '5.11'),
      fact('f3', 'team', 'Alpha FC', '901'),
    ],
    blocks: [
      { type: 'verdict', template: '{f1} is the pick.' },
      { type: 'point', template: 'Wins {f2} headers for {f3}.' },
      { type: 'caution', template: 'Watch: slow to turn.' },
      { type: 'caution', template: 'against: few minutes.' },
    ],
    caveats: [],
    available: true,
    reason: null,
    evidenced: true,
    tools_used: [],
    cards: [],
    rounds: 2,
    follow_ups: ['Who plays like Alex Example?'],
    ...over,
  };
}

const draw = (r: ChatResponse | undefined, content = r?.text ?? '') =>
  render(<ChatAnswer content={content} response={r} earlierBuild={false} />);

describe('ChatAnswer', () => {
  it('draws the verdict and then one list of points and cautions', () => {
    draw(response());
    const lines = screen.getByTestId('answer-blocks');
    expect(lines.querySelector('[data-block="verdict"]')).toHaveTextContent(
      'Alex Example is the pick.',
    );
    expect(within(lines).getAllByRole('list')).toHaveLength(1);
    expect(
      within(lines)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Wins 5.11 headers for Alpha FC.', 'Watch: slow to turn.', 'Against: few minutes.']);
  });

  it('links player and team names to their pages and keeps figures focusable', () => {
    draw(response());
    expect(screen.getByRole('link', { name: 'Alex Example' })).toHaveAttribute(
      'href',
      '/players/7',
    );
    expect(screen.getByRole('link', { name: 'Alpha FC' })).toHaveAttribute('href', '/teams/901');
    const figure = screen.getByText('5.11');
    expect(figure).toHaveAttribute('tabindex', '0');
    expect(figure).toHaveAttribute('title', 'From ScoutLens data: headers won per 90');
  });

  it('keeps the line breaks of an answer saved without blocks', () => {
    const old = response();
    delete old.blocks;
    draw(old);
    expect(screen.queryByTestId('answer-blocks')).toBeNull();
    const text = screen.getByTestId('ai-text');
    expect(text.textContent).toContain('is the pick.\n• Wins 5.11 headers.');
    expect(text.className).toContain('whitespace-pre-line');
  });

  it('shows the reason under a computed summary even when the AI is on', () => {
    draw(
      response({
        insight_source: 'deterministic',
        text: 'Alex Example won 5.11 headers per 90.',
        reason: 'The AI text broke the grounding rules, so the computed summary is shown.',
        blocks: [],
        facts: [],
      }),
    );
    expect(screen.getByTestId('chat-reason')).toHaveTextContent('broke the grounding rules');
    const badge = screen.getByTestId('ai-badge');
    expect(badge).toHaveAttribute('data-kind', 'computed');
    expect(badge.getAttribute('title')).not.toContain('AI is off');
    expect(screen.queryByTestId('ai-text')).toBeNull();
  });
});

describe('splitCaution', () => {
  it('keeps the word the model wrote, and adds Watch to a line without one', () => {
    expect(splitCaution('Against the case: {f1} is weak.')).toEqual({
      label: 'Against the case:',
      rest: '{f1} is weak.',
    });
    expect(splitCaution('Slow to turn.')).toEqual({ label: 'Watch:', rest: 'Slow to turn.' });
  });
});
