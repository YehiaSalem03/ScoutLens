import globals from 'globals';
import root from '../../eslint.config.mjs';

// Browser + node globals: the web app has both server components and client components.
export default [
  ...root,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  { ignores: ['next-env.d.ts', 'playwright-report/**', 'test-results/**'] },
];
