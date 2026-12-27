// MOCK ONLY. In-memory answers shaped like API_CONTRACT.md until the Go services exist (Phase 2).
import { randomUUID } from "node:crypto";

const MAX_BODY = 32 * 1024;
const CSRF = randomUUID();
const isText = (value, max) =>
  typeof value === "string" && value.length >= 1 && value.length <= max;
const onlyKeys = (body, keys) => Object.keys(body).every((key) => keys.includes(key));

const at = (day, hour) => `2026-12-${day}T0${hour}:00:00Z`;
const seed = () => ({
  chat: [
    {
      id: "m1",
      text: "早安！今天下午三點對一下示範流程。",
      authorDisplayName: "Bob",
      createdAt: at(26, 1),
    },
    {
      id: "m2",
      text: "收到，我會先準備好檔案。",
      authorDisplayName: "Alice",
      createdAt: at(26, 2),
    },
  ],
  drive: [
    { id: "f1", name: "示範流程.pdf", sizeBytes: 248_320, createdAt: at(25, 3) },
    { id: "f2", name: "架構草圖.png", sizeBytes: 1_153_434, createdAt: at(25, 4) },
    { id: "f3", name: "會議紀錄.md", sizeBytes: 6_144, createdAt: at(26, 5) },
  ],
  task: [
    { id: "t1", title: "確認模組載入流程", status: "doing", createdAt: at(24, 1) },
    { id: "t2", title: "整理示範腳本", status: "todo", createdAt: at(25, 1) },
    { id: "t3", title: "建立設計代幣", status: "done", createdAt: at(23, 1) },
  ],
});

const CREATE = {
  "/api/chat/messages": (body) =>
    onlyKeys(body, ["text"]) &&
    isText(body.text, 1000) && { text: body.text, authorDisplayName: "Alice" },
  "/api/drive/files": (body) =>
    onlyKeys(body, ["name", "sizeBytes"]) &&
    isText(body.name, 128) &&
    Number.isInteger(body.sizeBytes) &&
    body.sizeBytes >= 0 &&
    body.sizeBytes <= 10_485_760 && { name: body.name, sizeBytes: body.sizeBytes },
  "/api/task/tasks": (body) =>
    onlyKeys(body, ["title"]) && isText(body.title, 200) && { title: body.title, status: "todo" },
};

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return { status: 413 };
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof body === "object" && body !== null && !Array.isArray(body)) return { body };
  } catch {
    // Reported as 400 below.
  }
  return { status: 400 };
}

export function createFixtureApi(initialRegistry) {
  let registry = initialRegistry;
  const data = seed();
  const down = new Set();

  async function handle(req, res, requestId) {
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Workspace-Mock": "phase-1",
      });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const fail = (status, code, message) => send(status, { error: { code, message, requestId } });
    const path = req.url.split("?")[0];
    const { method } = req;

    if (method === "GET" && path === "/api/me") {
      const roles = ["chat", "drive", "task"];
      return send(200, { id: "mock-alice", displayName: "Alice", roles, csrfToken: CSRF });
    }
    if (method === "GET" && path === "/api/workspace/modules") return send(200, registry);
    if (method === "GET" && path === "/api/workspace/dashboard") {
      const section = (id) =>
        down.has(id) ? { status: "unavailable" } : { status: "ok", count: data[id].length };
      return send(200, {
        sections: Object.fromEntries(Object.keys(data).map((id) => [id, section(id)])),
      });
    }

    const [, , domain, collection, id, ...rest] = path.split("/");
    const collectionPath = `/api/${domain}/${collection}`;
    if (!Object.hasOwn(CREATE, collectionPath) || rest.length > 0) {
      return fail(404, "NOT_FOUND", "Not found");
    }
    if (down.has(domain)) return fail(502, "UPSTREAM_ERROR", "Service unavailable");
    if (method !== "GET" && req.headers["x-csrf-token"] !== CSRF) {
      return fail(403, "CSRF_FAILED", "Request was not accepted");
    }
    const items = data[domain];
    if (method === "GET" && !id) return send(200, { items });
    if (method === "DELETE" && domain === "drive" && id) {
      const index = items.findIndex((item) => item.id === id);
      if (index < 0) return fail(404, "NOT_FOUND", "Not found");
      items.splice(index, 1);
      return send(204);
    }
    const creating = method === "POST" && !id;
    const patching = method === "PATCH" && domain === "task" && id;
    if (!creating && !patching) return fail(404, "NOT_FOUND", "Not found");

    const { body, status } = await readJson(req);
    if (status === 413) return fail(413, "PAYLOAD_TOO_LARGE", "Request is too large");
    if (status) return fail(400, "INVALID_REQUEST", "Invalid JSON");
    if (creating) {
      const fields = CREATE[collectionPath](body);
      if (!fields) return fail(400, "INVALID_REQUEST", "Invalid fields");
      if (items.length >= 100) return fail(409, "CONFLICT", "Demo limit reached");
      const item = { id: randomUUID(), ...fields, createdAt: new Date().toISOString() };
      items.push(item);
      return send(201, item);
    }
    if (!onlyKeys(body, ["status"]) || !["todo", "doing", "done"].includes(body.status)) {
      return fail(400, "INVALID_REQUEST", "Invalid fields");
    }
    const task = items.find((item) => item.id === id);
    if (!task) return fail(404, "NOT_FOUND", "Not found");
    task.status = body.status;
    return send(200, task);
  }

  return {
    handle,
    setRegistry: (next) => void (registry = next),
    setDown: (domain, isDown) => void (isDown ? down.add(domain) : down.delete(domain)),
  };
}
