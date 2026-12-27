import { describe, expect, it, vi } from "vitest";
import { createApiClient, isApiError, createSignOut } from "./index.ts";

const setup = (response: () => Response) => {
  const fetchMock = vi.fn<typeof fetch>(async () => response());
  return { fetchMock, api: createApiClient({ getCsrfToken: () => "csrf-1", fetch: fetchMock }) };
};

describe("createApiClient", () => {
  it.each([
    "https://evil.example/api/me",
    "//evil.example/api/me",
    "/auth/logout",
    "/api/../auth/login",
    "/api/drive/%2e%2e/me",
    "/api/unknown",
    "/api/drive/files?x=1",
  ])("refuses %s without sending a request", async (path) => {
    const { api, fetchMock } = setup(() => Response.json({}));
    await expect(api.get(path)).rejects.toThrow("not allowed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the CSRF token on mutations only", async () => {
    const { api, fetchMock } = setup(() => Response.json({}));
    await api.get("/api/me");
    await api.post("/api/task/tasks", { title: "a" });
    const headers = fetchMock.mock.calls.map(([, init]) => init?.headers);
    expect(headers[0]).not.toHaveProperty("X-CSRF-Token");
    expect(headers[1]).toHaveProperty("X-CSRF-Token", "csrf-1");
  });

  it("turns the error envelope into ApiError", async () => {
    const { api } = setup(() =>
      Response.json(
        { error: { code: "FORBIDDEN", message: "Access denied", requestId: "r1" } },
        { status: 403 },
      ),
    );
    const error = await api.get("/api/drive/files").catch((e: unknown) => e);
    expect(isApiError(error)).toBe(true);
    expect(error).toMatchObject({ status: 403, code: "FORBIDDEN", requestId: "r1" });
  });

  it("handles a non-JSON error and an empty 204", async () => {
    const bad = setup(() => new Response("<html>", { status: 502 }));
    await expect(bad.api.get("/api/me")).rejects.toMatchObject({ status: 502, code: "UNKNOWN" });
    const ok = setup(() => new Response(null, { status: 204 }));
    await expect(ok.api.delete("/api/drive/files/f1")).resolves.toBeUndefined();
  });
});

describe("sign-out", () => {
  const attempt = (logoutUrl: string | null) => {
    const doFetch = vi.fn<typeof fetch>(async () => Response.json({ logoutUrl }));
    return { doFetch, signOut: createSignOut({ getCsrfToken: () => "csrf", fetch: doFetch }) };
  };
  it("sends the CSRF token and returns the approved address", async () => {
    const url = "https://auth.test/realms/workspace/protocol/openid-connect/logout?client_id=x";
    const { doFetch, signOut } = attempt(url);
    await expect(signOut()).resolves.toBe(url);
    expect(doFetch.mock.calls[0]![0]).toBe("/auth/logout");
    expect(doFetch.mock.calls[0]![1]!.headers).toMatchObject({ "X-CSRF-Token": "csrf" });
    await expect(attempt(null).signOut()).resolves.toBeNull();
  });
  it.each([
    "http://auth.test/protocol/openid-connect/logout",
    "https://evil.example/",
    "javascript:0",
  ])("refuses %s", async (url) => {
    await expect(attempt(url).signOut()).rejects.toThrow();
  });
});
