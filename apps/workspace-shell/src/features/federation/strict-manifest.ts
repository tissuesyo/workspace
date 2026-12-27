import type { ModuleFederationRuntimePlugin } from "@module-federation/runtime";

const MANIFEST = /^(\/modules\/[a-z][a-z0-9-]*\/\d+\.\d+\.\d+\/)mf-manifest\.json$/;

/**
 * Fetches a manifest only from its approved path. Redirects fail, and a manifest that points its
 * assets anywhere outside its own version directory is refused before any code loads.
 */
export async function fetchManifest(url: string, origin: string, doFetch = fetch) {
  const target = new URL(url, origin);
  const base = MANIFEST.exec(target.pathname)?.[1];
  if (target.origin !== origin || target.search !== "" || !base) {
    throw new Error("Manifest URL is not approved");
  }
  const response = await doFetch(target.href, { redirect: "error", cache: "no-cache" });
  if (!response.ok) throw new Error(`Manifest request failed with ${response.status}`);
  const manifest = (await response.clone().json()) as {
    metaData?: { publicPath?: unknown; getPublicPath?: unknown; remoteEntry?: { path?: unknown } };
  };
  const meta = manifest.metaData;
  if (meta?.publicPath !== base || meta.getPublicPath !== undefined || meta.remoteEntry?.path) {
    throw new Error("Manifest assets are outside the approved version directory");
  }
  return response;
}

const strictManifest = (): ModuleFederationRuntimePlugin => ({
  name: "strict-manifest",
  fetch: (url) => fetchManifest(url, location.origin),
});
export default strictManifest;
