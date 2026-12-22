// @vitest-environment node
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CASE_STUDY_FILES } from '@/lib/repo-url';

const inRepo = (path: string) => fileURLToPath(new URL(`../../../../${path}`, import.meta.url));

describe("the case study's evidence", () => {
  it('links only to files the repository holds', () => {
    for (const path of Object.values(CASE_STUDY_FILES))
      expect(existsSync(inRepo(path)), path).toBe(true);
  });
});
