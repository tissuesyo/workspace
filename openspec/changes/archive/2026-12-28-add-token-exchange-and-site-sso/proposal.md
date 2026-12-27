# Add token exchange, standalone site SSO and performance evidence
狀態：**提案，尚未實作。** 使用者同意後才開始 Phase 5。

## Why
POC 目前有三個缺口：
- 同一張 access token 可用於三個 API，也沒有 scope。任一 API 外洩的 token 可在期限內用於其他 API。
- 只驗證過 Workspace 一個入口。使用者直接開啟 Drive 或 Task 網站時能否免重複登入，還沒有證據。
- 沒有延遲與 Keycloak 負載的數據，無法評估 BFF 與 token exchange 的代價。

## What changes
- **Token exchange 與 scope**：BFF 為每個 API 換取只含該 API audience 與所需 scope 的短效 token。每個 API 檢查自己的 audience 與 scope。登入取得的 token 不能再用於任何 API。
- **獨立網站 SSO**：新增 `https://drive.test` 與 `https://task.test`，各有自己的 Keycloak client 與 session，與 Workspace 共用 Keycloak 登入狀態。
- **效能證據**：可重複執行的量測指令，比較直接轉送與 token exchange、BFF 增加的時間，以及 Keycloak 收到的請求數。

## Capabilities
- Modified: workspace-auth（新增三項 requirement）
- New: performance-evidence

## Impact
- 程式：`services/platform/auth`、`services/workspace-bff`、三個 domain API 的路由權限、`infra/keycloak`、`infra/nginx`、`infra/docker-compose.yml`、`tools/`。
- 使用者需要做的事：以系統管理員身分在 hosts 檔加入 `drive.test` 與 `task.test`，並重新產生本機憑證。
- 瀏覽器看到的 API 契約不變。

## Out of scope
Rocket.Chat 整合、HA 與容錯移轉、Prometheus／OpenTelemetry、Redis 內容加密、Keycloak backchannel logout、iframe 與 Web Component。這些仍列為已知限制。
