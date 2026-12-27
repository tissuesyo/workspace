# Phase 0 — Architecture & Spec Review

- 日期：2026-12-27
- 環境：Windows 11 Pro（build 26300）、31.5 GB RAM
- Repo 狀態：資料夾沒有 `.git`，因此沒有 commit hash 可記錄
- 範圍：只做規格審查。未撰寫應用程式、未安裝工具、未修改任何既有規格文件
- 狀態標記：`VERIFIED` 已實際執行或查證；`READ` 由官方文件或套件原始碼得知，未執行；`NOT VERIFIED` / `NOT RUN` 尚無證據

## 1. 結論

架構方向可行，未發現需要推翻的設計。規格中有 6 項應在實作前修正的矛盾或缺口（第 4 節 High），其中 H1、H2 影響 Phase 1。

Phase 1 沒有技術阻塞。審查時缺少的 Docker 已於同日安裝並通過容器測試，見 2.1。

Phase 0 gate：**待使用者決策**（第 6 節）。`tasks.md` 的 0.1 維持未勾選，因為 OpenSpec CLI 驗證及 issuer/TLS 確認仍是 NOT RUN。

## 2. 環境盤點

| 項目 | 結果 | 判定 |
|---|---|---|
| Node | 24.21.0 | VERIFIED，符合所有候選套件的 engines；同系列最新為 24.24.0 |
| npm / corepack | 11.19.0 / 0.36.0 | VERIFIED |
| pnpm | 未安裝 | 可由 corepack 依 `packageManager` 欄位提供 |
| Go | 1.27.2 | VERIFIED；目前最新修補版為 1.27.5，建議更新 |
| Git | 2.56.1 | VERIFIED |
| Docker / Compose / Podman | 未安裝 | 阻塞 Phase 2 的容器項目及 Phase 3、4 gate |
| WSL | 指令存在，但未安裝 Linux 子系統 | Docker Desktop 的 WSL 2 後端需要先安裝 |
| OpenSpec CLI | 未安裝 | validate 為 NOT RUN |
| mkcert | 未安裝 | Phase 3 本機 CA 需要，或用現有 openssl 產生 |
| Port 80、443、3000、4173、5173、6379、8080、8443、9000 | 皆無程式監聽 | VERIFIED |
| `workspace.localhost`、`auth.localhost` | Windows 系統解析失敗 | VERIFIED，見 M1 |
| npm registry、Go proxy、GitHub API | 可連線 | VERIFIED |

### 2.1 審查後的工具安裝（2026-12-27，經使用者同意）

上表為審查當時的狀態。以下為安裝後的結果：

| 工具 | 版本 | 驗證 | 結果 |
|---|---|---|---|
| Go | 1.27.5 | `go version` | PASS |
| mkcert | 1.4.4 | `mkcert -version`；尚未執行 `mkcert -install`，未變更系統信任憑證 | PASS |
| WSL | 3.0.5 | `wsl --status`，預設版本 2 | PASS |
| Docker Desktop | 4.103.0（Engine 29.10.2、Compose 5.8.1） | `docker run --rm hello-world`，exit 0；測試後已移除 image | PASS |

## 3. 版本相容性矩陣

### 3.1 建議固定版本

| 套件 | 版本 | 備註 |
|---|---|---|
| react / react-dom | 19.3.1 | |
| typescript | **6.0.3** | 不採最新的 7.1.2，原因見 3.2 |
| vite / @vitejs/plugin-react | 8.4.6 / 6.4.0 | |
| @module-federation/vite / runtime | 1.26.3 / 2.9.7 | plugin 相依的 runtime 同為 2.9.7 |
| react-router | 8.5.5 | v8 已移除 `react-router-dom` 套件 |
| tailwindcss / @tailwindcss/vite | 4.3.5 | |
| radix-ui / lucide-react | 1.10.1 / 1.96.0 | |
| shadcn CLI | 4.24.1 | 只用於產生元件原始碼 |
| @tanstack/react-query | 5.108.11 | |
| i18next / react-i18next | 27.2.17 / 18.0.5 | |
| vitest / @playwright/test | 5.1.2 / 1.66.1 | |
| eslint / typescript-eslint | 10.17.0 / 8.77.0 | |
| pnpm | 12.31.0 | |
| Go | 1.27.5 | |
| chi / go-oidc / oauth2 / go-redis | 5.5.0 / 3.22.0 / 0.38.0 / 9.24.1 | 尚未 `go build` |
| Keycloak | 26.8.4 | GitHub 最新 release；container tag 待 Phase 3 拉取確認 |
| Redis / Nginx | 8.12.2-alpine / 1.30.9-alpine | Docker Hub tag 存在；image 未拉取 |

