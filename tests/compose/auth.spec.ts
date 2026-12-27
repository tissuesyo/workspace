import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import {
  AUTH,
  container,
  docker,
  keycloak,
  mutation,
  nav,
  ORIGIN,
  project,
  SESSION,
  sessionCookie,
  signIn,
  storedSession,
  title,
} from "./helpers.ts";

const PROTECTED = [
  "/api/me",
  "/api/workspace/modules",
  "/api/workspace/dashboard",
  "/api/chat/messages",
  "/api/drive/files",
  "/api/task/tasks",
];

test("AUTH-01 one sign-in opens every module and returns to the requested page", async ({
  page,
}) => {
  await signIn(page, "alice", "/drive");
  await expect(page).toHaveURL("/drive");
  await expect(title(page, "雲端硬碟")).toBeVisible();
  const leftWorkspace: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(AUTH)) leftWorkspace.push(request.url());
  });
  for (const module of ["聊天", "任務"]) {
    await nav(page, module).click();
    await expect(title(page, module)).toBeVisible();
  }
  await page.reload();
  await expect(title(page, "任務")).toBeVisible();
  expect(leftWorkspace).toEqual([]);
});

test("AUTH-02 Bob has no Drive in the menu, the page or the API", async ({ page }) => {
  await signIn(page, "bob");
  await expect(nav(page, "聊天")).toBeVisible();
  await expect(nav(page, "雲端硬碟")).toBeHidden();
  await page.goto("/drive");
  await expect(page.getByRole("alert")).toContainText("沒有權限");
  const direct = await page.request.get("/api/drive/files");
  expect(direct.status()).toBe(403);
  expect(await direct.text()).toContain("FORBIDDEN");
  const modules = await page.request.get("/api/workspace/modules");
  expect(await modules.text()).not.toContain("drive");
});

test("AUTH-03 anonymous API calls get 401 JSON, never a redirect", async ({ request }) => {
  for (const path of PROTECTED) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(401);
    expect(response.headers()["content-type"]).toContain("application/json");
    expect(await response.text()).toContain("AUTH_REQUIRED");
  }
});

test("AUTH-04 a used callback cannot sign in again", async ({ page, browser }) => {
  let callback = "";
  page.on("request", (request) => {
    if (request.url().includes("/auth/callback?")) callback = request.url();
  });
  await signIn(page, "alice");
  expect(callback).toContain("code=");
  // Another browser with the stolen address, and the same browser a second time.
  const other = await browser.newContext({ baseURL: ORIGIN });
  for (const request of [other.request, page.request]) {
    const replay = await request.get(callback, { maxRedirects: 0 });
    expect(replay.status()).toBe(302);
    expect(replay.headers().location).toBe("/?signin=failed");
    expect(replay.headers()["set-cookie"] ?? "").not.toContain(SESSION);
  }
  expect((await other.request.get("/api/me")).status()).toBe(401);
  const otherPage = await other.newPage();
  await otherPage.goto("/?signin=failed");
  await expect(otherPage.getByRole("alert")).toContainText("登入沒有完成");
  await other.close();
});

