import { describe, expect, it } from "vitest";
import { findGaps, readTestPlan } from "./plan.mjs";

const base = {
  plan: new Map([
    ["MF-01", 1],
    ["API-01", 2],
  ]),
  scenarios: ["shell: Switch"],
  trace: { "shell: Switch": ["MF-01"] },
  tested: new Set(["MF-01"]),
  phase: 1,
};

describe("findGaps", () => {
  it("accepts a complete plan and ignores later phases", () => {
    expect(findGaps(base)).toEqual([]);
  });
  it.each([
    ["an unmapped scenario", { trace: {} }, "has no test ID"],
    [
      "a removed scenario",
      { trace: { ...base.trace, "shell: Old": ["MF-01"] } },
      "not in any spec",
    ],
    ["an unknown ID in the map", { trace: { "shell: Switch": ["MF-99"] } }, "not in TEST_PLAN.md"],
    ["a required test that is missing", { tested: new Set<string>() }, "no test title"],
    ["a later phase that has no tests", { phase: 2 }, "API-01 is required"],
    ["a test ID that is not planned", { tested: new Set(["MF-01", "MF-99"]) }, "A test uses MF-99"],
  ])("reports %s", (_name, change, message) => {
    expect(findGaps({ ...base, ...change }).join("\n")).toContain(message);
  });
});

it("reads the first phase of each row", () => {
  expect([...readTestPlan("| MF-02 | 1/4 | a |\n| OPS-01 | 4 | b |")]).toEqual([
    ["MF-02", 1],
    ["OPS-01", 4],
  ]);
});
