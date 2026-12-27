# Architecture
## 系統關係
```mermaid
flowchart TB
  Browser["Browser: Shell / Chat / Drive / Task"]
  Edge["Nginx HTTPS: workspace.test"]
  Shell["Shell static assets"]
  Chat["Chat Remote assets"]
  Drive["Drive Remote assets"]
  Task["Task Remote assets"]
  BFF["Go Workspace BFF"]
  KC["Keycloak: separate login origin"]
  Redis["Redis sessions"]
  CA["Go Chat API"]
  DA["Go Drive API"]
  TA["Go Task API"]
  Browser --> Edge
  Browser <-->|OIDC redirect| KC
  Edge --> Shell
  Edge --> Chat
  Edge --> Drive
  Edge --> Task
  Edge --> BFF
  BFF --> KC
  BFF --> Redis
  BFF --> CA
  BFF --> DA
  BFF --> TA
```
- Host 是 UI composition root；透過 Manifest runtime 載入 remote code，而非 iframe、原始碼 import 或整頁導轉。
- Nginx 只負責 TLS/路由/static assets；BFF 為 OAuth client、session owner、view-oriented APIs 與固定代理。
- 每個 Domain API 獨立驗證 token 和 domain resource permission。共享 session 不等於共享全部 API 權限。
- Remote assets 是前端程式，不能放祕密；同源載入不代表 security sandbox。

## Repository target
```text
apps/{workspace-shell,chat-remote,drive-remote,task-remote}/
  src/{app,features,shared}/
  vite.config.ts
  package.json
  Dockerfile
packages/{ui,design-tokens,workspace-sdk,contracts,config}/
services/platform/          # 共用：錯誤格式、JSON、log、認證介面
services/{workspace-bff,chat-api,drive-api,task-api}/
  cmd/server/main.go
  internal/{handler,service,client,middleware,store}/
  go.mod
  Dockerfile
infra/{nginx,keycloak}/
infra/registry/registry.json
infra/docker-compose.yml
infra/docker-compose.mock.yml   # 僅開發：模擬身分
tests/{e2e,compose}/
docs/{adr,verification}/
openspec/
```
BFF 將 auth/session/proxy/registry 分開。不同 Go module 可獨立 build/test。Shell 的 layout/federation 另分目錄。各 app 有 package scripts、Dockerfile 與 artifact 版本。

## URL / network
| Public route | Target |
|---|---|
| /、/chat/*、/drive/*、/task/* | Shell SPA fallback（非 asset/API 路徑） |
| /modules/chat/* | Chat static server |
| /modules/drive/* | Drive static server |
| /modules/task/* | Task static server |
| /auth/*、/api/* | BFF |
| Keycloak login origin | Keycloak ingress |

建議本機 https://workspace.test 與 https://auth.test（可改可解析的測試 hostname）使用可信任的本機 CA，不以關閉 TLS 驗證取代 HTTPS。Issuer 在瀏覽器與 container 都能解析且完全一致；若反向代理/容器 DNS 不可達先解決 hostname，不跳過 issuer 驗證。內部 service/Redis 不公開至 host；dev 輔助 port 必須明確隔離。Compose 定義 healthcheck 與啟動順序。

## Runtime loading
Shell 取得 /api/me 與 /api/workspace/modules → Registry 檢查角色與相容 contract version → 驗證同源、已批准 entry → 官方 runtime dynamic register/load → 顯示 Suspense/Error Boundary。
Remote 更新時發布新的 immutable hashed chunks，原有 chunks 保留一段 rollout 期間；manifest 短 TTL/重新驗證，hashed assets 長 cache。設定新版本時原子切換 manifest/registry；舊版本 rollback。Registry URL 不接受從前端傳入。路由前綴固定，禁止與 /auth、/api、/modules、根路徑衝突。

## SSO sequence
```mermaid
sequenceDiagram
 participant U as Browser
 participant B as BFF
 participant K as Keycloak
 participant S as Redis
 participant D as Domain API
 U->>B: /auth/login
 B->>S: Store short-lived login transaction
 B-->>U: Redirect (state, nonce, PKCE)
 U->>K: Login
 K-->>U: Redirect /auth/callback
 U->>B: Authorization code and state
 B->>K: Exchange code + verifier + client authentication
 K-->>B: Tokens
 B->>B: Validate ID token and bind transaction
 B->>S: Rotate session ID; store tokens
 B-->>U: HttpOnly cookie and redirect
 U->>B: GET /api/drive/files + cookie
 B->>S: Resolve session and refresh if needed
 alt No cached token for this API and scope
  B->>K: Exchange sign-in token (audience, scope)
  K-->>B: Token for one API and scope
  B->>S: Cache with the session
 end
 B->>D: Bearer token (one audience, one scope)
 D->>D: Validate token + resource access
 D-->>B: Response
 B-->>U: Response without tokens
```

## Separate sites
`https://drive.test` 與 `https://task.test` 模擬獨立網站：使用相同的 Shell、模組與 BFF image，但各有自己的 BFF instance、Keycloak client、cookie 與 Redis key 前綴，只提供一個模組。它們與 Workspace 只共用 Keycloak 登入狀態。以 Compose profile `sites` 啟動。

## Future Rocket.Chat integration research
比較 Rocket.Chat extension/embedded integration 與獨立 host routes；檢查其登入 cookie、websocket、CSP、API token/session compatibility、版本與授權條款。不假設可直接替換為 federation remote。後續再討論 domain BFF、GAM、K8S/Ingress、跨服務 tracing。
