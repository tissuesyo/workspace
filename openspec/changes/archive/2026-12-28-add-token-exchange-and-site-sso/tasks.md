# Tasks
## 5. Token exchange, site SSO and evidence
- [x] 5.0 使用者同意提案與 design.md 的兩項決定；將 `harness/phase.json` 調為 5。
- [x] 5.1 先寫 `tools/measure.mjs`，在變更前的版本量測直接轉送的基準值（OPS-04）。
- [x] 5.2 Keycloak scope、audience 與 client 設定；移除登入 token 的 API audience。
- [x] 5.3 Domain API 檢查 scope 與允許的 client（AUTH-14）。
- [x] 5.4 BFF token exchange、快取與失敗處理（AUTH-13、AUTH-15、AUTH-16、OPS-05）。
- [x] 5.5 `drive.test` 與 `task.test`：Nginx、憑證、Compose profile、各自的 session（AUTH-17、AUTH-18、AUTH-19）。
- [x] 5.6 重新量測並完成比較報告（OPS-04）。
- [x] 5.7 更新 SECURITY、ARCHITECTURE、API_CONTRACT、RUNBOOK 與 ADR；執行完整 gate；完成 phase-5 報告。
- [x] 5.8 使用者驗收後 archive。
