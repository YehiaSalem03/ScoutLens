import root from '../../eslint.config.mjs';

// Nest resolves constructor dependencies from emitted decorator metadata, which needs the
// runtime import. `consistent-type-imports` would rewrite those to `import type` and break DI.
export default [
  ...root,
  { files: ['**/*.ts'], rules: { '@typescript-eslint/consistent-type-imports': 'off' } },
  {
    // PLAN section 4: the provider SDK is reached through one file so budget, retry, ledger
    // and the circuit breaker cannot be bypassed.
    files: ['**/*.ts'],
    ignores: ['src/ai/llm/llm-client.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'openai',
              message:
                'Import the LLM client from src/ai/llm/llm-client.ts instead; it is the only file that may use the openai SDK.',
            },
          ],
          patterns: [
            {
              group: ['openai/*'],
              message: 'Only src/ai/llm/llm-client.ts may import the openai SDK.',
            },
          ],
        },
      ],
    },
  },
];
