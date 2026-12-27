import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./plan.mjs";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const eslint = new ESLint();
const REMOTE = "apps/drive-remote/src/features/Example.tsx";
const lint = async (code: string, filePath = REMOTE) => {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages
    .filter((m) => m.ruleId === "no-restricted-syntax" || m.ruleId === "no-restricted-imports")
    .map((m) => m.message);
};

// The first run loads ESLint and TypeScript, which is slow while the gate builds in parallel.
beforeAll(async () => void (await lint("export {};")), 90_000);

describe("architecture rules reject", () => {
  it.each([
    [
      "a second root router",
      `import { BrowserRouter } from "react-router"; export { BrowserRouter };`,
      "root router",
    ],
    ["localStorage", `localStorage.setItem("a", "b");`, "Browser storage"],
    ["window.sessionStorage", `window.sessionStorage.clear();`, "Browser storage"],
    ["document.cookie", `export const c = document.cookie;`, "Browser storage"],
    ["direct fetch", `void fetch("/api/me");`, "workspace.api"],
    ["eval", `eval("1");`, "script-src"],
    ["new Function", `new Function("return 1");`, "script-src"],
    ["raw HTML", `export const x = <p dangerouslySetInnerHTML={{ __html: "" }} />;`, "script-src"],
    [
      "another app by path",
      `import "../../../chat-remote/src/app/App.tsx";`,
      "must not import each other",
    ],
    ["another app by package", `import "@workspace/chat-remote";`, "must not import each other"],
    ["the Shell", `import "@workspace/shell";`, "must not import each other"],
    ["the standalone entry", `import "../standalone.tsx";`, "development entry"],
    ["the federation runtime", `import "@module-federation/runtime";`, "federation folder"],
  ])("%s", async (_name, code, message) => {
    expect((await lint(code)).join("\n")).toContain(message);
  });

  it("app imports from shared packages", async () => {
    const found = await lint(
      `import "../../../apps/drive-remote/src/x.ts";`,
      "packages/ui/src/x.ts",
    );
    expect(found.join("\n")).toContain("must not import each other");
  });
});

it("never enables mock authentication in a container", () => {
  const files = globSync(["infra/**/*", "**/Dockerfile"], {
    cwd: root,
    exclude: (path) => String(path).includes("node_modules"),
    withFileTypes: true,
  }).filter((entry) => entry.isFile());
  const mock = files
    .filter((entry) =>
      readFileSync(join(entry.parentPath, entry.name), "utf8").includes("mockauth"),
    )
    .map((entry) => entry.name);
  expect(files.length).toBeGreaterThan(9);
  expect(mock).toEqual([]);
});

it("allows normal remote code", async () => {
  const code = `import { Link } from "react-router"; export const x = <Link to="/drive" />;`;
  expect(await lint(code)).toEqual([]);
});
