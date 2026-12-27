import { remoteConfig } from "@workspace/config/vite";
import pkg from "./package.json" with { type: "json" };

export default remoteConfig({ id: "drive", version: pkg.version });
