import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { hashDir, releaseModule } from "../../tools/local-edge/release.mjs";
import { expect, heading, nav, readRegistry, root, shellDist, test } from "./workspace.ts";

test("MF-01 switches modules without a document reload and loads them over HTTP", async ({
  page,
}) => {
  const requests: string[] = [];
  let documents = 0;
  page.on("request", (request) => {
    requests.push(new URL(request.url()).pathname);
    if (request.resourceType() === "document") documents += 1;
  });
  await page.goto("/");
  await expect(heading(page, "你好，Alice")).toBeVisible();
  expect(requests.filter((path) => path.startsWith("/modules/"))).toEqual([]);

  for (const [id, name] of [
    ["chat", "聊天"],
    ["drive", "雲端硬碟"],
    ["task", "任務"],
  ] as const) {
    await nav(page, name).click();
    await expect(heading(page, name)).toBeVisible();
    expect(requests).toContain(`/modules/${id}/1.0.0/mf-manifest.json`);
    expect(requests).toContain(`/modules/${id}/1.0.0/remoteEntry.js`);
  }
  expect(documents).toBe(1);
});

test("MF-02 MF-08 deploys a new Drive and rolls back without rebuilding the Shell", async ({
  page,
  stack,
  releases,
}, info) => {
  const before = hashDir(shellDist);
  const outDir = join(root, ".artifacts", `drive-next-${info.workerIndex}`);
  const build = spawnSync(`corepack pnpm exec vite build --outDir "${outDir}" --emptyOutDir`, {
    cwd: join(root, "apps/drive-remote"),
    shell: true,
    env: { ...process.env, MODULE_VERSION: "1.0.1" },
  });
  expect(build.status, String(build.stderr)).toBe(0);
  expect(releaseModule("drive", releases, outDir)).toMatchObject({ version: "1.0.1" });
  rmSync(outDir, { recursive: true, force: true });

  const drive = page.locator('main [data-module="drive"]');
  const use = (version: string) => {
    const registry = readRegistry();
    const entry = registry.modules.find((module) => module.id === "drive")!;
    entry.version = version;
    entry.entry = `/modules/drive/${version}/mf-manifest.json`;
    stack.setRegistry(registry);
  };
  await page.goto("/drive");
  await expect(drive).toHaveAttribute("data-version", "1.0.0");
  use("1.0.1");
  await page.reload();
  await expect(drive).toHaveAttribute("data-version", "1.0.1");
  await expect(heading(page, "雲端硬碟")).toBeVisible();
  use("1.0.0");
  await page.reload();
  await expect(drive).toHaveAttribute("data-version", "1.0.0");
  expect(hashDir(shellDist)).toBe(before);
});

test("MF-03 keeps the Shell and other modules working when Drive is down", async ({
  page,
  stack,
  problems,
}) => {
  await stack.stopModule("drive");
  await page.goto("/drive");
  await expect(page.getByRole("alert")).toContainText("雲端硬碟目前無法使用");
  await nav(page, "聊天").click();
  await expect(heading(page, "聊天")).toBeVisible();
  await nav(page, "任務").click();
  await expect(heading(page, "任務")).toBeVisible();

  await nav(page, "雲端硬碟").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await stack.startModule("drive");
  await page.getByRole("button", { name: "重試" }).click();
  await expect(heading(page, "雲端硬碟")).toBeVisible();
  expect(problems.length).toBeGreaterThan(0);
  problems.length = 0;
});

test("MF-03 contains a release whose chunks are missing", async ({ page, releases, problems }) => {
  rmSync(join(releases, "drive/1.0.0/assets"), { recursive: true });
  await page.goto("/drive");
  await expect(page.getByRole("alert")).toContainText("雲端硬碟目前無法使用");
  await nav(page, "聊天").click();
  await expect(heading(page, "聊天")).toBeVisible();
  problems.length = 0;
});

