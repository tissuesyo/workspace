import { expect, it } from "vitest";
import { stableManifest } from "../packages/config/vite.js";

const manifest = (...names: string[]) =>
  JSON.stringify({ id: "task", shared: names.map((name) => ({ name })) });

it("gives one manifest for one source, whatever order the plugin used", () => {
  const expected = manifest("react", "react-dom", "react-dom/client", "react/jsx-runtime");
  expect(
    stableManifest(manifest("react/jsx-runtime", "react-dom", "react-dom/client", "react")),
  ).toBe(expected);
  expect(stableManifest(expected)).toBe(expected);
});
