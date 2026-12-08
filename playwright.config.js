
const { defineConfig } = require('@playwright/test');

// Runs the app and tests together.
module.exports = defineConfig({
  testDir: './tests',
  timeout: 60000,
  workers: 1,

  use: {
    baseURL: 'http://localhost:3000',
    trace: 'off',
    channel: 'chrome',
  },

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 120000,
  },
});
