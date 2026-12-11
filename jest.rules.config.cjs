/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/firebase/firestore.rules.test.ts'],
  testTimeout: 30000,
  transformIgnorePatterns: ['/node_modules/(?!@noble/)'],
  transform: {
    '^.+\\.[tj]sx?$': '<rootDir>/jest.transform.cjs',
  },
};
