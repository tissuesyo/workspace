import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createStack } from "./stack.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const stack = await createStack({
  shellDir: at("../../apps/workspace-shell/dist"),
  releasesDir: at("../../.artifacts/releases"),
  registry: JSON.parse(readFileSync(at("./registry.json"), "utf8")),
  port: Number(process.env.PORT ?? 8088),
});
console.log(`Workspace (mock data, no sign-in): ${stack.url}`);
