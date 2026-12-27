import type { APIRequestContext, BrowserContext } from "@playwright/test";
import { expect, heading, nav, test } from "./workspace.ts";

// The mock persona cookie exists only in binaries built with the "mockauth" tag.
const actAs = (context: BrowserContext, url: string, user: string) =>
  context.addCookies([{ name: "workspace_mock_user", value: user, url }]);
const csrf = async (request: APIRequestContext) =>
  ((await (await request.get("/api/me")).json()) as { csrfToken: string }).csrfToken;

test("API-01 follows the contract through the edge and the BFF", async ({ page, stack }) => {
  const api = page.request;
  const headers = { "X-CSRF-Token": await csrf(api), Origin: stack.url };
  const created = await api.post("/api/task/tasks", { headers, data: { title: "契約測試" } });
  expect(created.status()).toBe(201);
  const task = (await created.json()) as { id: string; status: string };
  expect(task.status).toBe("todo");
  const changed = await api.patch(`/api/task/tasks/${task.id}`, {
    headers,
    data: { status: "done" },
  });
  expect(await changed.json()).toMatchObject({ id: task.id, status: "done" });

  const invalid = await api.post("/api/task/tasks", { headers, data: { title: "" } });
  expect(invalid.status()).toBe(400);
  const { error } = (await invalid.json()) as { error: { code: string; requestId: string } };
  expect(error.code).toBe("INVALID_REQUEST");
  expect(invalid.headers()["x-request-id"]).toBe(error.requestId);
  const missing = await api.delete("/api/drive/files/none", { headers });
  expect(missing.status()).toBe(404);
});

test("API-02 returns a bounded error with a request ID when a service stops", async ({
  page,
  stack,
}) => {
  await stack.stopApi("task");
  const response = await page.request.get("/api/task/tasks", { timeout: 5_000 });
  expect(response.status()).toBe(502);
  const text = await response.text();
  expect(text).toContain(response.headers()["x-request-id"]);
  expect(text).not.toMatch(/127\.0\.0\.1|refused|dial/);
});

test("API-04 ignores forged identity and refuses other targets", async ({ page, stack }) => {
  await actAs(page.context(), stack.url, "bob");
  const forged = { Authorization: "Bearer mock.alice", "X-User-Id": "alice", "X-Roles": "drive" };
  expect((await page.request.get("/api/drive/files", { headers: forged })).status()).toBe(403);
  const me = await page.request.get("/api/me", { headers: forged });
  expect(await me.json()).toMatchObject({ displayName: "Bob" });
  for (const path of ["/api/proxy?url=http://evil.example", "/api/drive", "/healthz", "/readyz"]) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
  const headers = { "X-CSRF-Token": await csrf(page.request), Origin: "https://evil.example" };
  const crossSite = await page.request.post("/api/chat/messages", { headers, data: { text: "x" } });
  expect(crossSite.status()).toBe(403);
});

test("mock personas see only their modules, and anonymous callers get 401", async ({
  page,
  stack,
  problems,
}) => {
  await actAs(page.context(), stack.url, "bob");
  await page.goto("/");
  await expect(heading(page, "你好，Bob")).toBeVisible();
  await expect(nav(page, "聊天")).toBeVisible();
  await expect(nav(page, "雲端硬碟")).toBeHidden();
  await page.goto("/drive");
  await expect(page.getByRole("alert")).toContainText("沒有權限");
  expect(problems).toEqual([]);

  await actAs(page.context(), stack.url, "nobody");
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("重新登入");
  problems.length = 0;
});
