// Builds the containers, runs tests/compose against them, and removes them again.
// Arguments select tests, for example `corepack pnpm test:compose delivery`.
// `corepack pnpm measure <label>` measures performance instead.
// Uses its own project name and port, so a running demo is not touched.
import { spawnSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";
import { root } from "./plan.mjs";

// Tests change these files, so they get copies.
const config = join(root, ".artifacts", "compose-config");
rmSync(config, { recursive: true, force: true });
cpSync(join(root, "infra", "registry"), join(config, "registry"), { recursive: true });
cpSync(join(root, "infra", "nginx", "routes"), join(config, "routes"), { recursive: true });

const env = {
  ...process.env,
  WORKSPACE_PORT: "8443",
  COMPOSE_PROJECT_NAME: "workspace-test",
  COMPOSE_PROFILES: "sites",
  REGISTRY_DIR: join(config, "registry"),
  ROUTES_DIR: join(config, "routes"),
  // Test requests from Node check TLS against the local CA. The browser uses the system store.
  NODE_EXTRA_CA_CERTS: join(root, "infra", "certs", "ca", "ca.pem"),
};
const run = (command, args, options = {}) =>
  spawnSync(command, args, { cwd: root, env, stdio: "inherit", ...options }).status;
const file = join(root, "infra", "docker-compose.yml");
const compose = (...args) => run("docker", ["compose", "-f", file, ...args]);

const remove = () => compose("down", "--volumes", "--remove-orphans", "--timeout", "3");

let status;
try {
  status =
    run(process.execPath, ["tools/setup-local.mjs"]) ||
    remove() || // OPS-01 starts from nothing.
    compose("build", "--quiet") ||
    compose("up", "--detach", "--wait", "--wait-timeout", "120");
  if (status) compose("logs", "--tail", "20");
  else if (process.argv[2] === "measure") {
    status = run(process.execPath, ["tools/measure.mjs", ...process.argv.slice(3)]);
  } else {
    const reporter = process.env.COMPOSE_REPORT ? "list,json" : "list";
    const settings = "tests/compose/playwright.config.ts";
    status = run(
      `corepack pnpm exec playwright test -c ${settings} --trace off --reporter=${reporter} ${process.argv.slice(2).join(" ")}`,
      [],
      {
        env: { ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: process.env.COMPOSE_REPORT ?? "" },
        shell: true,
      },
    );
  }
} finally {
  if (!process.env.KEEP_CONTAINERS) remove();
}
process.exit(status ?? 1);
