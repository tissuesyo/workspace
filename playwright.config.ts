import { defineConfig } from "@playwright/test";

// Tests run against production builds. Run `pnpm build` first; `pnpm gate` does both.
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".artifacts/test-results",
  timeout: 60_000,
  workers: 3,
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  use: {
    // Uses the installed browser on Windows. Set PW_CHANNEL=chromium for a Playwright browser.
    channel: process.env.PW_CHANNEL ?? "msedge",
    screenshot: "only-on-failure",
    viewport: { width: 1280, height: 800 },
  },
});
