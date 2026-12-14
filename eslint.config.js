import parser from '@typescript-eslint/parser';

export default [
  { ignores: ['**/.svelte-kit/**', '**/build/**'] },
  { files: ['**/*.ts'], languageOptions: { parser } },
  { files: ['**/*.{ts,js}'], rules: { 'no-debugger': 'error', 'no-unreachable': 'error', 'no-dupe-keys': 'error' } },
];
