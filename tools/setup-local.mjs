// Creates the local secrets and HTTPS certificate that Compose needs. Existing files are kept.
import { spawnSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const infra = fileURLToPath(new URL("../infra/", import.meta.url));
const mkcert = (...args) => spawnSync("mkcert", args, { encoding: "utf8" });

const env = join(infra, ".env");
const settings = existsSync(env) ? readFileSync(env, "utf8") : "";
const names = [
  "REDIS_PASSWORD",
  "BFF_CLIENT_SECRET",
  "DRIVE_SITE_CLIENT_SECRET",
  "TASK_SITE_CLIENT_SECRET",
  "KEYCLOAK_ADMIN_PASSWORD",
  "DEMO_PASSWORD",
].filter((name) => !new RegExp(`^${name}=.`, "m").test(settings));
if (names.length) {
  const secret = (name) =>
    name === "DEMO_PASSWORD"
      ? randomBytes(9).toString("base64url")
      : randomBytes(32).toString("hex");
  const lines = names.map((name) => `${name}=${secret(name)}\n`);
  const separator = settings && !settings.endsWith("\n") ? "\n" : "";
  writeFileSync(env, settings + separator + lines.join(""), { mode: 0o600 });
  console.log(`Added to infra/.env: ${names.join(", ")}. DEMO_PASSWORD is for the demo users.`);
}

const root = mkcert("-CAROOT").stdout?.trim();
if (!root || !existsSync(join(root, "rootCA.pem"))) {
  console.error("No local CA found. Install mkcert and run: mkcert -install");
  process.exit(1);
}
const certs = join(infra, "certs");
mkdirSync(join(certs, "ca"), { recursive: true });
// Only the public certificate of the CA is copied. Its private key stays in the mkcert folder.
copyFileSync(join(root, "rootCA.pem"), join(certs, "ca", "ca.pem"));
const hosts = ["workspace.test", "auth.test", "drive.test", "task.test"];
const current = join(certs, "edge.pem");
const complete =
  existsSync(current) &&
  hosts.every((host) => new X509Certificate(readFileSync(current)).checkHost(host));
if (!complete) {
  const files = ["-cert-file", join(certs, "edge.pem"), "-key-file", join(certs, "edge.key")];
  const { status, stderr } = mkcert(...files, ...hosts);
  if (status !== 0) throw new Error(stderr);
  console.log(`Created infra/certs for ${hosts.join(", ")}.`);
}
console.log("Local setup is ready.");
