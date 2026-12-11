/** @type {import('jest').Config} */
// Firestore rules tests only (src/firebase/firestore.rules.test.ts).
// They require a running Firestore emulator on 127.0.0.1:8080:
//   npm test        -> starts the emulator via `firebase emulators:exec`
//                      (firebase CLI required, same as the deploy scripts)
//   npm run test:jest -> jest only, for when the emulator is already running
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/firestore.rules.test.ts'],
  testTimeout: 30000,
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        // The app tsconfig targets ESM/bundler resolution; jest needs CJS.
        tsconfig: {
          module: 'commonjs',
          moduleResolution: 'node',
          target: 'ES2022',
          esModuleInterop: true,
          skipLibCheck: true,
          types: ['jest', 'node'],
        },
      },
    ],
  },
};
