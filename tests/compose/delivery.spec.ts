import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  container,
  docker,
  keycloak,
  nav,
  project,
  root,
  SESSION,
  signIn,
  start,
  stop,
  title,
} from "./helpers.ts";

const run = (command: string, args: string[], env = {}) => {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")}\n${result.stderr}`);
  return result.stdout;
};
const compose = (files: string[], args: string[], env = {}) =>
  run("docker", ["compose", ...files.flatMap((f) => ["-f", `infra/${f}`]), ...args], env);
const module = (...args: string[]) => run(process.execPath, ["tools/module.mjs", ...args]);

/** Changes when the Shell is rebuilt, replaced, restarted or edited. */
const shellState = () =>
  docker("inspect", "-f", "{{.Id}} {{.Image}} {{.State.StartedAt}}", container("shell-static")) +
  docker(
    "exec",
    container("shell-static"),
    "sh",
    "-c",
    "find /srv -type f | sort | xargs sha256sum | sha256sum",
  );

test("OPS-01 a clean start is healthy, and no secret is in Git or in an image", async ({
  page,
}) => {
  const list = docker(
    "ps",
    "-a",
    "--filter",
    `label=com.docker.compose.project=${project}`,
    "--format",
    "{{.Image}} {{.Status}}",
  ).split("\n");
  expect(list.filter((line) => !line.includes("(healthy)"))).toEqual([]);
  await signIn(page, "alice");

  const secrets = [
    ...readFileSync(join(root, "infra/.env"), "utf8").matchAll(
      /^[A-Z_]+(?:SECRET|PASSWORD)=(.+)$/gm,
    ),
  ].map(([, value]) => value!);
  expect(secrets).toHaveLength(6);
  const images = [...new Set(list.map((line) => line.split(" ")[0]!))];
  const places = {
    images: docker("image", "inspect", ...images),
    history: images.map((image) => docker("history", "--no-trunc", image)).join("\n"),
    realm: readFileSync(join(root, "infra/keycloak/realm.json"), "utf8"),
  };
  for (const [place, text] of Object.entries(places)) {
    expect(
      secrets.some((secret) => text.includes(secret)),
      place,
    ).toBe(false);
  }
  for (const secret of secrets) {
    // Reads the pattern from standard input. Exit code 1 means no tracked file has it.
    const grep = spawnSync("git", ["grep", "-qF", "-f", "-"], { cwd: root, input: secret });
    expect(grep.status).toBe(1);
  }
  expect(run("git", ["ls-files", "infra/.env", "infra/certs"]).trim()).toBe("");
});

test("MF-02 MF-08 releases a new Drive and rolls back while the Shell keeps running", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const shell = shellState();
  const drive = page.locator('main [data-module="drive"]');
  await signIn(page, "alice", "/drive");
  await expect(drive).toHaveAttribute("data-version", "1.0.0");
  expect(() => module("use", "drive", "1.0.1")).toThrow(/Start that version first/);

  const next = { DRIVE_VERSION: "1.0.1" };
  compose(["docker-compose.yml"], ["build", "--quiet", "drive-static"], next);
  compose(["docker-compose.yml"], ["up", "-d", "--no-deps", "--wait", "drive-static"], next);
  // The new version is available, but the registry still decides what users get.
  await page.reload();
  await expect(drive).toHaveAttribute("data-version", "1.0.0");
  module("use", "drive", "1.0.1");
  await page.reload();
  await expect(drive).toHaveAttribute("data-version", "1.0.1");
  await expect(title(page, "雲端硬碟")).toBeVisible();
  expect((await page.request.get("/modules/drive/1.0.0/mf-manifest.json")).status()).toBe(200);

  module("use", "drive", "1.0.0");
  await page.reload();
  await expect(drive).toHaveAttribute("data-version", "1.0.0");
  expect(shellState()).toBe(shell);
});

