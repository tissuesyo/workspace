import { expect, test } from "@playwright/test";
import { SECURITY_HEADERS } from "../../tools/local-edge/stack.mjs";
import { AUTH, docker, mutation, nav, project, signIn, start, stop, title } from "./helpers.ts";

test("MF-01 API-01 runs every module through the real Nginx, BFF and APIs", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await signIn(page, "alice");
  // The first /api/me answers 401 before sign-in, and the browser logs it.
  problems.length = 0;
  for (const module of ["聊天", "雲端硬碟", "任務"]) {
    await nav(page, module).click();
    await expect(title(page, module)).toBeVisible();
  }
  const created = await page.request.post("/api/task/tasks", {
    headers: await mutation(page.request),
    data: { title: "容器測試" },
  });
  expect(created.status()).toBe(201);
  await page.goto("/task");
  await expect(page.getByText("容器測試")).toBeVisible();
  expect(problems).toEqual([]);
});

test("edge sends the security headers, correct caching and real 404s", async ({ request }) => {
  const manifest = await request.get("/modules/drive/1.0.0/mf-manifest.json");
  expect(manifest.headers()["cache-control"]).toBe("no-cache");
  const html = await request.get("/drive");
  expect(html.headers()["content-type"]).toContain("text/html");
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(await html.text())![1]!;
  const asset = await request.get(script);
  expect(asset.headers()["cache-control"]).toContain("immutable");
  expect(asset.headers()["content-type"]).toContain("javascript");
  for (const response of [manifest, html, asset, await request.get("/api/me")]) {
    for (const [header, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers()[header.toLowerCase()], header).toBe(value);
    }
  }
  for (const path of [
    "/healthz",
    "/readyz",
    "/missing.js",
    "/modules/drive/1.0.0/missing.js",
    "/modules/drive/9.9.9/mf-manifest.json",
    "/modules/unknown/1.0.0/mf-manifest.json",
    "/modules/drive/%2e%2e/%2e%2e/index.html",
  ]) {
    const response = await request.get(path);
    // The traversal path normalizes to /index.html, which is the public Shell page.
    if (path.includes("%2e")) expect(await response.text()).not.toMatch(/root:|server \{/);
    else expect(response.status(), path).toBe(404);
  }
});

test("MF-03 a stopped module server leaves the other modules working", async ({ page }) => {
  await signIn(page, "alice");
  stop("drive-static");
  try {
    await page.goto("/drive");
    await expect(page.getByRole("alert")).toBeVisible();
    await nav(page, "聊天").click();
    await expect(title(page, "聊天")).toBeVisible();
  } finally {
    await start("drive-static");
  }
});

test("API-02 API-03 a stopped API gives a bounded error and a partial dashboard", async ({
  page,
}) => {
  await signIn(page, "alice");
  const { request } = page;
  stop("task-api");
  try {
    const response = await request.get("/api/task/tasks", { timeout: 6_000 });
    expect([502, 504]).toContain(response.status());
    expect(await response.text()).toContain(response.headers()["x-request-id"]);
    const dashboard = await request.get("/api/workspace/dashboard", { timeout: 6_000 });
    expect(dashboard.status()).toBe(200);
    const { sections } = (await dashboard.json()) as {
      sections: Record<string, { status: string }>;
    };
    expect(sections.task).toEqual({ status: "unavailable" });
    expect(sections.chat!.status).toBe("ok");
  } finally {
    await start("task-api");
  }
});

test("API-02 the edge answers with the error envelope when the BFF is down", async ({
  request,
}) => {
  stop("workspace-bff");
  try {
    const response = await request.get("/api/me", { timeout: 10_000 });
    expect(response.status()).toBe(502);
    const { error } = (await response.json()) as { error: { code: string; requestId: string } };
    expect(error.code).toBe("UPSTREAM_ERROR");
    expect(response.headers()["x-request-id"]).toBe(error.requestId);
  } finally {
    await start("workspace-bff");
  }
});

test("containers are locked down, and only the edge is published on this computer", () => {
  const ids = docker("ps", "-q", "--filter", `label=com.docker.compose.project=${project}`);
  const containers = JSON.parse(docker("inspect", ...ids.split(/\s+/))) as {
    Name: string;
    Config: { User: string };
    HostConfig: {
      ReadonlyRootfs: boolean;
      CapDrop: string[];
      PortBindings: Record<string, { HostIp: string }[]>;
    };
  }[];
  expect(containers).toHaveLength(13);
  for (const { Name, Config, HostConfig } of containers) {
    expect(Config.User, Name).not.toMatch(/^(|0|root)(:|$)/);
    expect(HostConfig.ReadonlyRootfs, Name).toBe(true);
    expect(HostConfig.CapDrop, Name).toContain("ALL");
    const bindings = Object.values(HostConfig.PortBindings).flat();
    if (Name.includes("edge")) expect(bindings.map((b) => b.HostIp)).toEqual(["127.0.0.1"]);
    else expect(bindings, Name).toEqual([]);
  }
});

test("only the sign-in pages of Keycloak are public", async ({ request }) => {
  const metadata = await request.get(`${AUTH}/realms/workspace/.well-known/openid-configuration`);
  expect(((await metadata.json()) as { issuer: string }).issuer).toBe(`${AUTH}/realms/workspace`);
  for (const path of [
    "/",
    "/admin/",
    "/admin/master/console/",
    "/realms/master",
    "/health",
    "/metrics",
  ]) {
    expect((await request.get(AUTH + path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
});
