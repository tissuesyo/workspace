import base from "../../playwright.config.ts";

// All tests share one set of containers and some stop services, so they run one at a time.
export default {
  ...base,
  testDir: ".",
  outputDir: "../../.artifacts/compose-results",
  workers: 1,
  fullyParallel: false,
  use: { ...base.use, baseURL: `https://workspace.test:${process.env.WORKSPACE_PORT}` },
};
