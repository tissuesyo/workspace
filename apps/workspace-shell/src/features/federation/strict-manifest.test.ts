import { describe, expect, it, vi } from "vitest";
import { fetchManifest } from "./strict-manifest.ts";

const ORIGIN = "https://workspace.test";
const URL_OK = `${ORIGIN}/modules/drive/1.0.0/mf-manifest.json`;
const reply = (metaData: unknown) => vi.fn<typeof fetch>(async () => Response.json({ metaData }));
const good = { publicPath: "/modules/drive/1.0.0/", remoteEntry: { path: "" } };

describe("fetchManifest", () => {
  it("fetches an approved manifest and refuses redirects", async () => {
    const doFetch = reply(good);
    await expect(fetchManifest(URL_OK, ORIGIN, doFetch)).resolves.toBeInstanceOf(Response);
    expect(doFetch.mock.calls[0]?.[1]).toMatchObject({ redirect: "error" });
  });

  it.each([
    "https://evil.example/modules/drive/1.0.0/mf-manifest.json",
    `${ORIGIN}/api/me`,
    `${ORIGIN}/modules/drive/1.0.0/../../../api/me`,
    `${URL_OK}?x=1`,
  ])("MF-06 refuses %s before any request", async (url) => {
    const doFetch = reply(good);
    await expect(fetchManifest(url, ORIGIN, doFetch)).rejects.toThrow("not approved");
    expect(doFetch).not.toHaveBeenCalled();
  });

  it.each([
    { ...good, publicPath: "https://evil.example/" },
    { ...good, publicPath: "/modules/drive/2.0.0/" },
    { ...good, publicPath: "auto" },
    { ...good, getPublicPath: "return 'x'" },
    { ...good, remoteEntry: { path: "../../chat" } },
    undefined,
  ])("MF-06 refuses a manifest with assets elsewhere: %j", async (metaData) => {
    await expect(fetchManifest(URL_OK, ORIGIN, reply(metaData))).rejects.toThrow("outside");
  });
});
