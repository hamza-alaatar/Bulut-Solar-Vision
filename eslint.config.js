import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'dist-demo/', 'node_modules/', 'test-results/', 'playwright-report/', 'gunes takip sistemi_files/'] },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } } },
  {
    files: ['app/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
  },
  {
    // The core must stay free of React, three.js and browser UI code.
    files: ['app/src/core/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['react*', 'three*', '@react-three/*', 'zustand*', '**/features/*', '**/scene/*', '**/state/*', '**/ui/*'] }] },
  },
  { files: ['tools/**', '*.config.*'], languageOptions: { globals: globals.node } },
);
