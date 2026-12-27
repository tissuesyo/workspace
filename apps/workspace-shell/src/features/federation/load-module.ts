import { loadRemote, registerRemotes } from "@module-federation/runtime";
import type { ModuleEntry, RemoteAppProps } from "@workspace/contracts";
import type { ComponentType } from "react";

const TIMEOUT_MS = 10_000;

export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Module load timed out")), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** `entry` has already passed parseRegistry, so only approved same-origin paths reach this point. */
export async function loadModule(entry: ModuleEntry) {
  registerRemotes([{ name: entry.remoteName, entry: new URL(entry.entry, location.origin).href }], {
    force: true,
  });
  const loaded = await withTimeout(
    loadRemote<{ default?: ComponentType<RemoteAppProps> }>(
      `${entry.remoteName}/${entry.exposedModule.slice(2)}`,
    ),
    TIMEOUT_MS,
  );
  if (typeof loaded?.default !== "function") throw new Error("Module has no default component");
  return { default: loaded.default };
}
