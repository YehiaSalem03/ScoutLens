import { CHAT_PAGE_STARTERS, CHAT_PERSONA_STARTERS } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import type { ChatRequestDto } from './chat.schemas';
import { foldName, standingRequest, type Subjects } from './standing-questions';

const subjects: Subjects = {
  comp: '2_27',
  player: new Map([
    ['jamie vardy', 1],
    [foldName("N'Golo Kanté"), 2],
  ]),
  team: new Map([['norwich city', { id: 10, name: 'Norwich City' }]]),
};
const ask = (content: string, extra: Partial<ChatRequestDto> = {}): ChatRequestDto => ({
  messages: [{ role: 'user', content }],
  ...extra,
});
const [form, like, weak] = CHAT_PAGE_STARTERS.player;
const [teamForm, teamWeak, teamChances] = CHAT_PAGE_STARTERS.team;
const page = (content: string, view: 'player' | 'team', id: number) =>
  ask(content, {
    context: { view, id },
    persona: view === 'player' ? 'scouting' : 'opposition',
  });

describe('standingRequest', () => {
  it.each([
    ['How is Jamie Vardy playing?', page(form, 'player', 1)],
    ['how is jamie vardy playing', page(form, 'player', 1)],
    ['Who plays like N’Golo Kante?', page(like, 'player', 2)],
    ["Where is N'Golo Kanté weakest?", page(weak, 'player', 2)],
    ['How is Norwich City doing?', page(teamForm, 'team', 10)],
    ['How did Norwich City do this season?', page(teamForm, 'team', 10)],
    ['Where are Norwich City weakest?', page(teamWeak, 'team', 10)],
    ['How are Norwich City creating their chances?', page(teamChances, 'team', 10)],
  ])('reads "%s" as the question of its page', (question, expected) => {
    expect(standingRequest(ask(question), subjects)).toEqual(expected);
  });

  it('takes the season the app opens on for no season at all', () => {
    const body = ask(form, { context: { view: 'player', id: 1, comp: '2_27' } });
    expect(standingRequest(body, subjects)).toEqual(page(form, 'player', 1));
  });

  it('gives a persona starter one home, wherever it is pressed', () => {
    const [question] = CHAT_PERSONA_STARTERS.season;
    const wanted = ask(question, { context: { view: 'home' }, persona: 'season' });
    expect(standingRequest(ask(question), subjects)).toEqual(wanted);
    expect(standingRequest(ask(question, { context: { view: 'team', id: 10 } }), subjects)).toEqual(
      wanted,
    );
  });

  it.each(['player', 'similar', 'report'] as const)(
    'shares a player question between his pages (%s)',
    (view) => {
      const body = ask(form, { context: { view, id: 1 }, persona: 'scouting' });
      expect(standingRequest(body, subjects)).toEqual(page(form, 'player', 1));
    },
  );

  it('knows a named question later in a conversation, but not "this player"', () => {
    const later = (content: string): ChatRequestDto => ({
      messages: [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi.' },
        { role: 'user', content },
      ],
      context: { view: 'player', id: 1 },
    });
    expect(standingRequest(later('How is Jamie Vardy playing?'), subjects)).toEqual(
      page(form, 'player', 1),
    );
    expect(standingRequest(later(form), subjects)).toBeNull();
  });

  it.each([
    ['a name it does not know', ask('How is Vardy playing?')],
    ['more than the name', ask('How is Jamie Vardy playing away from home?')],
    ['a card in focus', ask('How is Jamie Vardy playing?', { focus: { card_id: 'x' } } as never)],
    [
      'a season picked by hand',
      ask('How is Jamie Vardy playing?', { context: { view: 'home', comp: '9_99' } }),
    ],
  ])('leaves %s as it was asked', (_, body) => {
    expect(standingRequest(body, subjects)).toBeNull();
  });
});
