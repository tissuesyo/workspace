# Phase 5 — Token Exchange、獨立網站 SSO 與效能證據

- 日期：2026-12-28
- 結果：**PASS**（gate）。使用者於 2026-12-28 同意結案，OpenSpec change 已 archive 至 `openspec/changes/archive/2026-12-28-add-token-exchange-and-site-sso/`。Archive 只變更規格與文件，之後重跑規格、追溯、lint 與單元測試，沒有重跑容器測試。
- 分支 / commit：`phase-5-token-exchange` / `ecf6cca`
- 環境：Windows 11、Node 24.21.0、Go 1.27.5、Docker Engine 29.10.2、Keycloak 26.8.4、Redis 8.12.2、Nginx 1.30.9、Microsoft Edge
- 指令：`corepack pnpm gate`（約 9 分鐘）
- 自動證據：`evidence/phase-5.json`（由 gate 產生，不可手改）。TEST_PLAN.md 的 40 個項目全部 PASS。

## 本階段驗收結果
以下都在真實容器與 Keycloak 上測試，部分另有 Go 測試。

| ID | 驗證內容 | 結果 |
|---|---|---|
| AUTH-13 | 登入 token 沒有 API 權限；每個 API 與動作各有一張 token | PASS |
| AUTH-14 | 讀取用的 token 不能新增資料，也不能用於其他 API | PASS |
| AUTH-15 | 沒有角色、未核准的 scope、audience 或 client 都換不到可用的 token，且不會改用登入 token | PASS |
| AUTH-16 | 兩位使用者並行請求不會混用 token；登出後快取刪除 | PASS |
| AUTH-17 | 登入 Workspace 後，開啟兩個獨立網站都不需再輸入密碼 | PASS |
| AUTH-18 | 各網站的 cookie 不能互用；Drive 網站換不到 Task 的 token | PASS |
| AUTH-19 | 在 Drive 網站登出後，Workspace 在 token 期限內失效（期限 45 秒時為 13.7 秒） | PASS |
| OPS-04 | 量測指令產生完整報告；有錯誤或樣本不足時失敗 | PASS |
| OPS-05 | Keycloak 沒有回應時回 503，且沒有呼叫 API；恢復後可繼續 | PASS |

另外以預設的 5 分鐘期限在瀏覽器測試一次（不在 gate 內）：確認登出後，Workspace 在 267 秒後失效；沒有在 Keycloak 頁面按下確認時，330 秒後仍然有效。

方案比較與效能數字在 `sso-comparison.md`。

## 過程中發現並修正的問題
- BFF 與 API 在每個請求都重新下載 Keycloak 簽章金鑰。
- 相同原始碼重新建置模組時，manifest 順序可能不同，容器會拒絕啟動。修正後不使用快取重建三個模組，檔案完全相同。
- Keycloak 尚未就緒時就被判定為 healthy。第一次 gate 因此無法啟動容器而失敗；修正後重跑通過。

## 限制
- 獨立網站是用相同程式模擬的，不能證明既有系統可以直接接入。
- 沒有立即跨網站登出（backchannel logout），這是使用者同意的範圍。
- 效能在單一電腦上量測，不同次之間的變動接近兩倍，不能當作正式環境的容量。
- Redis 內的 token 沒有加密；高可用、監控與 Rocket.Chat 不在本階段。
- Firefox 與 Safari 為 NOT RUN。
