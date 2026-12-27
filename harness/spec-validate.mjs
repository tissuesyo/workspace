import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = new URL("../node_modules/@fission-ai/openspec/bin/openspec.js", import.meta.url);
const { status } = spawnSync(
  process.execPath,
  [fileURLToPath(cli), "validate", "bootstrap-workspace-poc", "--strict", "--no-interactive"],
  { stdio: "inherit", env: { ...process.env, OPENSPEC_TELEMETRY: "0", DO_NOT_TRACK: "1" } },
);
process.exit(status ?? 1);
