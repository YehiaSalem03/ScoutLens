import root from '../../eslint.config.mjs';

// Nest resolves constructor dependencies from emitted decorator metadata, which needs the
// runtime import. `consistent-type-imports` would rewrite those to `import type` and break DI.
export default [
  ...root,
  { files: ['**/*.ts'], rules: { '@typescript-eslint/consistent-type-imports': 'off' } },
];
