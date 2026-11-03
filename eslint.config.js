import eslint from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const reactHooksConfig = {
  ...reactHooks.configs.flat.recommended,
  files: ['apps/web/**/*.{ts,tsx}', 'packages/report-template/**/*.{ts,tsx}'],
};

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**'],
  },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  reactHooksConfig,
  prettier,
);
