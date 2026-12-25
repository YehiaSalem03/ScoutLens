import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AnswerStore,
  answerKey,
  isLight,
  normaliseQuestion,
  servedResponse,
  type StoredAnswer,
} from './answer-store';
import type { ChatRequestDto } from './chat.schemas';

const ask = (content: string, extra: Partial<ChatRequestDto> = {}): ChatRequestDto => ({
  messages: [{ role: 'user', content }],
  ...extra,
});

const answer = (id: string, text = 'An answer.'): StoredAnswer => ({
  id,
  question: 'Who stands out?',
  persona: 'scouting',
  page: 'home',
  model: 'gemini-helium',
  light: false,
  saved_at: '2026-12-25T10:00:00.000Z',
  answer_version: 'a1',
  response: {
    insight_source: 'ai',
    insight_basis: 'basis',
    text,
    template: text,
    facts: [],
    caveats: [],
    available: true,
    reason: null,
    evidenced: false,
    tools_used: [],
    cards: [],
    rounds: 3,
    kind: 'data',
    follow_ups: [],
  },
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'answers-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('answerKey', () => {
  const key = (body: ChatRequestDto, data = 'd1', version = 'a1') => answerKey(body, data, version);

  it('ignores case, spaces and end punctuation', () => {
    expect(normaliseQuestion('  Who  is the BEST striker?! ')).toBe('who is the best striker');
    expect(key(ask('Who is the best striker?'))).toBe(key(ask('who is  the best striker')));
    expect(key(ask('Who is the best striker?'))).not.toBe(key(ask('Who is the best winger?')));
  });

  it('treats no context as the home page', () => {
    expect(key(ask('Who?', { context: { view: 'home' } }))).toBe(key(ask('Who?')));
  });

  it('separates the persona, the page, the card and both versions', () => {
    const focus = { card_id: 'radar', title: 'Player radar', scope: { view: 'player' as const } };
    const keys = [
      key(ask('Who?')),
      key(ask('Who?', { persona: 'match' })),
      key(ask('Who?', { context: { view: 'team', id: 1 } })),
      key(ask('Who?', { context: { view: 'team', id: 2 } })),
      key(ask('Who?', { context: { view: 'team', id: 1, comp: '2/27' } })),
      key(ask('Who?', { focus })),
      key(ask('Who?', { focus: { ...focus, title: 'Another title' } })),
      key(ask('Who?'), 'd2'),
      key(ask('Who?'), 'd1', 'a2'),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('gives no key to a later question or an empty one', () => {
    const followUp: ChatRequestDto = {
      messages: [
        { role: 'user', content: 'How is he?' },
        { role: 'assistant', content: 'Well.' },
        { role: 'user', content: 'Why?' },
      ],
    };
    expect(key(followUp)).toBeNull();
    expect(key(ask(' ?? '))).toBeNull();
  });
});

describe('AnswerStore', () => {
  it('keeps one file per data version, and another process sees it', () => {
    const store = new AnswerStore(dir);
    store.put('d1', answer('a'));
    store.put('d2', answer('b'));
    const other = new AnswerStore(dir);
    expect(other.get('d1', 'a')?.response.text).toBe('An answer.');
    expect(other.get('d1', 'b')).toBeUndefined();
    expect(other.list('d2').map((a) => a.id)).toEqual(['b']);

    // A write made after the first read is picked up, and nothing is lost between writers.
    other.put('d1', answer('c'));
    store.put('d1', answer('d', 'Changed.'));
    expect(other.list('d1').map((a) => a.id)).toEqual(['a', 'c', 'd']);
  });

  it('replaces an answer and drops the oldest past its bound', () => {
    const store = new AnswerStore(dir, 2);
    store.put('d1', answer('a'));
    store.put('d1', answer('b'));
    store.put('d1', answer('a', 'Newer.'));
    store.put('d1', answer('c'));
    expect(store.list('d1').map((a) => a.id)).toEqual(['a', 'c']);
    expect(store.get('d1', 'a')?.response.text).toBe('Newer.');
  });

  it('forgets an answer once', () => {
    const store = new AnswerStore(dir);
    store.put('d1', answer('a'));
    expect(store.forget('d1', 'a')).toBe(true);
    expect(store.forget('d1', 'a')).toBe(false);
    expect(new AnswerStore(dir).get('d1', 'a')).toBeUndefined();
  });

  it('leaves out entries that no longer fit, and survives a broken file', () => {
    writeFileSync(join(dir, 'd1.json'), JSON.stringify({ answers: [answer('a'), { id: 'x' }] }));
    expect(new AnswerStore(dir).list('d1').map((a) => a.id)).toEqual(['a']);
    writeFileSync(join(dir, 'd2.json'), 'not json');
    expect(new AnswerStore(dir).get('d2', 'a')).toBeUndefined();
  });

  it('falls back to memory when the folder cannot be written', () => {
    const blocked = join(dir, 'blocked');
    writeFileSync(blocked, 'a file where the folder should be');
    const warnings: string[] = [];
    const store = new AnswerStore(blocked, 10, (m) => warnings.push(m));
    store.put('d1', answer('a'));
    store.put('d1', answer('b'));
    expect(store.list('d1').map((a) => a.id)).toEqual(['a', 'b']);
    expect(store.forget('d1', 'a')).toBe(true);
    expect(store.get('d1', 'a')).toBeUndefined();
    expect(warnings).toHaveLength(1);
    expect(readFileSync(blocked, 'utf8')).toContain('a file');
  });
});

describe('saved answers', () => {
  it('calls only a model outside the strong ones light', () => {
    expect(isLight('gemini-helium')).toBe(false);
    expect(isLight('gemini-3.5-flash-lite')).toBe(true);
    expect(isLight('qwen/qwen3.8-27b')).toBe(true);
    expect(isLight(null)).toBe(false);
  });

  it('gives a saved answer as saved, with no model call', () => {
    expect(servedResponse(answer('a'))).toMatchObject({ saved: true, rounds: 0 });
  });
});
