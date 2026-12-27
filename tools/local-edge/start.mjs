import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { binDir, buildMock } from "../../harness/go.mjs";
import { createStack } from "./stack.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
await buildMock();
const stack = await createStack({
  shellDir: at("../../apps/workspace-shell/dist"),
  releasesDir: at("../../.artifacts/releases"),
  registry: JSON.parse(readFileSync(at("../../infra/registry/registry.json"), "utf8")),
  binDir,
  port: Number(process.env.PORT ?? 8088),
});
console.log(`Workspace (mock data, no sign-in): ${stack.url}`);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void stack.close().then(() => process.exit(0)));
}