test("AUTH-05 tokens stay on the server", async ({ page, context }) => {
  const bodies: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(ORIGIN) && response.status() < 300) {
      bodies.push(response.text().catch(() => ""));
    }
  });
  await signIn(page, "alice");
  await nav(page, "聊天").click();
  await expect(title(page, "聊天")).toBeVisible();

  const cookies = (await context.cookies(ORIGIN)).filter(({ name }) => name.startsWith("__Host"));
  expect(cookies).toHaveLength(1);
  const session = cookies[0]!;
  expect(session).toMatchObject({
    name: SESSION,
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
  });
  const visible = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href]),
  );
  const { AccessToken, RefreshToken } = storedSession(session.value)!;
  const secrets = [AccessToken!, RefreshToken!];
  expect(secrets.every((secret) => secret.length > 100)).toBe(true);
  const logs = ["workspace-bff", "edge", "chat-api", "drive-api", "task-api", "redis", "keycloak"]
    .map((service) => {
      const { stdout, stderr } = spawnSync("docker", ["logs", container(service)], {
        encoding: "utf8",
      });
      return stdout + stderr;
    })
    .join("\n");
  const places = { visible, responses: (await Promise.all(bodies)).join("\n"), logs };
  for (const [place, text] of Object.entries(places)) {
    expect(text.length, place).toBeGreaterThan(0);
    // Booleans, so that a failure does not print a secret.
    expect(
      [...secrets, session.value].some((secret) => text.includes(secret)),
      place,
    ).toBe(false);
    expect(/eyJ[\w-]{20,}\.eyJ/.test(text), `${place} has a JWT`).toBe(false);
    expect(/[?&]code=/.test(text), `${place} has a code`).toBe(false);
  }
});

test.describe("with short access tokens", () => {
  test.beforeAll(() => void keycloak("update realms/workspace -s accessTokenLifespan=8"));
  test.afterAll(() => void keycloak("update realms/workspace -s accessTokenLifespan=300"));

  test("AUTH-06 parallel requests with an expired token all succeed", async ({ page, context }) => {
    await signIn(page, "carol");
    const { value } = await sessionCookie(context);
    const before = storedSession(value)!;
    for (let round = 0; round < 2; round += 1) {
      await page.waitForTimeout(8_500);
      const answers = await Promise.all(
        Array.from({ length: 12 }, () => page.request.get("/api/task/tasks")),
      );
      // Keycloak ends the session when a refresh token is used twice, so round two would fail.
      expect(answers.map((answer) => answer.status())).toEqual(Array(12).fill(200));
    }
    const after = storedSession(value)!;
    expect(after.AccessToken === before.AccessToken).toBe(false);
    expect(after.RefreshToken === before.RefreshToken).toBe(false);
    expect(after.Deadline).toBe(before.Deadline);
  });

  test("AUTH-07 a session that Keycloak ended stops working after token expiry", async ({
    page,
    context,
  }) => {
    await signIn(page, "bob", "/task");
    const { value } = await sessionCookie(context);
    await expect(title(page, "任務")).toBeVisible();
    keycloak("create users/b0b00000-0000-4000-8000-000000000002/logout -r workspace");
    await page.waitForTimeout(8_500);
    const response = await page.request.get("/api/me");
    expect(response.status()).toBe(401);
    expect(response.headers()["set-cookie"]).toMatch(new RegExp(`${SESSION}=;.*Max-Age=0`));
    expect(storedSession(value)).toBeNull();
    await page.reload();
    await expect(page.getByRole("button", { name: "登入" })).toBeVisible();
  });
});

test("AUTH-08 sign-out ends both sessions", async ({ page, context, playwright }) => {
  await signIn(page, "alice");
  const old = await sessionCookie(context);
  await page.getByRole("button", { name: "登出" }).click();
  // Keycloak may ask to confirm, because no ID token is put in the address.
  const confirm = page.locator("#kc-logout");
  await expect(confirm.or(page.getByRole("button", { name: "登入" }))).toBeVisible();
  const replay = await playwright.request.newContext({
    baseURL: ORIGIN,
    extraHTTPHeaders: { Cookie: `${SESSION}=${old.value}` },
  });
  expect((await replay.get("/api/me")).status()).toBe(401);
  await replay.dispose();
  if (await confirm.isVisible()) await confirm.click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  await page.getByRole("button", { name: "登入" }).click();
  await expect(page.locator("#password")).toBeVisible();
});

