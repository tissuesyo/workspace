// Runs every check for the current phase and writes evidence. The evidence file is never edited by hand.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashDir } from "../tools/local-edge/release.mjs";
import { readTestPlan, root, TEST_ID } from "./plan.mjs";

const { phase } = JSON.parse(readFileSync(new URL("./phase.json", import.meta.url), "utf8"));
const work = join(root, ".artifacts", "gate");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const reports = {
  unit: join(work, "unit.json"),
  e2e: join(work, "e2e.json"),
  go: join(work, "go.json"),
  compose: join(work, "compose.json"),
};
const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8" }).stdout.trim();

function run(name, command, env = {}) {
  const start = Date.now();
  return new Promise((done) => {
    const child = spawn(command, { cwd: root, shell: true, env: { ...process.env, ...env } });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (exitCode) => {
      const seconds = Math.round((Date.now() - start) / 100) / 10;
      writeFileSync(join(work, `${name}.log`), output);
      console.log(`${exitCode === 0 ? "PASS" : "FAIL"}  ${name} (${seconds}s)`);
      if (exitCode !== 0) console.log(output.split("\n").slice(-60).join("\n"));
      done({ name, command, exitCode, seconds });
    });
  });
}

/** Map<test ID, "PASS" | "FAIL"> where one failed or skipped test fails the ID. */
function resultsById() {
  const results = new Map();
  const add = (title, passed) => {
    for (const id of title.match(TEST_ID) ?? []) {
      results.set(id, passed && results.get(id) !== "FAIL" ? "PASS" : "FAIL");
    }
  };
  const load = (file) => {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  };
  for (const file of load(reports.unit)?.testResults ?? []) {
    for (const test of file.assertionResults) add(test.fullName, test.status === "passed");
  }
  for (const { title, passed } of load(reports.go) ?? []) add(title, passed);
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      add(spec.title, spec.ok && spec.tests.every((test) => test.status === "expected"));
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const file of [reports.e2e, reports.compose]) {
    for (const suite of load(file)?.suites ?? []) walk(suite);
  }
  return results;
}

const commit = git("rev-parse", "HEAD");
const dirty = git("status", "--porcelain") !== "";
const steps = await Promise.all([
  run("lint", "corepack pnpm lint"),
  run("typecheck", "corepack pnpm typecheck"),
  run(
    "unit",
    `corepack pnpm test --reporter=default --reporter=json --outputFile.json="${reports.unit}"`,
  ),
  run("spec", "corepack pnpm spec:validate"),
  run("traceability", "corepack pnpm check:trace"),
  run("build", "corepack pnpm build"),
  run("go", "corepack pnpm test:go", { GO_REPORT: reports.go }),
]);
// The browser suites need the builds, and running them one after another keeps timing reliable.
for (const [name, command, env] of [
  [
    "e2e",
    "corepack pnpm test:e2e --reporter=list,json",
    { PLAYWRIGHT_JSON_OUTPUT_NAME: reports.e2e },
  ],
  ["compose", "corepack pnpm test:compose", { COMPOSE_REPORT: reports.compose }],
]) {
  if (steps.every((step) => step.exitCode === 0)) steps.push(await run(name, command, env));
  else {
    steps.push({ name, command, exitCode: null, seconds: 0 });
    console.log(`NOT RUN  ${name} (an earlier step failed)`);
  }
}

const results = resultsById();
const tests = Object.fromEntries(
  [...readTestPlan()]
    .filter(([, first]) => first <= phase)
    .map(([id]) => [id, results.get(id) ?? "NOT RUN"]),
);
const passed =
  steps.every((step) => step.exitCode === 0) &&
  Object.values(tests).every((result) => result === "PASS");
const evidence = {
  phase,
  result: passed ? "PASS" : "FAIL",
  commit,
  uncommittedChanges: dirty,
  finishedAt: new Date().toISOString(),
  environment: { platform: `${process.platform}-${process.arch}`, node: process.version },
  hostSha256:
    steps.find((step) => step.name === "build")?.exitCode === 0
      ? hashDir(join(root, "apps", "workspace-shell", "dist"))
      : null,
  steps,
  tests,
};
const out = join(root, "docs", "verification", "evidence", `phase-${phase}.json`);
mkdirSync(join(out, ".."), { recursive: true });
writeFileSync(out, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(`\nPhase ${phase} gate: ${evidence.result}${dirty ? " (uncommitted changes)" : ""}`);
console.table(tests);
process.exit(passed ? 0 : 1);