test("MF-08 a published version cannot be replaced by other content", () => {
  const target = "/srv/modules/drive/1.0.0";
  const result = spawnSync(
    "docker",
    [
      ...["run", "--rm", "workspace/drive-remote:1.0.0", "sh", "-c"],
      `mkdir -p ${target} && echo other > ${target}/remoteEntry.js && sh /publish.sh`,
    ],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("already published with different content");
});

test("MF-07 adds the Calendar module without building or restarting the Shell or the BFF", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const bff = () =>
    docker("inspect", "-f", "{{.Id}} {{.State.StartedAt}}", container("workspace-bff"));
  const before = [shellState(), bff()];
  const files = ["docker-compose.yml", "docker-compose.calendar.yml"];
  compose(files, ["build", "--quiet", "calendar-static"]);
  compose(files, ["up", "-d", "--no-deps", "--wait", "calendar-static"]);
  expect(() => module("add", "apps/calendar-remote/module.json")).toThrow(/answered 404/);

  appendFileSync(
    join(process.env.ROUTES_DIR!, "modules.map"),
    "~^/modules/calendar/ calendar-static:8080;\n",
  );
  docker("exec", container("edge"), "nginx", "-s", "reload");
  await expect
    .poll(async () => (await page.request.get("/modules/calendar/1.0.0/mf-manifest.json")).status())
    .toBe(200);
  module("add", "apps/calendar-remote/module.json");
  keycloak("create roles -r workspace -s name=calendar");
  keycloak("add-roles -r workspace --uusername alice --rolename calendar");

  await signIn(page, "alice");
  await nav(page, "行事曆").click();
  await expect(title(page, "行事曆")).toBeVisible();
  await expect(page.locator('[aria-current="date"]')).toBeVisible();
  await page.getByRole("combobox", { name: "語言" }).selectOption("en");
  await expect(nav(page, "Calendar")).toBeVisible();
  await expect(title(page, "Calendar")).toBeVisible();
  expect([shellState(), bff()]).toEqual(before);

  const other = await (await browser.newContext()).newPage();
  await signIn(other, "bob");
  await expect(nav(other, "任務")).toBeVisible();
  await expect(nav(other, "行事曆")).toBeHidden();
  await other.context().close();
});

test("OPS-02 no request passes while Redis is down", async ({ page, context }) => {
  await signIn(page, "alice");
  stop("redis");
  try {
    for (const path of ["/api/me", "/api/drive/files", "/auth/login"]) {
      const started = Date.now();
      const response = await page.request.get(path, { maxRedirects: 0, timeout: 10_000 });
      expect(response.status(), path).toBe(503);
      expect(await response.text()).toContain("UNAVAILABLE");
      expect(Date.now() - started).toBeLessThan(8_000);
    }
    const cookies = await context.cookies();
    expect(cookies.some(({ name }) => name === SESSION)).toBe(true);
    await page.reload();
    await expect(page.getByRole("alert")).toContainText("Workspace 無法載入");
  } finally {
    await start("redis");
  }
  // Sessions are in memory only, so everyone signs in again.
  expect((await page.request.get("/api/me")).status()).toBe(401);
  await expect
    .poll(() => docker("inspect", "-f", "{{.State.Health.Status}}", container("workspace-bff")), {
      timeout: 40_000,
    })
    .toBe("healthy");
});

test("OPS-03 an expired token is not used while Keycloak does not answer", async ({ page }) => {
  test.setTimeout(120_000);
  keycloak("update realms/workspace -s accessTokenLifespan=20");
  await signIn(page, "alice");
  docker("pause", container("keycloak"));
  try {
    // The refresh fails after 5 seconds, but the token is still valid, so work goes on.
    expect((await page.request.get("/api/workspace/modules")).status()).toBe(200);
    await page.waitForTimeout(20_500);
    const started = Date.now();
    const response = await page.request.get("/api/drive/files", { timeout: 15_000 });
    expect(response.status()).toBe(503);
    expect(await response.text()).toContain("UNAVAILABLE");
    expect(Date.now() - started).toBeLessThan(12_000);
  } finally {
    docker("unpause", container("keycloak"));
  }
  await expect
    .poll(async () => (await page.request.get("/api/drive/files")).status(), { timeout: 20_000 })
    .toBe(200);
  keycloak("update realms/workspace -s accessTokenLifespan=300");
});