test("MF-04 restores deep links, reload and history", async ({ page }) => {
  await page.goto("/drive");
  await expect(heading(page, "雲端硬碟")).toBeVisible();
  await page.goto("/task/done");
  await expect(page.getByText("建立設計代幣")).toBeVisible();
  await expect(page.getByText("整理示範腳本")).toBeHidden();
  await page.reload();
  await expect(page.getByText("建立設計代幣")).toBeVisible();
  await page.getByRole("link", { name: "待辦" }).click();
  await expect(page).toHaveURL(/\/task\/todo$/);
  await expect(page.getByText("整理示範腳本")).toBeVisible();
  await nav(page, "聊天").click();
  await expect(heading(page, "聊天")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/task\/todo$/);
  await expect(page.getByText("整理示範腳本")).toBeVisible();
  await page.goForward();
  await expect(heading(page, "聊天")).toBeVisible();
});

test("MF-05 shares theme, locale and one React runtime with every module", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (request) => scripts.push(request.url()));
  await page.goto("/");
  await page.getByRole("button", { name: "切換為深色模式" }).click();
  await page.getByLabel("語言").selectOption("en");

  const color = (selector: string, property: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);
  const pageBackground = await color("body", "background-color");
  for (const [id, name] of [
    ["chat", "Chat"],
    ["drive", "Drive"],
    ["task", "Tasks"],
  ] as const) {
    await nav(page, name).click();
    await expect(heading(page, name)).toBeVisible();
    expect(await color(`[data-module="${id}"] h1`, "color")).toBe(await color("body", "color"));
    // A remote's utilities must not override the Shell's responsive rules.
    await expect(page.getByRole("button", { name: "Open menu" })).toBeHidden();
    await expect(nav(page, "Home")).toBeVisible();
  }

  await nav(page, "Drive").click();
  await page.getByRole("button", { name: "Add file" }).click();
  const dialog = page.getByRole("dialog", { name: "Add file" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((node) => getComputedStyle(node).position)).toBe("fixed");
  expect(await dialog.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(
    pageBackground,
  );
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(heading(page, "Drive")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);

  // Remote builds contain fallback copies of React. Loading one would mean two runtimes.
  const copies = scripts.filter((url) =>
    /\/modules\/.*(prebuild__|react\.production|react-dom)/.test(url),
  );
  expect(copies).toEqual([]);
});

test("MF-06 shows an incompatible contract without fetching the module", async ({
  page,
  stack,
}) => {
  const registry = readRegistry();
  registry.modules.find((module) => module.id === "drive")!.contractVersion = 2;
  stack.setRegistry(registry);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/");
  await nav(page, "雲端硬碟").click();
  await expect(page.getByRole("alert")).toContainText("不相容");
  expect(requests.filter((url) => url.includes("/modules/"))).toEqual([]);
});

test("MF-06 the Shell refuses an unsafe entry even if the BFF sends one", async ({ page }) => {
  const registry = readRegistry();
  registry.modules.find((module) => module.id === "chat")!.entry =
    "https://evil.example/mf-manifest.json";
  await page.route("**/api/workspace/modules", (route) => route.fulfill({ json: registry }));
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/");
  await expect(nav(page, "任務")).toBeVisible();
  await expect(nav(page, "聊天")).toBeHidden();
  await page.goto("/chat");
  await expect(page.getByRole("alert")).toContainText("沒有權限");
  expect(
    requests.filter((url) => /evil|\/modules\/(?!$)/.test(url) && !url.includes("/api/")),
  ).toEqual([]);
});

test("MF-06 a bad registry update keeps the last good list", async ({ page, stack }) => {
  await page.goto("/");
  await expect(nav(page, "聊天")).toBeVisible();
  const registry = readRegistry();
  registry.modules[0]!.entry = "//evil.example/mf-manifest.json";
  stack.setRegistry(registry);
  await page.reload();
  await nav(page, "聊天").click();
  await expect(heading(page, "聊天")).toBeVisible();
});
