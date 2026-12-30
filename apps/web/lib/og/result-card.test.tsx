import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Result } from '@/lib/demo/result';
import { strings } from '@/lib/strings';
import { demoStrings as S } from '@/lib/strings-demo';
import { ResultImage } from './result-card';

// Made-up figures.
const result: Result = {
  query: { route: 'scout', pick: 'A', guess: 30 },
  job: 'Scout',
  title: 'Find the next one',
  heading: S.result.picked('Holder'),
  name: 'Ned Newman',
  sub: S.result.team('Town'),
  figures: [{ label: 'Rating', value: '71' }],
  guess: { label: S.result.guess(8), value: '30%' },
  shared: 'Scout’s pick: Ned Newman',
  description: 'A blind pick.',
  alt: 'Result card.',
};
const draw = (r: Result) =>
  renderToStaticMarkup(<ResultImage r={r} logo="data:image/png;base64,AAAA" />);

describe('the result card', () => {
  it('shows the pick, the figures, the guess and the data’s credit', () => {
    const html = draw(result);
    for (const text of ['Ned Newman', 'Town', '71', '30%', S.result.guess(8)])
      expect(html).toContain(text);
    expect(html).toContain(strings.footer.attribution);
    expect(html).toContain('data:image/png;base64,AAAA');
  });

  it('draws a score larger than a name', () => {
    const html = draw({ ...result, name: S.score.large(7), large: true });
    expect(html).toContain('7 out of 10');
    expect(html).toContain('font-size:120px');
  });

  it('leaves the guess off when there was none', () => {
    const unguessed = { ...result };
    delete unguessed.guess;
    expect(draw(unguessed)).not.toContain(S.result.guess(8));
  });
});
