module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js', '**/__tests__/**/*.test.js'],
  testPathIgnorePatterns: ['/node_modules/', '\\.node\\.test\\.js$'], // node:test files run via `node --test`
  transform: {},
  testTimeout: 30000,
  verbose: true,
  forceExit: true,
};
