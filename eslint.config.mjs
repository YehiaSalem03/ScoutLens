/**
 * Shared flat config. Design position: type-aware rules stay off at the root so
 * `pnpm lint` is fast and needs no per-package tsconfig wiring; `tsc` (the
 * `typecheck` task) is the type gate. Prettier owns formatting, so stylistic
 * rules are disabled to prevent lint/format fights.
 */
import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      'data/raw/**',
      'data/build/**',
      'data/review/**',
      'data/frozen/**',
      'data/ml/.venv/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  prettier,
);
