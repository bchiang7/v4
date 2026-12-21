// ESLint flat config.
//
// Ported from @upstatement/eslint-config/react (v1), which only ships the legacy
// .eslintrc format and pins ESLint 8. The formatting rules it enabled (indent,
// quotes, semi, comma-dangle, ...) are left out: they are deprecated in ESLint 9
// and Prettier already enforces them.
const js = require('@eslint/js');
const babelParser = require('@babel/eslint-parser');
const react = require('eslint-plugin-react');
const jsxA11y = require('eslint-plugin-jsx-a11y');
const prettier = require('eslint-config-prettier/flat');
const globals = require('globals');

module.exports = [
  {
    ignores: ['.cache/', 'public/', 'static/'],
  },
  js.configs.recommended,
  react.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  prettier,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: { presets: ['@babel/preset-react'] },
      },
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],

      // Best Practices
      curly: 'error',
      eqeqeq: 'error',
      'no-eq-null': 'error',

      // Variables
      'no-use-before-define': ['error', 'nofunc'],

      // Stylistic Issues
      'one-var': ['error', 'never'],

      // ECMAScript 6
      'arrow-body-style': ['error', 'as-needed'],
      'no-duplicate-imports': 'error',
      'no-useless-constructor': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'prefer-template': 'error',

      // React
      'react/no-unescaped-entities': ['error', { forbid: ['>', '"', '}'] }],
      // Gatsby passes these to pages and their `Head` export. `Head` can't carry propTypes:
      // Gatsby strips the export from the page bundle, so `Head.propTypes = ...` would throw.
      'react/prop-types': ['error', { ignore: ['location', 'data', 'pageContext'] }],
      'react/react-in-jsx-scope': 'off',
    },
  },
];
