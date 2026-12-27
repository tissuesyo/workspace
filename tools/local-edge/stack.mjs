// Local stand-in for Nginx, the module static servers and the BFF. MOCK ONLY: no authentication.
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { createFixtureApi } from "./fixture-api.mjs";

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

/** Each module gets its own server and port, so one can stop while the others keep running. */
export async function createStack({ shellDir, releasesDir, registry, port = 0 }) {
  const fixture = createFixtureApi(registry);
  const shell = staticServer(shellDir, { spa: true });
  const shellPort = await listen(shell);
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
  for (const { id } of registry.modules) await startModule(id);

  const edge = http.createServer((req, res) => {
    const requestId = randomUUID();
    res.setHeader("X-Request-ID", requestId);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const path = req.url.split("?")[0];
    if (path.startsWith("/api/")) return fixture.handle(req, res, requestId);
    if (/^\/(auth|healthz|readyz)(\/|$)/.test(path)) return res.writeHead(404).end();
    let target = shellPort;
    if (path.startsWith("/modules/")) {
      target = modules.get(path.split("/")[2])?.port;
      if (!target) return res.writeHead(502, { "Content-Type": "text/plain" }).end();
    }
    const upstream = http.request(
      { host: "127.0.0.1", port: target, path: req.url, method: req.method },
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
  const edgePort = await listen(edge, port);

  return {
    url: `http://127.0.0.1:${edgePort}`,
    fixture,
    startModule,
    stopModule,
    close: () => Promise.all([close(edge), close(shell), ...[...modules.keys()].map(stopModule)]),
  };
}
