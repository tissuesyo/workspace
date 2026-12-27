// Checks every Go module, builds the local mock binaries, and proves that a normal build has no
// mock authentication in it.
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const MODULES = ["platform", "chat-api", "drive-api", "task-api", "workspace-bff"];
const SERVICES = MODULES.slice(1);
const exe = process.platform === "win32" ? ".exe" : "";
export const binDir = join(root, ".artifacts", "bin");
const releaseDir = join(root, ".artifacts", "bin-release");

const run = (command, args, module) =>
  new Promise((done) => {
    const options = {
      cwd: join(root, "services", module),
      env: { ...process.env, CGO_ENABLED: "0" },
      maxBuffer: 64 << 20,
    };
    execFile(command, args, options, (error, stdout, stderr) =>
      done({ code: error ? (error.code ?? 1) : 0, stdout, stderr }),
    );
  });

async function build(dir, tags) {
  mkdirSync(dir, { recursive: true });
  const results = await Promise.all(
    SERVICES.map((service) =>
      run("go", ["build", ...tags, "-o", join(dir, service + exe), "./cmd/server"], service),
    ),
  );
  const failed = results.filter((result) => result.code !== 0);
  if (failed.length) throw new Error(failed.map((result) => result.stderr).join("\n"));
}
export const buildMock = () => build(binDir, ["-tags", "mockauth"]);

async function main() {
  const problems = [];
  const tests = [];
  await Promise.all(
    MODULES.map(async (module) => {
      const unformatted = (await run("gofmt", ["-l", "."], module)).stdout.trim();
      if (unformatted) problems.push(`${module}: run gofmt -w on ${unformatted}`);
      for (const tags of [[], ["-tags", "mockauth"]]) {
        const vet = await run("go", ["vet", ...tags, "./..."], module);
        if (vet.code !== 0) problems.push(`${module}: go vet ${tags.join(" ")}\n${vet.stderr}`);
        const result = await run("go", ["test", ...tags, "-count=1", "-json", "./..."], module);
        const events = result.stdout
          .split("\n")
          .filter((line) => line.startsWith("{"))
          .map((line) => JSON.parse(line));
        for (const event of events) {
          if (!event.Test || !["pass", "fail", "skip"].includes(event.Action)) continue;
          tests.push({ title: `${module} ${event.Test}`, passed: event.Action === "pass" });
        }
        if (result.code !== 0) {
          const output = events.map((event) => event.Output ?? "").join("");
          problems.push(`${module}: go test ${tags.join(" ")}\n${output}${result.stderr}`);
        }
      }
    }),
  );
  try {
    await Promise.all([buildMock(), build(releaseDir, ["-trimpath"])]);
    for (const service of SERVICES) {
      const file = join(releaseDir, service + exe);
      if (readFileSync(file).includes("MOCK ")) {
        problems.push(`${service}: the normal build contains mock authentication`);
      }
      const start = await run(file, [], service);
      if (start.code !== 1 || !start.stdout.includes("authentication is not configured")) {
        problems.push(`${service}: the normal build must refuse to start without authentication`);
      }
    }
  } catch (error) {
    problems.push(String(error));
  }
  const report = process.env.GO_REPORT;
  if (report) writeFileSync(report, JSON.stringify(tests));
  for (const problem of problems) console.error(`- ${problem}`);
  console.log(`Go: ${tests.length} test results, ${problems.length} problems`);
  process.exit(problems.length || !tests.length ? 1 : 0);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
