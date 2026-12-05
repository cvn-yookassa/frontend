import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  outputDir: ".test-results",
  use: {
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    baseURL: "http://127.0.0.1:5227",
  },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 5227 --mode acceptance --strictPort",
    url: "http://127.0.0.1:5227/v1/session",
    timeout: 90000,
  },
});
