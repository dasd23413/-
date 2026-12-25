// v15 P11 — minimal ESLint flat config (type checking stays in `tsc --noEmit`, which `npm run verify` runs first).
// Parser: @babel/eslint-parser + preset-typescript (typescript-eslint v8 does not accept TypeScript 7 yet).
// Goal: catch cheap hygiene issues tsc does not flag — explicit `any`, `var`, loose equality, stray console.log,
// and React Hooks violations. Errors fail `npm run lint`; warnings are informational only.
import babelParser from '@babel/eslint-parser';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'docs/**', 'public/**', 'tools/**', 'tests/**', 'eslint.config.js', 'vite.config.*'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          presets: [
            ['@babel/preset-typescript'],
            ['@babel/preset-react', { runtime: 'automatic' }],
          ],
        },
      },
    },
    rules: {
      'no-var': 'error',
      'prefer-const': 'warn',
      eqeqeq: ['warn', 'smart'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'no-restricted-syntax': [
        'error',
        { selector: 'TSAnyKeyword', message: 'Explicit `any` is banned — use `unknown` or a concrete type.' },
      ],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
];