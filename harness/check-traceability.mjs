import { readFileSync } from "node:fs";
import { findGaps, readScenarios, readTestedIds, readTestPlan } from "./plan.mjs";

const here = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const { phase } = here("./phase.json");
const scenarios = readScenarios();
const gaps = findGaps({
  plan: readTestPlan(),
  scenarios,
  trace: here("./traceability.json"),
  tested: readTestedIds(),
  phase,
});
for (const gap of gaps) console.error(`- ${gap}`);
console.log(`Traceability for phase ${phase}: ${scenarios.length} scenarios, ${gaps.length} gaps`);
process.exit(gaps.length ? 1 : 0);
