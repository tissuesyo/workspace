import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const project = "workspace-test";
export const port = process.env.WORKSPACE_PORT!;
export const ORIGIN = `https://workspace.test:${port}`;
export const AUTH = `https://auth.test:${port}`;
export const DRIVE_SITE = `https://drive.test:${port}`;
const env = readFileSync(new URL("../../infra/.env", import.meta.url), "utf8");
const setting = (name: string) => new RegExp(`^${name}=(.+)$`, "m").exec(env)![1]!;
export const password = setting("DEMO_PASSWORD");
export const clientSecrets = {
  "workspace-bff": setting("BFF_CLIENT_SECRET"),
  "drive-web": setting("DRIVE_SITE_CLIENT_SECRET"),
};
export type Client = keyof typeof clientSecrets;

export const docker = (...args: string[]) => {
  const result = spawnSync("docker", args, { encoding: "utf8", maxBuffer: 64 << 20 });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
};
export const container = (service: string) => `${project}-${service}-1`;
export const stop = (service: string) => docker("stop", "--time", "2", container(service));
export const start = async (service: string) => {
  docker("start", container(service));
  await expect
    .poll(() => docker("inspect", "-f", "{{.State.Health.Status}}", container(service)), {
      timeout: 40_000,
    })
    .toBe("healthy");
};

/** Runs Keycloak's own admin tool inside its container. The admin API is not public. */
export const keycloak = (command: string) =>
  docker(
    "exec",
    container("keycloak"),
    "bash",
    "-c",
    `cd /opt/keycloak/bin && ./kcadm.sh config credentials --config /tmp/kcadm --server http://localhost:8080 --realm master --user admin --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" 2>/dev/null && ./kcadm.sh ${command} --config /tmp/kcadm`,
  );

export const SESSION = "__Host-workspace_session";
export const sessionCookie = async (context: BrowserContext, origin = ORIGIN) =>
  (await context.cookies(origin)).find(({ name }) => name === SESSION)!;

const redis = (command: string, kind: string, cookieValue: string, client: Client) => {
  const key = `${client}:${kind}:${createHash("sha256").update(cookieValue).digest("base64url")}`;
  const script = 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli "$1" "$2"';
  return docker("exec", container("redis"), "sh", "-c", script, "sh", command, key);
};
/** What the BFF stored for one cookie value, or null. Redis keys hold only a hash of the value. */
export function storedSession(cookieValue: string, client: Client = "workspace-bff") {
  const raw = redis("GET", "session", cookieValue, client);
  return raw ? (JSON.parse(raw) as Record<string, string>) : null;
}
/** The exchanged tokens of one session by scope. */
export function storedTokens(cookieValue: string, client: Client = "workspace-bff") {
  const lines = redis("HGETALL", "tokens", cookieValue, client).split(/\r?\n/).filter(Boolean);
  const tokens: Record<string, string> = {};
  for (let i = 0; i < lines.length; i += 2) {
    tokens[lines[i]!] = (JSON.parse(lines[i + 1]!) as { Value: string }).Value;
  }
  return tokens;
}
export const claimsOf = (token: string) =>
  JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()) as {
    aud?: string | string[];
    scope: string;
    typ: string;
    azp: string;
    sub: string;
    exp: number;
  };

/** Calls a domain API from a container on the private network, without the BFF. */
export function callApi(url: string, authorization: string, body?: string) {
  const { stderr } = spawnSync(
    "docker",
    [
      ...["run", "--rm", "--network", `${project}_services`, "nginx:1.30.9-alpine"],
      ...["wget", "-S", "-q", "-O", "/dev/null", "--header", `Authorization: ${authorization}`],
      ...["--header", "X-User-Id: alice"],
      ...(body ? ["--header", "Content-Type: application/json", "--post-data", body] : []),
      `http://${url}`,
    ],
    { encoding: "utf8" },
  );
  return Number(/HTTP\/1\.1 (\d{3})/.exec(stderr)?.[1]);
}

export const nav = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("link", { name });
export const title = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });

export async function submitPassword(page: Page, user: string, origin = ORIGIN) {
  await expect(page).toHaveURL((url) => url.origin === AUTH);
  await page.locator("#username").fill(user);
  await page.locator("#password").fill(password);
  await page.locator("#kc-login").click();
  await expect(page).toHaveURL((url) => url.origin === origin);
}
export async function signIn(page: Page, user: string, path = "/") {
  await page.goto(path);
  await page.getByRole("button", { name: "登入" }).click();
  await submitPassword(page, user);
  await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
}

export const mutation = async (request: APIRequestContext) => {
  const me = (await (await request.get("/api/me")).json()) as { csrfToken: string };
  return { "X-CSRF-Token": me.csrfToken, Origin: ORIGIN };
};
