// Measures latency and Keycloak load on a running container stack (OPS-04).
// Usage: node harness/compose.mjs measure <label> [--quick]
// It writes docs/verification/evidence/performance-<label>.json, or .artifacts for --quick.
// The numbers describe one computer and one node of each service. They have no pass threshold.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import https from "node:https";
import { cpus, totalmem } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { summarize } from "./statistics.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const quick = process.argv.includes("--quick");
const label = process.argv.slice(2).find((arg) => /^[a-z0-9-]+$/.test(arg)) ?? "run";
const project = process.env.COMPOSE_PROJECT_NAME ?? "workspace";
const port = process.env.WORKSPACE_PORT ?? "443";
const suffix = port === "443" ? "" : `:${port}`;
const WORKSPACE = `https://workspace.test${suffix}`;
const plan = quick
  ? { requests: 200, warmup: 50, parallel: 4, signIns: 5 }
  : { requests: 4000, warmup: 500, parallel: 8, signIns: 30 };

const env = readFileSync(join(root, "infra", ".env"), "utf8");
const password = /^DEMO_PASSWORD=(.+)$/m.exec(env)[1];
const agent = new https.Agent({
  keepAlive: true,
  maxSockets: 32,
  ca: readFileSync(join(root, "infra", "certs", "ca", "ca.pem")),
  // Test names always mean this computer, also when the hosts file does not list them.
  lookup: (_name, options, done) =>
    options.all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4),
});

const docker = (...args) => {
  const result = spawnSync("docker", args, { encoding: "utf8", maxBuffer: 256 << 20 });
  if (result.status !== 0) throw new Error(result.stderr);
  return `${result.stdout}${result.stderr}`;
};
const container = (service) => `${project}-${service}-1`;

/** A browser without a screen: it keeps cookies per host and never follows redirects itself. */
class Client {
  jar = new Map();

  send(url, { method = "GET", form } = {}) {
    const { host } = new URL(url);
    const cookies = this.jar.get(host) ?? new Map();
    this.jar.set(host, cookies);
    const body = form && new URLSearchParams(form).toString();
    const headers = { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; ") };
    if (body) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      headers["Content-Length"] = Buffer.byteLength(body);
    }
    return new Promise((resolve, reject) => {
      const request = https.request(url, { method, headers, agent, timeout: 15_000 }, (answer) => {
        let text = "";
        answer.setEncoding("utf8");
        answer.on("data", (part) => (text += part));
        answer.on("error", reject);
        answer.on("end", () => {
          for (const line of answer.headers["set-cookie"] ?? []) {
            const [, name, value] = /^([^=]+)=([^;]*)/.exec(line);
            if (value) cookies.set(name, value);
            else cookies.delete(name);
          }
          resolve({ status: answer.statusCode, location: answer.headers.location, text });
        });
      });
      request.on("timeout", () => request.destroy(new Error("timeout")));
      request.on("error", reject);
      request.end(body);
    });
  }

  /** Signs in and returns the time spent. A client that Keycloak knows needs no password. */
  async signIn(origin) {
    const started = performance.now();
    let answer = await this.send(`${origin}/auth/login`);
    answer = await this.send(answer.location);
    const askedForPassword = answer.status === 200;
    if (askedForPassword) {
      const action = /id="kc-form-login"[^>]*action="([^"]+)"/.exec(answer.text)?.[1];
      if (!action) throw new Error("Keycloak did not show its sign-in form");
      const form = { username: "alice", password, credentialId: "" };
      answer = await this.send(action.replaceAll("&amp;", "&"), { method: "POST", form });
    }
    answer = await this.send(answer.location);
    if (answer.location !== "/") throw new Error("sign-in failed");
    return { ms: performance.now() - started, askedForPassword };
  }
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const keycloakCpu = () =>
  Number(
    /usage_usec (\d+)/.exec(
      docker("exec", container("keycloak"), "cat", "/sys/fs/cgroup/cpu.stat"),
    )[1],
  );

/** Runs one scenario and adds what Keycloak had to do for it. */
async function scenario(name, minimum, work) {
  const since = new Date().toISOString();
  const started = performance.now();
  const cpu = keycloakCpu();
  const { times, errors, ...extra } = await work();
  const cpuMs = Math.round((keycloakCpu() - cpu) / 1000);
  const seconds = Math.round((performance.now() - started) / 100) / 10;
  await pause(300);
  const edge = docker("logs", "--since", since, container("edge"));
  const tokenRequests = edge.match(/POST \/realms\/workspace\/protocol\/openid-connect\/token /g);
  const result = {
    ...summarize(times),
    errors,
    keycloakTokenRequests: tokenRequests?.length ?? 0,
    keycloakCpuMs: cpuMs,
    seconds,
    ...extra,
  };
  if (errors > 0 || times.length < minimum) {
    throw new Error(`${name} is not valid: ${times.length} samples, ${errors} errors`);
  }
  console.log(name, JSON.stringify(result));
  return result;
}

