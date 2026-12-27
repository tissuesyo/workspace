import type { WorkspaceApi } from "@workspace/contracts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;

  constructor(status: number, code: string, message: string, requestId: string | null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

/** Works across bundles, where `instanceof ApiError` would compare different classes. */
export const isApiError = (e: unknown): e is ApiError =>
  e instanceof Error && e.name === "ApiError" && "status" in e;

const ALLOWED_PATH = /^\/api\/(me|workspace|chat|drive|task)(\/[A-Za-z0-9_-]+)*$/;

export interface ApiClientOptions {
  /** Read at call time. The token stays in memory only. */
  getCsrfToken: () => string | null;
  fetch?: typeof fetch;
}

export function createApiClient({ getCsrfToken, fetch: doFetch }: ApiClientOptions): WorkspaceApi {
  const send = async (method: string, path: string, body?: unknown, signal?: AbortSignal) => {
    if (!ALLOWED_PATH.test(path)) throw new Error("API path is not allowed");
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (method !== "GET") {
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
    }
    const response = await (doFetch ?? fetch)(path, {
      method,
      headers,
      credentials: "same-origin",
      redirect: "error",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        error?: { code?: string; message?: string; requestId?: string };
      } | null;
      throw new ApiError(
        response.status,
        payload?.error?.code ?? "UNKNOWN",
        payload?.error?.message ?? "Request failed",
        payload?.error?.requestId ?? response.headers.get("X-Request-ID"),
      );
    }
    return response;
  };
  const json = async <T>(response: Promise<Response>) => (await (await response).json()) as T;

  return {
    get: (path, signal) => json(send("GET", path, undefined, signal)),
    post: (path, body, signal) => json(send("POST", path, body, signal)),
    patch: (path, body, signal) => json(send("PATCH", path, body, signal)),
    delete: async (path, signal) => {
      await send("DELETE", path, undefined, signal);
    },
  };
}
