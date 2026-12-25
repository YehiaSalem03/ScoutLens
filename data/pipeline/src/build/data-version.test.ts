import { describe, expect, it } from 'vitest';
import { computeDataVersion, tunablesHash } from './data-version.ts';

const base = {
  pipelineVersion: '0.1.0',
  matchStamps: ['2:b', '1:a'],
  xgModelId: 'none',
  xtGridId: 'none',
  tunablesHash: 't1',
};

describe('computeDataVersion', () => {
  it('is 12 hex chars and independent of stamp order', () => {
    expect(computeDataVersion(base)).toMatch(/^[0-9a-f]{12}$/);
    expect(computeDataVersion({ ...base, matchStamps: ['1:a', '2:b'] })).toBe(
      computeDataVersion(base),
    );
  });
  it('changes when any ingredient changes', () => {
    const v = computeDataVersion(base);
    for (const change of [
      { pipelineVersion: '0.2.0' },
      { matchStamps: ['1:a', '2:c'] },
      { xgModelId: 'lr-1' },
      { xtGridId: 'xt-1' },
      { tunablesHash: 't2' },
    ]) {
      expect(computeDataVersion({ ...base, ...change })).not.toBe(v);
    }
  });
  it('moves with the roles id, and a missing or none id leaves the hash as it was', () => {
    const v = computeDataVersion(base);
    expect(computeDataVersion({ ...base, rolesId: 'none' })).toBe(v);
    expect(computeDataVersion({ ...base, rolesId: 'roles-a' })).not.toBe(v);
    expect(computeDataVersion({ ...base, rolesId: 'roles-a' })).not.toBe(
      computeDataVersion({ ...base, rolesId: 'roles-b' }),
    );
  });
  it('keeps the hash it always had without a settings id, and moves with one', () => {
    expect(computeDataVersion(base)).toBe('a42523c347bd');
    expect(computeDataVersion({ ...base, settingsId: 'frozen-a' })).not.toBe('a42523c347bd');
  });
  it('moves with a case study id, and keeps the hash it had without one', () => {
    expect(computeDataVersion({ ...base, caseStudyId: undefined })).toBe('a42523c347bd');
    expect(computeDataVersion({ ...base, caseStudyId: 'case-a' })).not.toBe('a42523c347bd');
    expect(computeDataVersion({ ...base, caseStudyId: 'case-a' })).not.toBe(
      computeDataVersion({ ...base, caseStudyId: 'case-b' }),
    );
  });
  it('moves with a ratings id, and a missing or none id leaves the hash as it was', () => {
    expect(computeDataVersion({ ...base, ratingsId: 'none' })).toBe('a42523c347bd');
    expect(computeDataVersion({ ...base, ratingsId: 'ratings-a' })).not.toBe('a42523c347bd');
    expect(computeDataVersion({ ...base, ratingsId: 'ratings-a' })).not.toBe(
      computeDataVersion({ ...base, ratingsId: 'ratings-b' }),
    );
  });
  it('hashes the shared tunables file, or reports none when it is absent', async () => {
    expect(await tunablesHash()).toMatch(/^[0-9a-f]{16}$/);
    expect(await tunablesHash('Z:/does/not/exist')).toBe('none');
  });
});