Zustand 規格列為 optional，Phase 1 目前沒有需要，不先安裝。

### 3.2 相依解析測試

在 repo 外的暫存目錄執行 `npm install --package-lock-only --ignore-scripts --strict-peer-deps`。這只解析相依關係，沒有安裝或 build。

| TypeScript | Exit code | 結果 |
|---|---|---|
| 7.1.2 | 1 | ERESOLVE：typescript-eslint 8.77.0 要求 `typescript >=4.8.4 <6.1.0` |
| ~6.0.0（解析為 6.0.3） | 0 | 完整前端套件組合無 peer 衝突 |

因此固定 TypeScript 6.0.3。等 typescript-eslint 支援 7.x 後再升級。

### 3.3 Phase 1 必須以 spike 證明的項目

peer dependency 相容不代表 production build 正常。以下未通過前，不建立正式畫面：

1. Host 與 remote 各自 production build，經 HTTP 載入 `mf-manifest.json` 與 chunks。
2. 執行時只有一份 React，包含 `react/jsx-runtime`。`@module-federation/vite` 曾有兩個相關問題：[#1446](https://github.com/module-federation/vite/issues/1446)（1.23.3，重複打包共享套件）與 [#1284](https://github.com/module-federation/vite/issues/1284)（1.21.6，多下載共享套件）。兩者已關閉，但 issue 未標明修正版本。
3. React Router 8 的 context 能否跨 host/remote 共享。
4. Remote 的 `base` 設定、CSS 載入順序、Tailwind workspace 掃描、dark mode 與 portal。
5. 使用 `script-src 'self'` 且沒有 `unsafe-eval` 的 CSP 時仍能載入。runtime-core 2.9.7 原始碼的 ESM 載入預設走原生 `import()`；不可定義 `FEDERATION_ALLOW_NEW_FUNCTION`，也不可設定 `getPublicPath`，兩者會改走 `new Function`。（READ）

## 4. 規格審查發現

沒有 Critical。以下修正均為建議，尚未套用。

### High — 實作前應修正

**H1. 新增 module 不重新 build Host，與 `nameKey` 設計衝突**（影響 Phase 1）
`MODULE_CONTRACT.md` 的 registry 只提供 `nameKey`，翻譯文字存在 Host bundle 內。Host build 後新增的 module 不會有對應翻譯，MF-07 只能顯示 key。
建議：registry 改為直接提供 `label: {"zh-TW": "...", "en": "..."}`，並加上取自固定清單的 `icon`，未知值使用預設圖示。

**H2. Rollback 沒有明確機制**（影響 Phase 1）
`entry` 固定為 `/modules/drive/mf-manifest.json`，不含版本，`version` 只是標示。規格同時寫「切換 manifest/registry」，但沒有決定切換哪一個。
建議：entry 改為 `/modules/drive/1.0.0/mf-manifest.json`，由 registry 決定使用版本，registry 是唯一切換點。舊版目錄保留，rollback 只需改 registry。allowlist 比對完整路徑。

**H3. Keycloak logout 與「token 不進瀏覽器」衝突**（影響 Phase 3）
Keycloak 26.8 文件說明：未帶 `id_token_hint` 時可能要求使用者確認登出；帶了則 ID token 會出現在瀏覽器 URL，違反 `SECURITY.md` 與 AUTH-05。另一種由 server 直接呼叫的登出，Keycloak 文件稱為非標準 legacy 格式，不建議應用程式直接使用。
建議：BFF 先刪除本地 session 並撤銷 refresh token，再導向 Keycloak logout，只帶 `client_id` 與 `post_logout_redirect_uri`。代價是使用者可能多按一次確認。

**H4. 測試資料 owner 無法對應 Keycloak `sub`**（影響 Phase 2、3）
範例使用 `alice-sub`，而 Keycloak 會自行產生 user ID。若 realm import 未固定 ID，Alice 登入後看不到自己的 fixture。
建議：realm import 為 alice、bob 指定固定 UUID，Go fixture 使用相同值，並加測試確認兩邊一致。

**H5. Drive 的跨使用者測試缺少第二位使用者**（影響 Phase 3）
只有 Alice 有 drive 權限，Bob 會在角色檢查先得到 403，AUTH-11 期待的 404 在 Drive 永遠測不到。
建議：新增測試使用者 carol（drive、task），用來驗證 Drive 與 Task 的資源歸屬。

**H6. Domain API 回 401 時的 BFF 行為未定義**（影響 Phase 2、3）
若 audience 設定錯誤，有效 session 仍會收到下游 401。直接轉給前端會誘發重複登入，並掩蓋設定錯誤。
建議：BFF 只在自身 session 或 refresh 失效時回 401；token 有效但下游回 401 時，記錄後回 502 `UPSTREAM_ERROR`。

### Medium

| ID | 發現 | 建議 |
|---|---|---|
| M1 | `*.localhost` 在本機 Windows 解析失敗。瀏覽器通常自行解析為 loopback，但 Go、Node 與容器不一定，容器內也有解析異常的案例。issuer 必須兩邊一致 | 改用 `workspace.test`、`auth.test`，加入 hosts 檔與 Compose network alias；Phase 3 第一步先驗證 issuer |
| M2 | Session cookie 用 `SameSite=Lax`、`__Host-`；RFC 10017 建議（SHOULD）`Strict` 與 `__Host-Http-` 類前綴 | session cookie 採 Strict；login transaction cookie 必須維持 Lax，否則從 Keycloak 導回時不會送出。前綴依瀏覽器支援於 Phase 3 決定 |
| M3 | spec 寫 file metadata「CRUD」，API 與 POC_SPEC 只有 list/add/delete | spec 改為 list/add/delete |
| M4 | Remote 導航同時有 `navigate` prop 與共享 router context 兩種機制 | spike 成功則共享 react-router singleton；失敗則只用 props，並記錄 ADR |
| M5 | Bob 直接開 `/drive` 時，registry 沒有 drive，Shell 無法分辨禁止存取與不存在 | 統一顯示「無法使用或沒有權限」頁面；API 仍回 403 |
| M6 | Dashboard 全部 domain 失敗時應回 200 或 503 不明確 | 一律 200 並逐區標示 unavailable；503 只用於 session store 等 BFF 必要依賴失敗 |
| M7 | 有 429 錯誤碼，但沒有速率限制規則或測試 | 至少對 `/auth/login`、`/auth/callback` 設定限制並加測試；或明列為 POC 限制 |
| M8 | registry 要求拒絕 redirect，但 federation runtime 預設 fetch 會跟隨 redirect | 以 runtime plugin 的 fetch hook 設定 `redirect: "error"`，並加測試 |
| M9 | AGENTS.md 要求各 app 容器化，但 tasks.md 沒有 Dockerfile 項目 | 在 2.3 加入前端與 Go Dockerfile，4.1 驗證 image build |
| M10 | BFF 到 domain API 的 bearer token 傳輸是否需要 TLS 未說明 | POC 接受 Compose 內部網路 HTTP，不對 host 開放，並列為正式環境限制 |

### Low

- 固定使用 `/api/` 已知前綴時，帶有新 API 的 module 仍需修改 SDK 與 BFF；MF-07 應註明只驗證純前端 module。
- `WorkspaceContext.api` 只有 `get` 支援 `AbortSignal`，且沒有定義錯誤型別；建議加入 `ApiError {status, code, requestId}`。
- `/healthz`、`/readyz` 應在 Nginx 對外路由明確拒絕。
- repo 沒有 `.gitignore`；建立 `.env` 前必須先有。

### 確認合理、維持不變

BFF 持有 token、confidential client + PKCE/state/nonce、Redis server-side session、CSRF token 加 Origin 檢查、固定 upstream 對應、各 API 自行驗證 audience 與 ownership、multi-audience token 作為 POC 取捨。Keycloak 的 audience mapper 支援所需設定（READ）。

## 5. OpenSpec 格式

`openspec validate`：**NOT RUN**（CLI 未安裝）。

替代檢查是閱讀 `@fission-ai/openspec` 2.4.2 套件內的驗證規則，再人工對照。結果是 4 個 capability、14 個 requirement、24 個 scenario，沒有看到會產生錯誤的格式：每個 requirement 都有 SHALL 與至少一個 scenario，proposal 的 Why 為 54 字元，高於下限 50。此結果不能取代 CLI 驗證。

建議流程：在 repo 設為 dev dependency 並固定 2.4.2，執行 `openspec validate bootstrap-workspace-poc --strict`。現有結構已符合格式，不需要先執行 `openspec init`。該 CLI 預設開啟 telemetry，建議先關閉。

## 6. 待決策

| # | 決策 | 建議 | 何時需要 |
|---|---|---|---|
| D1 | 是否採納第 4 節建議，更新規格與 ADR | 全部採納；至少 H1、H2 | Phase 1 前 |
| D2 | 是否在此資料夾 `git init` 並提交現有規格為基準 | 是 | Phase 1 前 |
| D3 | 是否將 OpenSpec CLI 2.4.2 設為 dev dependency | 是 | Phase 1 前 |
| D4 | Logout 是否接受 Keycloak 確認頁 | 接受 | Phase 3 前 |
| D5 | 是否安裝 Docker Desktop 與 WSL 2 | **已完成**，見 2.1 | — |
| D6 | 是否改用 `.test` 網域並修改 hosts 檔 | 是；需系統管理員權限 | Phase 2 前 |

TypeScript 6.0.3 已依相容性結果列入矩陣，除非另有指示，Phase 1 會採用。

## 7. 實作順序與 gate

| Phase | 順序 | 目錄 | 驗收 | 阻塞風險 |
|---|---|---|---|---|
| 1 | 套用核准的規格修正 → scaffold → federation spike → packages → Shell → 三個 remotes → 獨立部署驗證 | `apps/`、`packages/`、`tests/e2e/` | MF-01～05；Host SHA256 前後比對；停用 drive 後 chat/task 可用 | spike 失敗則停下回報，不自行更換框架 |
| 2 | 三個 domain API → BFF registry/proxy/dashboard → Nginx 與 Dockerfile → 前端接 API | `services/`、`infra/nginx/` | API-01～04、MF-06 | hosts |
| 3 | issuer/TLS/hostname 驗證 → realm 與 audience → login/session → refresh/logout → CSRF 與授權 → 移除 mock | `infra/keycloak/`、`services/` | AUTH-01～12，使用真實 Keycloak | hosts、CA |
| 4 | Compose clean start → 版本更新與 rollback → 新 module → 故障測試 → runbook | `infra/`、`docs/` | MF-02、07、08、OPS-01～03、完整 E2E | 前述 gate 全部 PASS |

Phase 1 不需要 Docker：以三個獨立 static server 加一個本機同源入口提供 build output，不使用 Vite dev server 當作證據。

Phase 1 目標指令（尚未建立）：

```bash
corepack pnpm install
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm build
corepack pnpm test:e2e
```

## 8. 未驗證項目

| 項目 | 狀態 |
|---|---|
| OpenSpec CLI validate | NOT RUN |
| Federation production build 與 React singleton | NOT RUN，Phase 1 spike |
| Go 套件編譯 | NOT RUN |
| 專案 container image 與 Compose 環境 | NOT RUN；Docker 本身已可用，見 2.1 |
| Issuer 從瀏覽器與容器皆可到達、本機 CA | NOT VERIFIED，待 Phase 3 建立 Keycloak 環境 |
| Keycloak 登出確認頁、refresh token rotation 的實際行為 | NOT VERIFIED，只讀過文件 |
| TEST_PLAN.md 所有測試 | NOT RUN |

## 9. 參考來源

- [Module Federation Vite plugin](https://module-federation.io/integrations/build-tool/vite)、[plugin README](https://github.com/module-federation/vite)
- [typescript-eslint 的 TypeScript 7 支援討論](https://github.com/typescript-eslint/typescript-eslint/issues/10940)
- [React Router changelog](https://reactrouter.com/changelog)
- [RFC 10017：OAuth 2.0 for Browser-Based Applications](https://www.rfc-editor.org/rfc/rfc10017.txt)
- [Keycloak Server Administration Guide](https://www.keycloak.org/docs/latest/server_admin/index.html)、[Keycloak OIDC endpoints](https://www.keycloak.org/securing-apps/oidc-layers)
- [OpenSpec Getting Started](https://github.com/Fission-AI/OpenSpec/blob/main/docs/getting-started.md)
- [容器內 `.localhost` 解析異常案例](https://kiwix.lema.org/serverfault.com_en_all_2023-11/questions/1128965/curl-has-incorrect-dns-resolution-in-a-dind-context)

## 10. 後續結果（2026-12-27）

使用者要求先優化規劃再開始實作。第 4 節建議已套用到規格，決策記錄於 `docs/adr/0002-phase-1-decisions.md`。

- `openspec validate bootstrap-workspace-poc --strict`（2.4.2）：PASS
- 為符合套件發布滿一天才可安裝的規則，radix-ui 改為 1.9.1、@tanstack/react-query 改為 5.108.9；實際版本以 lockfile 為準
- Federation production build 與 React singleton：PASS，見 `phase-1.md`
- D6（`.test` 網域與 hosts 檔）仍待 Phase 2 前確認
- Issuer、TLS 與本機 CA 仍為 NOT VERIFIED，列為 Phase 3 第一步
