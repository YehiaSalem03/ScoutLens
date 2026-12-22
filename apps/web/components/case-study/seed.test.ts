// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { FIXTURE_DB, seedCaseStudy } from '../../e2e/seed-case-study';

describe('the e2e seed', () => {
  it('fills the fixture database and no other', async () => {
    const real = FIXTURE_DB.replace(/fixture-a[\\/]/, '');
    const other = FIXTURE_DB.replace('fixture-a', 'fixture-b');
    await expect(seedCaseStudy(real)).rejects.toThrow(/refusing to seed/);
    await expect(seedCaseStudy(other)).rejects.toThrow(/refusing to seed/);
  });
});
