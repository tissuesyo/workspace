import { federation } from "@module-federation/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Only packages that need one runtime identity across bundles belong here (MODULE_CONTRACT.md).
const singleton = (requiredVersion) => ({ singleton: true, requiredVersion });
const shared = {
  react: singleton("^19.3.0"),
  "react/": singleton("^19.3.0"),
  "react-dom": singleton("^19.3.0"),
  "react-dom/": singleton("^19.3.0"),
  "react-router": singleton("^8.5.0"),
};

/**
 * The federation plugin lists shared packages in the order in which it finished them, so the
 * same source could give a different manifest. A published version must not change (publish.sh).
 */
export function stableManifest(source) {
  const manifest = JSON.parse(source);
  const key = ({ name }) => `${name.includes("/") ? 1 : 0}${name}`;
  manifest.shared.sort((a, b) => (key(a) < key(b) ? -1 : 1));
  return JSON.stringify(manifest, null, /^\{\r?\n( +)/.exec(source)?.[1]);
}
const reproducible = {
  name: "workspace:stable-manifest",
  enforce: "post",
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      for (const name of ["mf-manifest.json", "mf-stats.json"]) {
        const file = bundle[name];
        if (!file) this.error(`${name} is missing, so its order cannot be fixed`);
        file.source = stableManifest(String(file.source));
      }
    },
  },
};

const build = { target: "es2023", sourcemap: false, modulePreload: false };

export const hostConfig = () =>
  defineConfig({
    plugins: [
      react(),
      tailwindcss(),
      federation({
        name: "workspace_shell",
        remotes: {},
        shared,
        dts: false,
        runtimePlugins: ["./src/features/federation/strict-manifest.ts"],
      }),
    ],
    build,
  });

/** Each version is built for its own directory, so releases never overwrite each other. */
export const remoteConfig = ({ id, version }) => {
  const release = process.env.MODULE_VERSION ?? version;
  return defineConfig({
    base: `/modules/${id}/${release}/`,
    server: { proxy: { "/api": "http://127.0.0.1:8088" } },
    define: { __MODULE_VERSION__: JSON.stringify(release) },
    plugins: [
      react(),
      tailwindcss(),
      federation({
        name: id,
        filename: "remoteEntry.js",
        manifest: true,
        exposes: { "./App": "./src/app/App.tsx" },
        shared,
        dts: false,
      }),
      reproducible,
    ],
    build,
  });
};
