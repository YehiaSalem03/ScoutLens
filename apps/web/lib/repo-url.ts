/**
 * Addresses that pages link to: the repository on GitHub and the case study.
 *
 * Design position: no 'use client' here. A server component cannot read a value out of a client
 * file, and both kinds of component link to the repository.
 */

/** Override when the repository is hosted elsewhere. */
export const REPO_URL =
  process.env.NEXT_PUBLIC_REPO_URL ?? 'https://github.com/YehiaSalem03/ScoutLens';

/** A file of the repository as GitHub shows it on the main branch. */
export const repoFileUrl = (path: string): string => `${REPO_URL}/blob/main/${path}`;

export const CASE_STUDY_PATH = '/case-studies/would-scoutlens-have-found-them';

/** What the case study links to as its evidence; a test checks that each file is in the repository. */
export const CASE_STUDY_FILES = {
  rules: 'docs/case-study/PROTOCOL.md',
  writeup: 'docs/case-study/WRITEUP.md',
  frozenBuild: 'docs/case-study/FROZEN_BUILD.md',
  scoring: 'data/ml/ml/casestudy/score.py',
  leakTest: 'data/pipeline/src/frozen/verify.ts',
} as const;
