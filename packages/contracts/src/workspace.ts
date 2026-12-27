export type Locale = "zh-TW" | "en";
export type Theme = "light" | "dark";

export interface WorkspaceApi {
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
  post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T>;
  patch<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T>;
  delete(path: string, signal?: AbortSignal): Promise<void>;
}

export interface WorkspaceContext {
  api: WorkspaceApi;
  user: { id: string; displayName: string; roles: readonly string[] };
  locale: Locale;
  theme: Theme;
  navigate: (path: string) => void;
}

export interface RemoteAppProps {
  workspace: WorkspaceContext;
  basePath: string;
}
