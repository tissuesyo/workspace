// Reads test IDs, spec scenarios and test titles from the repository.
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const TEST_ID = /\b(?:MF|UX|API|AUTH|OPS)-\d{2}\b/g;
const read = (path) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");

/** TEST_PLAN.md rows as Map<id, first phase>. "1/4" means the test is required from phase 1. */
export function readTestPlan(text = read("TEST_PLAN.md")) {
  const plan = new Map();
  for (const [, id, phase] of text.matchAll(/^\| ([A-Z]+-\d{2}) \| (\d)(?:\/\d)* \|/gm)) {
    plan.set(id, Number(phase));
  }
  return plan;
}

/** Current specs and open changes. Archived changes are one level deeper, so they do not match. */
export function readScenarios() {
  const files = globSync("openspec/{specs,changes/*/specs}/*/spec.md", { cwd: root });
  return files.flatMap((file) => {
    const capability = file.replaceAll("\\", "/").split("/").at(-2);
    return [...read(file).matchAll(/^#### Scenario: (.+)$/gm)].map(
      ([, name]) => `${capability}: ${name.trim()}`,
    );
  });
}

export function readTestedIds() {
  const files = globSync(
    ["tests/**/*.spec.ts", "{apps,packages}/*/src/**/*.test.{ts,tsx}", "services/**/*_test.go"],
    { cwd: root, exclude: (path) => String(path).includes("node_modules") },
  );
  return new Set(files.flatMap((file) => read(file).match(TEST_ID) ?? []));
}

/** Returns one readable problem per gap. An empty list means the plan, specs and tests agree. */
export function findGaps({ plan, scenarios, trace, tested, phase }) {
  const gaps = [];
  for (const scenario of scenarios) {
    if (!trace[scenario]?.length) {
      gaps.push(`Scenario "${scenario}" has no test ID. Add it to harness/traceability.json.`);
    }
  }
  for (const [scenario, ids] of Object.entries(trace)) {
    if (!scenarios.includes(scenario)) {
      gaps.push(`harness/traceability.json lists "${scenario}", which is not in any spec.`);
    }
    for (const id of ids) {
      if (!plan.has(id)) gaps.push(`"${scenario}" uses ${id}, which is not in TEST_PLAN.md.`);
    }
  }
  for (const [id, first] of plan) {
    if (first <= phase && !tested.has(id)) {
      gaps.push(`${id} is required in phase ${first}, but no test title contains it.`);
    }
  }
  for (const id of tested) {
    if (!plan.has(id)) gaps.push(`A test uses ${id}, which is not in TEST_PLAN.md.`);
  }
  return gaps;
}
