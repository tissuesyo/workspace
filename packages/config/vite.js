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
    ],
    build,
  });
};
