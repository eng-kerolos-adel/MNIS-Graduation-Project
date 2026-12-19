/** Unit + e2e tests. They never touch a real database or Firebase: both are replaced by fakes. */
module.exports = {
  rootDir: '.',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/test/**/*.spec.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.test.json' }] },
  moduleNameMapper: { '^firebase-admin(/.*)?$': '<rootDir>/test/stubs/firebase-admin.ts' },
  setupFiles: ['<rootDir>/test/setup-env.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/firebase-function.ts'],
  testTimeout: 20000,
};
