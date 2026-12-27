// Builds the containers, runs tests/compose against them, and removes them again.
// Uses its own project name and port, so a running demo is not touched.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { root } from "./plan.mjs";

const env = {
  ...process.env,
  WORKSPACE_PORT: "8443",
  COMPOSE_PROJECT_NAME: "workspace-test",
  // Test requests from Node check TLS against the local CA. The browser uses the system store.
  NODE_EXTRA_CA_CERTS: join(root, "infra", "certs", "ca", "ca.pem"),
};
const run = (command, args, options = {}) =>
  spawnSync(command, args, { cwd: root, env, stdio: "inherit", ...options }).status;
const file = join(root, "infra", "docker-compose.yml");
const compose = (...args) => run("docker", ["compose", "-f", file, ...args]);

let status;
try {
  status =
    run(process.execPath, ["tools/setup-local.mjs"]) ||
    compose("build", "--quiet") ||
    compose("up", "--detach", "--wait", "--wait-timeout", "120");
  if (status) compose("logs", "--tail", "20");
  else {
    const reporter = process.env.COMPOSE_REPORT ? "list,json" : "list";
    const config = "tests/compose/playwright.config.ts";
    status = run(
      `corepack pnpm exec playwright test -c ${config} --trace off --reporter=${reporter}`,
      [],
      {
        env: { ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: process.env.COMPOSE_REPORT ?? "" },
        shell: true,
      },
    );
  }
} finally {
  if (!process.env.KEEP_CONTAINERS) compose("down", "--volumes", "--timeout", "3");
}
process.exit(status ?? 1);
