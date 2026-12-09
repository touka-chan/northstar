/** Jest configuration for API end-to-end tests (SRS §18). */
module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  rootDir: ".",
  testRegex: "test/.*\\.e2e-spec\\.ts$",
  globalSetup: "<rootDir>/test/global-setup.ts",
  globalTeardown: "<rootDir>/test/global-teardown.ts",
  testTimeout: 180000,
  maxWorkers: 1,
  // The embedded PostgreSQL child process keeps handles open after the run.
  forceExit: true,
};
