import type { UserConfig } from "vite";
export function hostConfig(): UserConfig;
export function remoteConfig(options: { id: string; version: string }): UserConfig;
export const stableManifest: (source: string) => string;
