const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './e2e',
  // `.e2e.*`, not `.spec.*`: Vitest's `include` would otherwise pick these up.
  testMatch: '**/*.e2e.{js,ts}',
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure'
  }
});
