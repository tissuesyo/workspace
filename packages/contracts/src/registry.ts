import type { Locale } from "./workspace.ts";

export const CONTRACT_VERSION = 1;

export interface ModuleEntry {
  id: string;
  label: Record<Locale, string>;
  icon: string;
  route: string;
  entry: string;
  remoteName: string;
  exposedModule: string;
  contractVersion: number;
  enabled: boolean;
  version: string;
}

export interface RejectedModule {
  id: string;
  reason: string;
}

export interface RegistryResult {
  modules: ModuleEntry[];
  incompatible: ModuleEntry[];
  rejected: RejectedModule[];
}

const ID = /^[a-z][a-z0-9-]{0,31}$/;
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const REMOTE_NAME = /^[a-z][a-zA-Z0-9_]{0,31}$/;
const RESERVED = new Set(["auth", "api", "modules", "assets", "healthz", "readyz"]);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isLabel = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= 40;

/** The only entry path a module may use. Any other value is rejected, so no URL parsing is needed. */
export const entryPathFor = (id: string, version: string) =>
  `/modules/${id}/${version}/mf-manifest.json`;

function problemWith(m: Record<string, unknown>): string | null {
  const { id, version, label } = m;
  if (typeof id !== "string" || !ID.test(id) || RESERVED.has(id)) return "invalid id";
  if (typeof version !== "string" || !VERSION.test(version)) return "invalid version";
  if (m.entry !== entryPathFor(id, version)) return "entry is not the approved path";
  if (m.route !== `/${id}`) return "route must equal /{id}";
  if (typeof m.remoteName !== "string" || !REMOTE_NAME.test(m.remoteName))
    return "invalid remoteName";
  if (m.exposedModule !== "./App") return "invalid exposedModule";
  if (!isRecord(label) || !isLabel(label["zh-TW"]) || !isLabel(label.en)) return "invalid label";
  if (typeof m.icon !== "string") return "invalid icon";
  if (typeof m.enabled !== "boolean") return "invalid enabled";
  if (!Number.isInteger(m.contractVersion)) return "invalid contractVersion";
  return null;
}

/** Validates an untrusted registry response. One bad entry never hides the good ones. */
export function parseRegistry(input: unknown): RegistryResult {
  const result: RegistryResult = { modules: [], incompatible: [], rejected: [] };
  if (!isRecord(input) || !Array.isArray(input.modules)) {
    throw new Error("Registry response must be an object with a modules array");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const raw of input.modules as unknown[]) {
    if (!isRecord(raw)) {
      result.rejected.push({ id: "unknown", reason: "not an object" });
      continue;
    }
    const id = typeof raw.id === "string" ? raw.id.slice(0, 32) : "unknown";
    const problem = problemWith(raw);
    if (problem) {
      result.rejected.push({ id, reason: problem });
      continue;
    }
    const m = raw as unknown as ModuleEntry;
    if (ids.has(m.id) || names.has(m.remoteName)) {
      result.rejected.push({ id, reason: "duplicate id or remoteName" });
      continue;
    }
    ids.add(m.id);
    names.add(m.remoteName);
    if (!m.enabled) continue;
    if (m.contractVersion === CONTRACT_VERSION) result.modules.push(m);
    else result.incompatible.push(m);
  }
  return result;
}
