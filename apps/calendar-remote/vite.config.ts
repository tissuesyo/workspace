import { remoteConfig } from "@workspace/config/vite";
import pkg from "./package.json" with { type: "json" };

export default remoteConfig({ id: "calendar", version: pkg.version });
