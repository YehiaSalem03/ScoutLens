import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from './env';

describe('loadEnv', () => {
  it('defaults the data scope to pl1516, never a larger one', () => {
    expect(loadEnv({}).DATA_SCOPE).toBe('pl1516');
  });

  it('coerces numbers and booleans from strings', () => {
    const env = loadEnv({ PORT: '4000', TRUST_PROXY: 'true', DOCS_ENABLED: '0' });
    expect(env.PORT).toBe(4000);
    expect(env.TRUST_PROXY).toBe(true);
    expect(env.DOCS_ENABLED).toBe(false);
  });

  it('treats an empty value (blank .env line) as unset', () => {
    expect(loadEnv({ PORT: '', DATA_SCOPE: '' }).PORT).toBe(3001);
  });

  it('turns the API docs off along with the public demo', () => {
    expect(loadEnv({ PUBLIC_DEMO: 'false', DOCS_ENABLED: 'true' }).DOCS_ENABLED).toBe(false);
    expect(loadEnv({ DOCS_ENABLED: 'true' }).DOCS_ENABLED).toBe(true);
  });

  it('lists every bad variable in one error', () => {
    try {
      loadEnv({ PORT: 'abc', DATA_SCOPE: 'everything', DUCKDB_MEMORY_LIMIT: 'lots' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(EnvError);
      const issues = (e as EnvError).issues.join('\n');
      expect(issues).toContain('PORT');
      expect(issues).toContain('DATA_SCOPE');
      expect(issues).toContain('DUCKDB_MEMORY_LIMIT');
    }
  });
});
