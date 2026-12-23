import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeCaseStudyResult, noCaseStudy } from '@/test/case-study';
import { loadCaseStudyPreview, mix } from './case-study';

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

describe('mix', () => {
  it('weights the first colour by its share', () => {
    expect(mix('#000000', '#ffffff', 1)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 0)).toBe('#ffffff');
    expect(mix('#000000', '#646464', 0.5)).toBe('#323232');
  });
});
