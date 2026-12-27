# Module contract v1
## Registry
GET /api/workspace/modules（登入後）回應：
```json
{
  "modules": [
    {
      "id": "drive",
      "nameKey": "workspace.drive",
      "route": "/drive",
      "entry": "/modules/drive/mf-manifest.json",
      "remoteName": "drive",
      "exposedModule": "./App",
      "contractVersion": 1,
      "enabled": true,
      "version": "1.0.0"
    }
  ]
}
```
固定可信 server config（初期 JSON file）；只回傳啟用且 user 有權使用的 modules。驗證 module ID、unique route/name、entry 精確 allowlist、version、route prefix。拒絕外站、URL userinfo、路徑 traversal、redirect 和不符合已知資產來源的 manifest/chunks。新 remote 可透過更新 allowlist/registry + edge route 增加，不重新 build Host；Phase 4 需證明。前端也做 defense-in-depth；不能把「同源」當作允許任意路徑的理由。

## Remote API surface
每個 remote 預設暴露 ./App；輸出 default React component：
```ts
export interface WorkspaceContext {
  api: {
    get<T>(path: string, signal?: AbortSignal): Promise<T>;
    post<T>(path: string, body: unknown): Promise<T>;
    patch<T>(path: string, body: unknown): Promise<T>;
    delete(path: string): Promise<void>;
  };
  user: { id: string; displayName: string; roles: readonly string[] };
  locale: "zh-TW" | "en";
  theme: "light" | "dark";
  navigate: (path: string) => void;
}
export interface RemoteAppProps {
  workspace: WorkspaceContext;
  basePath: string;
}
```
SDK API path 限定 /api/ 已知前綴，同源 credentials，自動附 CSRF header（mutation），不接受 arbitrary absolute URL，不提供 access token getter。導航使用合法相對 app path。Host 採傳入 interface（避免跨 bundle Context/Store identity 失配）；共享 SDK 為 compile-time contracts + pure helpers。

Host router 擁有 BrowserRouter；remote 使用 parent router 相對路徑，驗證 React Router package/runtime context sharing；standalone 開發 adapter 可有自己的 router，但不能在 federated expose 入口重建 global router。QueryClient scope per module；cache key 帶 domain，logout 清除 cache。若共用 provider，必須驗證 runtime 同一 instance。

Shared singleton 僅有需要跨 runtime identity 的套件（react, react-dom, JSX subpaths、必要 router contexts）；版本相容規則以 spike 驗證，不盲目 share everything。UI package source 由每個 build 使用；styles 採共用 tokens/命名、避免 remote 全域 reset、驗證 Tailwind source/classes、portal、remote CSS load order、暗色及 theme。

## Lifecycle
loading → ready / unavailable / incompatible；lazy load + ErrorBoundary + timeout wrapper，retry 不無限，navigation 可恢復。不能宣稱 remote 隔離了 JS 權限或所有 crash；同一頁的惡意程式及全域 side effect 不受 ErrorBoundary 完整防護。不要由 remote 初始化全域登入或全域 theme。Version mismatch 顯示 incompatible 並記錄 request/module version，拒絕不支援的 contract。
