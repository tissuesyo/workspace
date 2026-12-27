# Phase 1 — Federation

- 日期：2026-12-27
- 結果：**PASS**
- 分支 / commit：`phase-1-federation` / `c1a210b`
- 環境：Windows 11、Node 24.21.0、pnpm 12.31.0、Microsoft Edge
- 指令：`corepack pnpm gate`
- 自動證據：`evidence/phase-1.json`（各步驟 exit code、測試 ID、Host SHA256；由 gate 產生，不可手改）

## 驗收結果

| ID | 驗證內容 | 結果 |
|---|---|---|
| MF-01 | 三個模組切換時沒有重新載入頁面；manifest 與 remoteEntry 由 HTTP 載入 | PASS |
| MF-02 | 只 build Drive 1.0.1 並更新 registry 後載入新版；Host SHA256 不變 | PASS |
| MF-03 | Drive 停止或 chunk 遺失時，Shell、Chat、Task 可用；恢復後重試成功 | PASS |
| MF-04 | 深連結、重新整理、上一頁、下一頁 | PASS |
| MF-05 | 深色模式、語言、dialog portal；remote 未載入自己的 React | PASS |
| MF-06 | 外部網址與不相容契約被拒絕，沒有發出模組請求 | PASS（模擬 registry；真實 BFF 於 Phase 2 重驗） |
| MF-08 | registry 指回 1.0.0 後載入舊版 | PASS（本機；Phase 4 於 Compose 重驗） |
| UX-01～04 | 新增與修改資料、輸入驗證、部分服務失敗、375px 畫面 | PASS |

另外完成的檢查（不在 gate 內）：

- 故意移除 Chat 的 CSS scope，以及故意不共享 React，MF-05 都會失敗，確認測試能抓到問題。測試後已還原。
- 三個 remote 以 `vite` 單獨啟動並顯示標題。

## 限制

- 所有資料與使用者都是模擬的。這個階段**沒有**驗證登入、權限或 JWT。
- API 與靜態伺服器由 `tools/local-edge` 模擬，尚未使用 Nginx、Go 或 Docker。
- 只在 Edge（Chromium）測試；Firefox 與 Safari 為 NOT RUN。
- CSP 的 `style-src` 允許 inline style，原因見 ADR-0002。
- 每個 remote 首次載入約 50 KB（gzip）的自身程式碼，其中包含重複的 i18n 與 query 套件。

## 下一階段

Phase 2：Go domain API、BFF、Nginx 與 Dockerfile。開始前需確認 `.test` 網域與 hosts 檔（D6）。
