import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseRegistry } from "./registry.ts";

const dir = new URL("../fixtures/registry/", import.meta.url);
const load = (path: string): { modules: Record<string, unknown>[] } =>
  JSON.parse(readFileSync(new URL(path, dir), "utf8"));
const drive = () => load("valid/single.json").modules[0]!;

describe("parseRegistry", () => {
  it.each(readdirSync(new URL("valid/", dir)))("accepts valid/%s", (file) => {
    expect(parseRegistry(load(`valid/${file}`)).rejected).toEqual([]);
  });

  it.each(readdirSync(new URL("invalid/", dir)))("rejects invalid/%s", (file) => {
    const result = parseRegistry(load(`invalid/${file}`));
    expect(result.modules).toEqual([]);
    expect(result.incompatible).toEqual([]);
    expect(result.rejected).toHaveLength(1);
  });

  it("omits disabled modules", () => {
    expect(parseRegistry(load("valid/disabled.json")).modules).toEqual([]);
  });

  it("separates unsupported contract versions so they are never loaded", () => {
    const result = parseRegistry({ modules: [{ ...drive(), contractVersion: 2 }] });
    expect(result.modules).toEqual([]);
    expect(result.incompatible.map((m) => m.id)).toEqual(["drive"]);
  });

  it("keeps good modules when another entry is bad or duplicated", () => {
    const result = parseRegistry({ modules: [drive(), null, drive()] });
    expect(result.modules).toHaveLength(1);
    expect(result.rejected).toHaveLength(2);
  });

  it("throws on a malformed response", () => {
    expect(() => parseRegistry([])).toThrow();
  });
});
