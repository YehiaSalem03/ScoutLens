/**
 * Editor/IDE entry point: lets the Vitest extension see every package at once.
 * CI and `pnpm test` run each package's own `vitest run` through Turborepo, so
 * this file is not on the critical path.
 */
import { defineWorkspace } from 'vitest/config';

export default defineWorkspace(['apps/*', 'packages/*', 'data/pipeline', 'evals', 'discovery']);
