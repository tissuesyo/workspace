// Builds the containers, runs tests/compose against them, and removes them again.
// Uses its own project name and port, so a running demo is not touched.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { root } from "./plan.mjs";

const PORT = process.env.WORKSPACE_TEST_PORT ?? "18088";
const env = { ...process.env, WORKSPACE_PORT: PORT, COMPOSE_PROJECT_NAME: "workspace-test" };
const files = ["docker-compose.yml", "docker-compose.mock.yml"];
const args = files.flatMap((file) => ["-f", join(root, "infra", file)]);
const compose = (...rest) =>
  spawnSync("docker", ["compose", ...args, ...rest], { cwd: root, env, stdio: "inherit" }).status;

let status;
try {
  status =
    compose("build", "--quiet") || compose("up", "--detach", "--wait", "--wait-timeout", "60");
  if (status) compose("logs", "--tail", "20");
  else {
    const reporter = process.env.COMPOSE_REPORT ? "list,json" : "list";
    const config = "tests/compose/playwright.config.ts";
    status = spawnSync(
      `corepack pnpm exec playwright test -c ${config} --trace off --reporter=${reporter}`,
      {
        cwd: root,
        env: { ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: process.env.COMPOSE_REPORT ?? "" },
        stdio: "inherit",
        shell: true,
      },
    ).status;
  }
} finally {
  compose("down", "--volumes", "--timeout", "3");
}
process.exit(status ?? 1);
