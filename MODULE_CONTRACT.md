# Module contract v1
## Registry
GET /api/workspace/modules（登入後）回應：
```json
{
  "modules": [
    {
      "id": "drive",
      "label": { "zh-TW": "雲端硬碟", "en": "Drive" },
      "icon": "folder",
      "route": "/drive",
      "entry": "/modules/drive/1.0.0/mf-manifest.json",
      "remoteName": "drive",
      "exposedModule": "./App",
      "contractVersion": 1,
      "enabled": true,
      "version": "1.0.0"
    }
  ]
}
```
`label` 由 registry 直接提供兩種語言，Host 不內建模組名稱，新增 module 才不需重新 build Host。`icon` 只能是 Host 已知名稱，未知值顯示預設圖示。

`entry` 必須等於 `/modules/{id}/{version}/mf-manifest.json`。registry 是唯一的版本切換點：發布新版本是新增版本目錄後更新 registry，rollback 是把 registry 指回舊版本；已發布的版本目錄不可覆寫。單一來源為 `packages/contracts`，合法與非法範例在 `packages/contracts/fixtures/registry/`，前端與 Phase 2 的 Go BFF 必須共用同一組範例測試。

固定可信 server config（初期 JSON file）；只回傳啟用且 user 有權使用的 modules。驗證 module ID、unique route/name、entry 精確 allowlist、version、route prefix。拒絕外站、URL userinfo、路徑 traversal、redirect 和不符合已知資產來源的 manifest/chunks。新 remote 可透過更新 allowlist/registry + edge route 增加，不重新 build Host；Phase 4 以不需要新 API 的純前端 module 證明；帶新 API 的 module 仍需更新 SDK 前綴與 BFF 路由。前端也做 defense-in-depth；不能把「同源」當作允許任意路徑的理由。

## Remote API surface
每個 remote 預設暴露 ./App；輸出 default React component：
```ts
export interface WorkspaceContext {
  api: {
    get<T>(path: string, signal?: AbortSignal): Promise<T>;
    post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T>;
    patch<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T>;
    delete(path: string, signal?: AbortSignal): Promise<void>;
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
API 失敗時拋出 `ApiError { status, code, requestId }`。
SDK API path 限定 /api/ 已知前綴，同源 credentials，自動附 CSRF header（mutation），不接受 arbitrary absolute URL，不提供 access token getter。導航使用合法相對 app path。Host 採傳入 interface（避免跨 bundle Context/Store identity 失配）；共享 SDK 為 compile-time contracts + pure helpers。

Host router 擁有 BrowserRouter；remote 使用 parent router 相對路徑，驗證 React Router package/runtime context sharing；standalone 開發 adapter 可有自己的 router，但不能在 federated expose 入口重建 global router。QueryClient scope per module；cache key 帶 domain，logout 清除 cache。若共用 provider，必須驗證 runtime 同一 instance。

Shared singleton 僅有需要跨 runtime identity 的套件（react, react-dom, JSX subpaths、必要 router contexts）；版本相容規則以 spike 驗證，不盲目 share everything。UI package source 由每個 build 使用；styles 採共用 tokens/命名、避免 remote 全域 reset、驗證 Tailwind source/classes、portal、remote CSS load order、暗色及 theme。

## Lifecycle
loading → ready / unavailable / incompatible；lazy load + ErrorBoundary + timeout wrapper，retry 不無限，navigation 可恢復。不能宣稱 remote 隔離了 JS 權限或所有 crash；同一頁的惡意程式及全域 side effect 不受 ErrorBoundary 完整防護。不要由 remote 初始化全域登入或全域 theme。Version mismatch 顯示 incompatible 並記錄 request/module version，拒絕不支援的 contract。
