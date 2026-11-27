// Feature BASE
/** @type {import('eslint').Linter.Config} */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: { sourceType: 'module', ecmaVersion: 2022 },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended', 'prettier'],
  env: { node: true, es2022: true, jest: true },
  ignorePatterns: ['dist/', 'node_modules/', 'coverage/', '.eslintrc.cjs'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    '@typescript-eslint/no-floating-promises': 'off',
    'no-console': 'off',
  },
  overrides: [
    {
      // Regla 1 y 2 del plan: dominio y aplicación no conocen el framework ni la infraestructura.
      files: ['src/domain/**/*.ts', 'src/application/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              { group: ['@nestjs/*', '@prisma/*', 'amqplib', 'axios', 'opossum', 'passport*'], message: 'domain/ y application/ no importan frameworks ni infraestructura.' },
              { group: ['**/infrastructure/*', '**/infrastructure'], message: 'domain/ y application/ no dependen de infrastructure/.' },
            ],
          },
        ],
      },
    },
    {
      files: ['src/domain/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              { group: ['@nestjs/*', '@prisma/*', 'amqplib', 'axios', 'opossum', 'passport*'], message: 'domain/ no importa frameworks.' },
              { group: ['**/infrastructure/*', '**/application/*'], message: 'domain/ no depende de otras capas.' },
            ],
          },
        ],
      },
    },
    {
      files: ['test/**/*.ts'],
      rules: { '@typescript-eslint/no-require-imports': 'off' },
    },
  ],
};