/** The time that a request spends in one service, by request ID. */
function serviceTimes(service, since, route) {
  const times = new Map();
  for (const line of docker("logs", "--since", since, container(service)).split("\n")) {
    if (!line.startsWith("{")) continue;
    const entry = JSON.parse(line);
    if (entry.msg === "request" && entry.route?.startsWith(route)) {
      times.set(entry.requestId, entry.ms);
    }
  }
  return times;
}

async function steady(client) {
  const url = `${WORKSPACE}/api/drive/files`;
  const run = async (count) => {
    const times = [];
    let left = count;
    let errors = 0;
    const worker = async () => {
      while (left-- > 0) {
        const started = performance.now();
        const { status } = await client.send(url).catch(() => ({ status: 0 }));
        if (status === 200) times.push(performance.now() - started);
        else errors++;
      }
    };
    await Promise.all(Array.from({ length: plan.parallel }, worker));
    return { times, errors };
  };
  await run(plan.warmup);
  const since = new Date().toISOString();
  const started = performance.now();
  const result = await run(plan.requests);
  const perSecond = Math.round(plan.requests / ((performance.now() - started) / 1000));
  await pause(300);
  const bff = serviceTimes("workspace-bff", since, "/api/drive");
  const api = serviceTimes("drive-api", since, "/api/drive");
  const added = [...bff].filter(([id]) => api.has(id)).map(([id, ms]) => ms - api.get(id));
  if (added.length < plan.requests * 0.95) throw new Error("the service logs are incomplete");
  return { ...result, perSecond, addedByBff: summarize(added) };
}

const clients = [];
const signIns = (sso) => async () => {
  const times = [];
  for (let i = 0; i < plan.signIns; i++) {
    const client = sso ? clients[i] : new Client();
    if (sso)
      client.jar.delete(new URL(WORKSPACE).host); // Only Keycloak still knows the user.
    else clients.push(client);
    const { ms, askedForPassword } = await client.signIn(WORKSPACE);
    if (askedForPassword === sso) throw new Error("sign-in took the wrong path");
    times.push(ms);
    await pause(420); // The edge allows five sign-in requests per second.
  }
  return { times, errors: 0 };
};

const scenarios = {};
await new Client().signIn(WORKSPACE); // Warm-up.
const idle = keycloakCpu();
await pause(quick ? 2000 : 8000);
// Keycloak also uses the processor when nobody signs in, most of all just after its start.
const keycloakIdleCpuMsPerSecond = Math.round((keycloakCpu() - idle) / (quick ? 2000 : 8000));
scenarios.signInWithPassword = await scenario(
  "sign-in with password",
  plan.signIns,
  signIns(false),
);
scenarios.signInWithSso = await scenario("sign-in with SSO", plan.signIns, signIns(true));
scenarios.firstRequest = await scenario("first request to an API", plan.signIns * 3, async () => {
  const times = [];
  let errors = 0;
  for (const client of clients) {
    for (const path of ["chat/messages", "drive/files", "task/tasks"]) {
      const started = performance.now();
      const { status } = await client.send(`${WORKSPACE}/api/${path}`);
      if (status === 200) times.push(performance.now() - started);
      else errors++;
    }
  }
  return { times, errors };
});
scenarios.steady = await scenario("steady requests", plan.requests, () => steady(clients[0]));
agent.destroy();

const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8" }).stdout.trim();
const report = {
  label,
  quick,
  measuredAt: new Date().toISOString(),
  commit: git("rev-parse", "--short", "HEAD"),
  uncommittedChanges: git("status", "--porcelain") !== "",
  environment: {
    cpu: cpus()[0].model.trim(),
    threads: cpus().length,
    memoryGiB: Math.round(totalmem() / 2 ** 30),
    docker: docker("version", "--format", "{{.Server.Version}}").trim(),
    note: "Client and all containers on one computer; one node of each service.",
  },
  plan,
  keycloakIdleCpuMsPerSecond,
  scenarios,
};
const folder = quick ? join(root, ".artifacts") : join(root, "docs", "verification", "evidence");
mkdirSync(folder, { recursive: true });
const file = join(folder, `performance-${label}.json`);
writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Wrote ${file}`);
