import { expect, test, type APIRequestContext } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AUTH,
  callApi,
  claimsOf,
  clientSecrets,
  container,
  docker,
  mutation,
  root,
  sessionCookie,
  signIn,
  storedSession,
  storedTokens,
  type Client,
} from "./helpers.ts";

const apiScopes = (scope: string) => scope.split(" ").filter((name) => name.includes("."));

/** Asks Keycloak directly, with the real credentials of a client. */
async function exchange(
  request: APIRequestContext,
  client: Client,
  subject: string,
  options: Record<string, string>,
) {
  const response = await request.post(`${AUTH}/realms/workspace/protocol/openid-connect/token`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`${client}:${clientSecrets[client]}`).toString("base64")}`,
    },
    form: {
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: subject,
      subject_token_type: "urn:ietf:params:oauth:token-type:access_token",
      ...options,
    },
  });
  const body = (await response.json()) as { access_token?: string; error?: string };
  return { status: response.status(), ...body };
}

test("AUTH-13 each API gets a token only for itself and the action", async ({ page, context }) => {
  await signIn(page, "alice");
  const headers = await mutation(page.request);
  const created = await page.request.post("/api/drive/files", {
    headers,
    data: { name: "exchange.txt", sizeBytes: 1 },
  });
  expect(created.status()).toBe(201);
  for (const path of ["chat/messages", "drive/files", "task/tasks"]) {
    expect((await page.request.get(`/api/${path}`)).status()).toBe(200);
  }
  const { value } = await sessionCookie(context);
  const signInToken = claimsOf(storedSession(value)!.AccessToken!);
  expect(JSON.stringify(signInToken.aud ?? "")).not.toContain("-api");
  expect(apiScopes(signInToken.scope)).toEqual([]);
  const tokens = storedTokens(value);
  expect(Object.keys(tokens).sort()).toEqual([
    "chat.read",
    "drive.read",
    "drive.write",
    "task.read",
  ]);
  for (const [scope, token] of Object.entries(tokens)) {
    const claims = claimsOf(token);
    expect(claims.aud).toBe(`${scope.split(".")[0]}-api`);
    expect(apiScopes(claims.scope)).toEqual([scope]);
    expect(claims.sub).toBe(signInToken.sub);
    expect(claims.exp).toBeLessThanOrEqual(signInToken.exp);
  }
});

test("AUTH-14 a real token is refused by another API and for another action", async ({
  page,
  context,
}) => {
  await signIn(page, "alice");
  const files = async () => (await page.request.get("/api/drive/files")).text();
  const before = await files();
  const { value } = await sessionCookie(context);
  const read = `Bearer ${storedTokens(value)["drive.read"]!}`;
  const body = JSON.stringify({ name: "forbidden.txt", sizeBytes: 1 });
  expect(callApi("drive-api:8080/api/drive/files", read)).toBe(200);
  expect(callApi("drive-api:8080/api/drive/files", read, body)).toBe(403);
  expect(callApi("task-api:8080/api/task/tasks", read)).toBe(401);
  expect(callApi("chat-api:8080/api/chat/messages", read)).toBe(401);
  expect(await files()).toBe(before);
});

test("AUTH-15 Keycloak refuses exchanges that were not allowed", async ({
  page,
  context,
  browser,
  request,
}) => {
  await signIn(page, "alice");
  const alice = storedSession((await sessionCookie(context)).value)!.AccessToken!;
  const other = await browser.newContext({ baseURL: page.url() });
  const bobPage = await other.newPage();
  await signIn(bobPage, "bob");
  const bob = storedSession((await sessionCookie(other)).value)!.AccessToken!;
  await other.close();

  const drive = { audience: "drive-api", scope: "drive.read" };
  const allowed = await exchange(request, "workspace-bff", alice, drive);
  expect(allowed.status).toBe(200);
  const attempts: [string, Client, string, Record<string, string>][] = [
    ["user without the role", "workspace-bff", bob, drive],
    ["scope of another API", "workspace-bff", alice, { ...drive, audience: "task-api" }],
    ["unknown audience", "workspace-bff", alice, { ...drive, audience: "other-api" }],
    ["unknown scope", "workspace-bff", alice, { ...drive, scope: "drive.admin" }],
    ["token of another client", "drive-web", alice, drive],
  ];
  for (const [name, client, subject, options] of attempts) {
    const answer = await exchange(request, client, subject, options);
    expect([400, 403], name).toContain(answer.status);
    expect(answer.access_token, name).toBeUndefined();
  }
  // Without an audience Keycloak answers, but the token opens nothing.
  const wide = await exchange(request, "workspace-bff", bob, { scope: "drive.read" });
  expect(callApi("drive-api:8080/api/drive/files", `Bearer ${wide.access_token}`)).toBe(401);
});

test("AUTH-16 two users never share tokens, and sign-out deletes them", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page, "alice");
  const other = await browser.newContext({ baseURL: page.url() });
  const bobPage = await other.newPage();
  await signIn(bobPage, "bob");
  const read = async (from: APIRequestContext) => (await from.get("/api/task/tasks")).text();
  const [alice, bob] = [await read(page.request), await read(other.request)];
  expect(alice).not.toBe(bob);
  const answers = await Promise.all(
    Array.from({ length: 40 }, (_, i) => read(i % 2 ? other.request : page.request)),
  );
  answers.forEach((answer, i) => expect(answer === (i % 2 ? bob : alice)).toBe(true));

  const mine = (await sessionCookie(context)).value;
  const theirs = (await sessionCookie(other)).value;
  expect(Object.keys(storedTokens(mine)).length).toBeGreaterThan(0);
  const headers = await mutation(page.request);
  expect((await page.request.post("/auth/logout", { headers })).status()).toBe(200);
  expect(storedTokens(mine)).toEqual({});
  expect(Object.keys(storedTokens(theirs)).length).toBeGreaterThan(0);
  expect(await read(other.request)).toBe(bob);
  await other.close();
});

test("OPS-05 no exchange means no call to the API", async ({ page }) => {
  await signIn(page, "alice");
  const headers = await mutation(page.request);
  const list = async () => (await page.request.get("/api/task/tasks")).text();
  const before = await list();
  const create = () =>
    page.request.post("/api/task/tasks", { headers, data: { title: "outage" }, timeout: 15_000 });
  const since = new Date().toISOString();
  docker("pause", container("keycloak"));
  try {
    const started = Date.now();
    const response = await create();
    expect(response.status()).toBe(503);
    expect(await response.text()).toContain("UNAVAILABLE");
    expect(Date.now() - started).toBeLessThan(12_000);
    const { stdout } = spawnSync("docker", ["logs", "--since", since, container("task-api")], {
      encoding: "utf8",
    });
    expect(stdout).not.toContain('"method":"POST"');
    // Reading goes on, because that token is in the cache.
    expect(await list()).toBe(before);
  } finally {
    docker("unpause", container("keycloak"));
  }
  await expect.poll(async () => (await create()).status(), { timeout: 20_000 }).toBe(201);
});

test("OPS-04 the measurement gives a complete report", () => {
  test.setTimeout(90_000);
  const { status, stderr } = spawnSync(process.execPath, ["tools/measure.mjs", "gate", "--quick"], {
    cwd: root,
    encoding: "utf8",
  });
  expect(status, stderr).toBe(0);
  const report = JSON.parse(
    readFileSync(join(root, ".artifacts/performance-gate.json"), "utf8"),
  ) as {
    commit: string;
    environment: Record<string, unknown>;
    scenarios: Record<string, { samples: number; errors: number; keycloakTokenRequests: number }>;
  };
  expect(report.commit).toMatch(/^[0-9a-f]{7,}$/);
  expect(report.environment.docker).toBeTruthy();
  for (const result of Object.values(report.scenarios)) {
    expect(result).toMatchObject({ errors: 0 });
    expect(result.samples).toBeGreaterThan(0);
  }
  // 5 sign-ins; each needs one token for each of three APIs; then the cache is enough.
  expect(report.scenarios.firstRequest!.keycloakTokenRequests).toBe(15);
  expect(report.scenarios.steady!.keycloakTokenRequests).toBe(0);
});
