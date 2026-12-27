# ADR-0003 — Phase 2 決策
Status: Accepted for POC
Date: 2026-12-27

| 決策 | 替代方案 | 理由與取捨 | 重新評估時機 |
|---|---|---|---|
| 新增共用 Go module `services/platform` | 每個服務各寫一份 | 錯誤格式、輸入檢查與 log 規則只有一份；修改它會影響所有服務，需一起測試 | 服務由不同團隊維護 |
| 模擬身分用 build tag `mockauth`，不用環境變數 | `AUTH_MODE=mock` | 正式 binary 不含模擬登入，設定錯誤也無法打開；需要另外 build 一份 | Phase 3 後移除 |
| Compose 分成主檔與 mock 覆寫檔，image 名稱不同 | 單一檔案加 profile | 主檔永遠不含模擬登入；開發時指令較長 | Phase 3 |
| BFF 使用固定路由清單，轉送時重建所有 header | 黑名單移除個別 header | 新的 header 預設不會通過；新增 API 必須明確加入清單 | API 數量變多 |
| Registry 檔案變更時自動重讀，錯誤內容沿用上一份 | 重新啟動 BFF | 發布與 rollback 不需重啟；啟動時檔案錯誤則拒絕啟動 | 改用資料庫 |
| 資料存在記憶體，每個 owner 最多 100 筆 | 資料庫 | 符合 POC 範圍；重新啟動會還原 | 需要保存資料 |
| 每個模組一個靜態 image，只含一個版本 | 共用 volume 保存多版本 | 可獨立部署與停止；容器內 rollback 需先決定舊版保存方式 | **Phase 4 的 MF-08** |
| 容器唯讀、非 root、移除全部 capability，只有 edge 對本機開放 | Docker 預設值 | 減少被入侵後的影響範圍 | — |
| Compose 目前使用 HTTP 127.0.0.1:8088 | 提前加入 TLS | 沒有真實登入與 cookie；憑證與 Keycloak 一起在 Phase 3 處理 | Phase 3 |
