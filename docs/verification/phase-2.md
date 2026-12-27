# Phase 2 — BFF & Domain APIs

- 日期：2026-12-27
- 結果：**PASS**
- 分支 / commit：`phase-2-bff` / `fe6d810`
- 環境：Windows 11、Node 24.21.0、Go 1.27.5、Docker Engine 29.10.2、Nginx 1.30.9、Microsoft Edge
- 指令：`corepack pnpm gate`（約 4 分鐘，需啟動 Docker Desktop）
- 自動證據：`evidence/phase-2.json`（由 gate 產生，不可手改）

## 驗收結果

| ID | 驗證內容 | 結果 |
|---|---|---|
| API-01 | 三個 domain API 的新增、修改、刪除；錯誤輸入 400、不存在 404；格式一致 | PASS |
| API-02 | 上游停止、逾時、回傳 500／401／HTML／轉址時，在時限內回 502 或 504 並附 request ID | PASS |
| API-03 | 部分或全部服務失敗時，Dashboard 仍回 200 並標示無法使用；不列出無權限的模組 | PASS |
| API-04 | 偽造的身分 header 被移除；不在清單內的路徑與方法不會送到上游 | PASS |
| MF-06 | Go 與 TypeScript 通過同一組 registry 範例；錯誤更新沿用上一份清單 | PASS |
| MF-01～05、MF-08、UX-01～04 | 改接真實 Go 服務後重新驗證 | PASS |

容器測試（`tests/compose`）以真實 Nginx 與 9 個容器執行：三個模組可使用、安全 header 與快取正確、單一服務停止不影響其他服務、容器唯讀且非 root、只有 edge 對本機開放。

另外完成的檢查（不在 gate 內）：Go 測試以 `-race` 在 Linux 容器執行一次，全部通過。

## 限制

- 使用者身分是模擬的。這個階段**沒有**驗證 Keycloak 登入、session、JWT 或登出，API-04 於 Phase 3 以真實 token 重驗。
- CSRF 與 Origin 檢查已實作並測試，但 AUTH-09 仍需在 Phase 3 以真實 session 驗收。
- 一般 build 的 Go 服務會拒絕啟動，這是預期行為，直到 Phase 3 加入真實認證。
- Compose 使用 HTTP，尚未設定 TLS。登入路徑的 rate limit 於 Phase 3 一併加入。
- MF-02 與 MF-08 只在本機 stack 驗證。容器內切換版本、以及在執行中的容器更新 registry，為 NOT RUN（Phase 4）。
- Firefox 與 Safari 為 NOT RUN。

## 下一階段

Phase 3：Keycloak、Redis、本機 HTTPS、OIDC 登入與 token 驗證。開始前需要使用者同意，並同意執行 `mkcert -install`，它會在這台電腦加入一個本機信任的憑證授權單位（CA）。
