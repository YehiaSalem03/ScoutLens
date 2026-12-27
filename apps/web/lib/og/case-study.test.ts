import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shortAnswer } from '@/components/case-study/story';
import type { CaseStudy } from '@/lib/api';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';
import { makeCaseStudy, makeCaseStudyResult, noCaseStudy } from '@/test/case-study';
import { CaseStudyImage, loadCaseStudyPreview, mix } from './case-study';

const fetchCaseStudy = vi.fn();
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchCaseStudy: () => fetchCaseStudy(),
  fetchMeta: () => Promise.reject(new Error('down')),
}));
afterEach(() => fetchCaseStudy.mockReset());

describe('loadCaseStudyPreview', () => {
  it('reads the study, even when the competition names cannot be read', async () => {
    const result = makeCaseStudyResult();
    fetchCaseStudy.mockResolvedValue(result);
    const preview = await loadCaseStudyPreview();
    expect(preview?.study).toBe(result.study);
    expect(preview?.comp).toBeTruthy();
  });

  it('is null without results or without the API, so the site picture is served', async () => {
    fetchCaseStudy.mockResolvedValue(noCaseStudy());
    expect(await loadCaseStudyPreview()).toBeNull();
    fetchCaseStudy.mockRejectedValue(new Error('down'));
    expect(await loadCaseStudyPreview()).toBeNull();
  });
});

describe('CaseStudyImage', () => {
  afterEach(cleanup);
  const S = caseStudyStrings;
  const study = makeCaseStudy();
  const drawn = (s: CaseStudy) =>
    render(createElement(CaseStudyImage, { p: { study: s, comp: 'League' }, logo: 'data:,' }))
      .container.textContent;

  it('draws the headline and the finds as magnets', () => {
    const text = drawn(study);
    expect(text).toContain(S.story.headline(2));
    expect(text).toContain('SCCedar');
    expect(text).toContain('SGGorse');
    expect(text).not.toContain('official test');
  });

  it('adds the combined list, tagged, when it is better', () => {
    const text = drawn({
      ...study,
      rates: study.rates.map((r) => (r.rule === 'combined' ? { ...r, hits: 12 } : r)),
    });
    expect(text).toContain('you find 12 of 15');
    expect(text).toContain(S.band.afterOfficial(11, 15));
  });

  it('keeps the question, the answer and the board when nothing was found', () => {
    const nothing = { ...study, picks: study.picks.filter((p) => p.rule !== 'scoutlens') };
    const text = drawn(nothing);
    expect(text).toContain(S.title);
    expect(text).toContain(answerText(shortAnswer(nothing)));
    expect(text).toContain(S.board.hitLine);
  });
});

describe('mix', () => {
  it('weights the first colour by its share', () => {
    expect(mix('#000000', '#ffffff', 1)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 0)).toBe('#ffffff');
    expect(mix('#000000', '#646464', 0.5)).toBe('#323232');
  });
});
