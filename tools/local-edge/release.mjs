// Copies built remotes into versioned release directories: .artifacts/releases/<id>/<version>/
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

export function hashDir(dir) {
  const hash = createHash("sha256");
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  for (const file of files) {
    hash.update(relative(dir, file).replaceAll("\\", "/")).update("\0").update(readFileSync(file));
  }
  return hash.digest("hex");
}

/** A published version is immutable. Different content needs a new version. */
export function releaseModule(
  id,
  releasesDir,
  distDir = join(root, "apps", `${id}-remote`, "dist"),
) {
  const manifest = JSON.parse(readFileSync(join(distDir, "mf-manifest.json"), "utf8"));
  const version = /^\/modules\/[^/]+\/(\d+\.\d+\.\d+)\/$/.exec(manifest.metaData.publicPath)?.[1];
  if (!version) throw new Error(`${id}: manifest publicPath is not a versioned module path`);
  const target = join(releasesDir, id, version);
  if (existsSync(target)) {
    if (hashDir(target) === hashDir(distDir)) return { id, version, status: "unchanged" };
    throw new Error(
      `${id}@${version} is already released with different content. Use a new version.`,
    );
  }
  cpSync(distDir, target, { recursive: true });
  return { id, version, status: "released" };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const releases = join(root, ".artifacts", "releases");
  // --clean discards local demo releases. A real pipeline never does this.
  if (process.argv.includes("--clean")) rmSync(releases, { recursive: true, force: true });
  for (const id of ["chat", "drive", "task"]) {
    const { version, status } = releaseModule(id, releases);
    console.log(`${id}@${version} ${status}`);
  }
}
