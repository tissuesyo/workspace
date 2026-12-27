import { test as base, expect, type Page } from "@playwright/test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { binDir } from "../../harness/go.mjs";
import { releaseModule } from "../../tools/local-edge/release.mjs";
import { createStack } from "../../tools/local-edge/stack.mjs";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const shellDist = join(root, "apps/workspace-shell/dist");
export const readRegistry = () =>
  JSON.parse(readFileSync(join(root, "infra/registry/registry.json"), "utf8")) as {
    modules: Record<string, unknown>[];
  };

type Stack = Awaited<ReturnType<typeof createStack>>;
interface Fixtures {
  releases: string;
  stack: Stack;
  /** Console errors and page errors. The test fails if any remain unexpected at the end. */
  problems: string[];
}

/** Every test gets its own servers, data and release directory. */
export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  releases: async ({}, provide) => {
    const dir = mkdtempSync(join(tmpdir(), "workspace-e2e-"));
    for (const id of ["chat", "drive", "task"]) releaseModule(id, dir);
    await provide(dir);
    rmSync(dir, { recursive: true, force: true });
  },
  stack: async ({ releases }, provide) => {
    const registry = readRegistry();
    const stack = await createStack({
      shellDir: shellDist,
      releasesDir: releases,
      registry,
      binDir,
    });
    await provide(stack);
    await stack.close();
  },
  baseURL: async ({ stack }, provide) => provide(stack.url),
  problems: [
    async ({ page }, provide) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text());
      });
      await provide(problems);
      expect(problems, "unexpected browser errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export const nav = (page: Page, name: string) =>
  page.getByRole("navigation", { name: /模組導覽|Modules/ }).getByRole("link", { name });
export const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });
