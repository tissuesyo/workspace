# Phase 4 — Delivery

- 日期：2026-12-28
- 結果：**PASS**（gate）。使用者於 2026-12-28 同意結案，OpenSpec change 已 archive 至 `openspec/changes/archive/2026-12-28-bootstrap-workspace-poc/`。
- 分支 / commit：`phase-4-delivery` / `515e941`
- 環境：Windows 11、Node 24.21.0、Go 1.27.5、Docker Engine 29.10.2、Keycloak 26.8.4、Redis 8.12.2、Nginx 1.30.9、Microsoft Edge
- 指令：`corepack pnpm gate`（約 7 分鐘）
- 自動證據：`evidence/phase-4.json`（由 gate 產生，不可手改）。TEST_PLAN.md 的 31 個項目全部 PASS。

## 本階段驗收結果

以下都在真實容器與 Keycloak 上測試。

| ID | 驗證內容 | 結果 |
|---|---|---|
| MF-02 | 只建立並部署 Drive 1.0.1，更新 registry 後載入新版。Shell 容器的 ID、啟動時間與檔案雜湊都不變 | PASS |
| MF-07 | 加入行事曆模組，Shell 與 BFF 都沒有重新 build 或重新啟動；選單依語言顯示名稱；沒有角色的 Bob 看不到 | PASS |
| MF-08 | 更新後舊版檔案仍可下載；registry 指回 1.0.0 後載入舊版；同版本不同內容時拒絕發布 | PASS |
| OPS-01 | 從零啟動後 11 個容器都是 healthy，可登入；Git 與 image 中沒有密碼 | PASS |
| OPS-02 | Redis 停止時，API 與登入在 8 秒內回 503；恢復後需重新登入 | PASS |
| OPS-03 | Keycloak 沒有回應時，有效 token 仍可使用，過期 token 得到 503；恢復後 session 可繼續使用 | PASS |

另外完成的檢查（不在 gate 內）：從 GitHub 重新下載一份，依操作手冊設定並啟動，11 個容器都是 healthy，首頁回 200，未登入的 API 回 401。這次使用了本機已有的 Docker 快取，不是全新的電腦。

## 限制

- Firefox 與 Safari 為 NOT RUN。
- 沒有在另一台電腦或 Linux、macOS 上測試。
- 更新模組容器時，該模組會中斷幾秒。
- Keycloak 沒有回應且 token 快到期時，每個請求可能多等 5 秒。
- 其他限制列在 `docs/RUNBOOK.md` 的「已知限制」。

## 結案

Archive 時調整了規格檢查與追溯的讀取位置，之後重新執行完整 gate；`evidence/phase-4.json` 是這次的結果（commit `ae73032`）。重跑時，一項架構規則測試曾因 ESLint 啟動過慢而逾時；已將啟動移到計時之外，檢查內容不變，再次執行後全部通過。