test("AUTH-09 a mutation needs the CSRF token and the right origin", async ({ page }) => {
  await signIn(page, "alice");
  const good = await mutation(page.request);
  const list = async () => (await page.request.get("/api/task/tasks")).text();
  const before = await list();
  for (const headers of [
    { Origin: ORIGIN },
    { ...good, "X-CSRF-Token": "wrong" },
    { ...good, Origin: "https://evil.example" },
    { "X-CSRF-Token": good["X-CSRF-Token"] },
  ]) {
    const response = await page.request.post("/api/task/tasks", { headers, data: { title: "x" } });
    expect(response.status()).toBe(403);
    expect(await response.text()).toContain("CSRF_FAILED");
    expect((await page.request.post("/auth/logout", { headers })).status()).toBe(403);
  }
  expect(await list()).toBe(before);
});

test("AUTH-10 API-04 each API checks real Keycloak tokens itself", async ({ page, context }) => {
  await signIn(page, "bob");
  const token = storedSession((await sessionCookie(context)).value)!.AccessToken!;
  const claims = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString()) as {
    aud: string[];
    typ: string;
  };
  expect([...claims.aud].sort()).toEqual(["chat-api", "drive-api", "task-api"]);
  expect(claims.typ).toBe("Bearer");
  // A container on the private network calls the API without the BFF.
  const call = (url: string, authorization: string) => {
    const { stderr } = spawnSync(
      "docker",
      [
        ...["run", "--rm", "--network", `${project}_services`, "nginx:1.30.9-alpine"],
        ...["wget", "-S", "-q", "-O", "/dev/null", "--header", `Authorization: ${authorization}`],
        ...["--header", "X-User-Id: alice", `http://${url}`],
      ],
      { encoding: "utf8" },
    );
    return Number(/HTTP\/1\.1 (\d{3})/.exec(stderr)?.[1]);
  };
  const [head, body, signature] = token.split(".") as [string, string, string];
  const swapped = signature[5] === "A" ? "B" : "A";
  const broken = `${head}.${body}.${signature.slice(0, 5)}${swapped}${signature.slice(6)}`;
  expect(call("task-api:8080/api/task/tasks", `Bearer ${token}`)).toBe(200);
  expect(call("drive-api:8080/api/drive/files", `Bearer ${token}`)).toBe(403);
  expect(call("task-api:8080/api/task/tasks", `Bearer ${broken}`)).toBe(401);
  expect(call("task-api:8080/api/task/tasks", "Bearer mock.alice")).toBe(401);
  expect(call("task-api:8080/api/task/tasks", "")).toBe(401);
});

test("AUTH-11 a user cannot see or change another user's items", async ({ page }) => {
  await signIn(page, "carol");
  const headers = await mutation(page.request);
  expect(await (await page.request.get("/api/drive/files")).text()).not.toContain('"f1"');
  const remove = await page.request.delete("/api/drive/files/f1", { headers });
  const change = await page.request.patch("/api/task/tasks/t1", {
    headers,
    data: { status: "done" },
  });
  expect([remove.status(), change.status()]).toEqual([404, 404]);
  expect(await remove.text()).toContain("NOT_FOUND");
});

test("AUTH-12 sign-in refuses other return addresses", async ({ request }) => {
  for (const target of ["https://evil.example", "//evil.example", "/api/me", "/%2f%2fevil"]) {
    const response = await request.get(`/auth/login?returnTo=${encodeURIComponent(target)}`, {
      maxRedirects: 0,
    });
    expect(response.status(), target).toBe(400);
  }
  const good = await request.get("/auth/login?returnTo=/drive", { maxRedirects: 0 });
  expect(good.headers().location).toMatch(new RegExp(`^${AUTH}/realms/workspace/`));
});

test("sign-in is rate limited", async ({ request }) => {
  const answers = await Promise.all(
    Array.from({ length: 60 }, () => request.get("/auth/login", { maxRedirects: 0 })),
  );
  const limited = answers.filter((answer) => answer.status() === 429);
  expect(limited.length).toBeGreaterThan(0);
  expect(await limited[0]!.text()).toContain("RATE_LIMITED");
  expect(docker("inspect", "-f", "{{.State.Status}}", container("redis"))).toBe("running");
});
