// Creates the local secrets and HTTPS certificate that Compose needs. Existing files are kept.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const infra = fileURLToPath(new URL("../infra/", import.meta.url));
const mkcert = (...args) => spawnSync("mkcert", args, { encoding: "utf8" });

const env = join(infra, ".env");
if (!existsSync(env)) {
  const names = ["REDIS_PASSWORD", "BFF_CLIENT_SECRET", "KEYCLOAK_ADMIN_PASSWORD"];
  const lines = names.map((name) => `${name}=${randomBytes(32).toString("hex")}`);
  lines.push(`DEMO_PASSWORD=${randomBytes(9).toString("base64url")}`, "");
  writeFileSync(env, lines.join("\n"), { mode: 0o600 });
  console.log("Created infra/.env. It contains the password of the demo users.");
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
if (!existsSync(join(certs, "edge.pem"))) {
  const files = ["-cert-file", join(certs, "edge.pem"), "-key-file", join(certs, "edge.key")];
  const { status, stderr } = mkcert(...files, "workspace.test", "auth.test");
  if (status !== 0) throw new Error(stderr);
  console.log("Created infra/certs for workspace.test and auth.test.");
}
console.log("Local setup is ready.");
