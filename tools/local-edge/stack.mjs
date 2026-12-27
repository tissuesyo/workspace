// Local stand-in for Nginx and the static servers. The BFF and domain APIs are the real Go services,
// built with mock authentication. Compose uses the real Nginx instead of this file.
import { spawn } from "node:child_process";
import { createReadStream, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

export const SECURITY_HEADERS = {
  // Radix sets inline styles for dialogs, so style-src allows them. Scripts stay strict.
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};

const listen = (server, port = 0) =>
  new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(port, "127.0.0.1", () => ok(server.address().port));
  });
const close = (server) =>
  new Promise((ok) => {
    server.close(ok);
    server.closeAllConnections();
  });

function staticServer(root, { prefix = "/", spa = false } = {}) {
  const base = resolve(root);
  return http.createServer(async (req, res) => {
    const fail = (status) => res.writeHead(status, { "Content-Type": "text/plain" }).end();
    try {
      if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
      const path = decodeURIComponent(new URL(req.url, "http://local").pathname);
      if (!path.startsWith(prefix)) return fail(404);
      let file = resolve(join(base, path.slice(prefix.length)));
      if (file !== base && !file.startsWith(base + sep)) return fail(404);
      let info = await stat(file).catch(() => null);
      if (!info?.isFile()) {
        // Missing assets must be 404. Returning HTML for them would hide broken releases.
        if (!spa || extname(path)) return fail(404);
        file = join(base, "index.html");
        info = await stat(file);
      }
      const hashed = /-[\w-]{8,}\.(js|css)$/.test(file);
      res.writeHead(200, {
        "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
        "Content-Length": info.size,
        "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
      });
      if (req.method === "HEAD") return res.end();
      createReadStream(file).pipe(res);
    } catch {
      fail(400);
    }
  });
}

/** Starts one Go binary and waits until it logs the address it listens on. */
function startService(binDir, name, env, port = 0) {
  const file = join(binDir, process.platform === "win32" ? `${name}.exe` : name);
  const child = spawn(file, [], {
    env: { SystemRoot: process.env.SystemRoot, ...env, LISTEN_ADDR: `127.0.0.1:${port}` },
    stdio: ["ignore", "pipe", "inherit"],
  });
  return new Promise((ok, fail) => {
    child.once("error", fail);
    child.once("exit", (code) => fail(new Error(`${name} exited with ${code}`)));
    createInterface({ input: child.stdout }).on("line", (line) => {
      const entry = JSON.parse(line);
      if (entry.msg === "listening") {
        const stop = () =>
          new Promise((done) => {
            child.once("exit", done);
            child.kill();
          });
        ok({ port: Number(entry.addr.split(":").at(-1)), stop });
      }
    });
  });
}

/** Every module and API is a separate process or server, so one can stop while the others run. */
export async function createStack({ shellDir, releasesDir, registry, binDir, port = 0 }) {
  const state = mkdtempSync(join(tmpdir(), "workspace-stack-"));
  const registryFile = join(state, "registry.json");
  const setRegistry = (next) => writeFileSync(registryFile, JSON.stringify(next));
  setRegistry(registry);

  const shell = staticServer(shellDir, { spa: true });
  const modules = new Map();
  const startModule = async (id) => {
    if (modules.has(id)) return;
    const server = staticServer(join(releasesDir, id), { prefix: `/modules/${id}/` });
    modules.set(id, { server, port: await listen(server) });
  };
  const stopModule = async (id) => {
    const running = modules.get(id);
    modules.delete(id);
    if (running) await close(running.server);
  };

  const apis = new Map();
  const apiPorts = {};
  const startApi = async (domain) => {
    if (apis.has(domain)) return;
    const api = await startService(binDir, `${domain}-api`, {}, apiPorts[domain]);
    apiPorts[domain] = api.port;
    apis.set(domain, api);
  };
  const stopApi = async (domain) => {
    const api = apis.get(domain);
    apis.delete(domain);
    await api?.stop();
  };

  const [shellPort] = await Promise.all([
    listen(shell),
    ...registry.modules.map(({ id }) => startModule(id)),
    ...["chat", "drive", "task"].map(startApi),
  ]);

  let bffPort;
  const edge = http.createServer((req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const path = req.url.split("?")[0];
    if (/^\/(healthz|readyz)(\/|$)/.test(path)) return res.writeHead(404).end();
    let target = shellPort;
    if (/^\/(api|auth)\//.test(path)) target = bffPort;
    if (path.startsWith("/modules/")) {
      target = modules.get(path.split("/")[2])?.port;
      if (!target) return res.writeHead(502, { "Content-Type": "text/plain" }).end();
    }
    const upstream = http.request(
      { host: "127.0.0.1", port: target, path: req.url, method: req.method, headers: req.headers },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
      res.end();
    });
    req.pipe(upstream);
  });
  const url = `http://127.0.0.1:${await listen(edge, port)}`;
  const bff = await startService(binDir, "workspace-bff", {
    PUBLIC_ORIGIN: url,
    REGISTRY_FILE: registryFile,
    CHAT_API_URL: `http://127.0.0.1:${apiPorts.chat}`,
    DRIVE_API_URL: `http://127.0.0.1:${apiPorts.drive}`,
    TASK_API_URL: `http://127.0.0.1:${apiPorts.task}`,
  });
  bffPort = bff.port;

  return {
    url,
    setRegistry,
    startModule,
    stopModule,
    startApi,
    stopApi,
    close: async () => {
      await Promise.all([close(edge), close(shell), bff.stop()]);
      await Promise.all([...[...modules.keys()].map(stopModule), ...[...apis.keys()].map(stopApi)]);
      rmSync(state, { recursive: true, force: true });
    },
  };
}
