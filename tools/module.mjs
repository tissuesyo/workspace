// Changes which modules and versions the Workspace shows.
//   node tools/module.mjs list
//   node tools/module.mjs use <id> <version>     release or roll back a version
//   node tools/module.mjs add <module.json>      add an approved module
//   node tools/module.mjs remove <id>
// It checks that the version is really served before it changes the registry.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import https from "node:https";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { entryPathFor, parseRegistry } from "../packages/contracts/src/registry.ts";

const infra = fileURLToPath(new URL("../infra/", import.meta.url));
const file = join(process.env.REGISTRY_DIR ?? join(infra, "registry"), "registry.json");
const registry = JSON.parse(readFileSync(file, "utf8"));

function fail(message) {
  console.error(message);
  process.exit(1);
}
const find = (id) =>
  registry.modules.find((module) => module.id === id) ?? fail(`Unknown module: ${id}`);

function origin() {
  const env = join(infra, ".env");
  const saved = existsSync(env) ? readFileSync(env, "utf8") : "";
  const port = process.env.WORKSPACE_PORT ?? /^WORKSPACE_PORT=(\d+)/m.exec(saved)?.[1];
  return `https://workspace.test${port ? `:${port}` : ""}`;
}

function get(url) {
  const ca = readFileSync(join(infra, "certs", "ca", "ca.pem"));
  return new Promise((ok, reject) => {
    const request = https.get(url, { ca, timeout: 5000 }, (response) => {
      let body = "";
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () => ok({ status: response.statusCode, body }));
    });
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
  });
}

async function checkServed({ id, version, entry, remoteName }) {
  const url = origin() + entry;
  const { status, body } = await get(url).catch((error) => fail(`${url}: ${error.message}`));
  if (status !== 200) fail(`${url} answered ${status}. Start that version first.`);
  const manifest = JSON.parse(body);
  const path = `/modules/${id}/${version}/`;
  if (manifest.name !== remoteName || manifest.metaData?.publicPath !== path) {
    fail(`${url} is not a build of ${id}@${version}.`);
  }
}

function save() {
  const { rejected } = parseRegistry(registry);
  if (rejected.length)
    fail(`Not changed: ${rejected.map((r) => `${r.id}: ${r.reason}`).join("; ")}`);
  // Rename is atomic, so the BFF never reads half a file.
  writeFileSync(`${file}.next`, `${JSON.stringify(registry, null, 2)}\n`);
  renameSync(`${file}.next`, file);
}

const [command, target, version] = process.argv.slice(2);
if (command === "use" && target && version) {
  const module = find(target);
  Object.assign(module, { version, entry: entryPathFor(target, version) });
  await checkServed(module);
  save();
} else if (command === "add" && target) {
  const module = JSON.parse(readFileSync(resolve(target), "utf8"));
  if (registry.modules.some(({ id }) => id === module.id)) fail(`${module.id} is already listed.`);
  registry.modules.push(module);
  await checkServed(module);
  save();
} else if (command === "remove" && target) {
  registry.modules.splice(registry.modules.indexOf(find(target)), 1);
  save();
} else if (command !== "list") {
  fail("Usage: node tools/module.mjs list | use <id> <version> | add <module.json> | remove <id>");
}
for (const module of registry.modules) console.log(`${module.id}@${module.version}`);
