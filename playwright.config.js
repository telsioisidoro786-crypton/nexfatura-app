/**
 * playwright.config.js — Configuração E2E para NexFatura
 *
 * Usa Edge do sistema (não precisa baixar Chromium).
 * Servidor local serve www/ para testes web puros.
 */
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 5_000 },
  fullyParallel: false, // Serial: testes dependem de estado do IndexedDB
  retries: 2, // picos de CPU/memória desta máquina atrasam PBKDF2/timers —
  // sem retry qualquer pico derruba um spec aleatório por timing
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'tests/e2e/report' }]],
  use: {
    browserName: 'chromium',
    channel: 'msedge',
    headless: true,
    viewport: { width: 412, height: 915 }, // Pixel 7 dimensions
    launchOptions: {
      args: [
        '--disable-web-security', // Allow IndexedDB from file:// if needed
        // Anti-throttle: headless tabs ainda são "background" para o
        // Chromium — sem estas flags os setTimeout/PBKDF2 atrasam no
        // completeLogin e os waitForFunction estouram sob carga da máquina
        '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-gpu',
      ],
    },
    // Serve www/ directory
    baseURL: 'http://localhost:3847',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node tests/e2e/test-server.js',
    port: 3847,
    reuseExistingServer: true,
    timeout: 15_000,
  },
  projects: [
    {
      name: 'e2e',
      testMatch: /.*\.spec\.js$/,
    },
  ],
});
