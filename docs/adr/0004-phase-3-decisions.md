# ADR-0004 — Phase 3 決策
Status: Accepted for POC
Date: 2026-12-27

| 決策 | 替代方案 | 理由與取捨 | 重新評估時機 |
|---|---|---|---|
| 服務以公開網址 `https://auth.test` 連線 Keycloak（Edge 的內部別名） | 內部 HTTP 位址、放寬 issuer 檢查 | 瀏覽器與容器看到相同 issuer，並真正驗證 TLS；Edge 停止時無法 refresh | 正式環境 |
| 本機 CA 由 mkcert 建立，只掛載公開憑證 | 關閉 TLS 驗證 | 不需放寬任何檢查；每台開發電腦需執行一次 `mkcert -install` | 正式環境使用公司 CA |
| Access token 同時含三個 API 的 audience，角色用 realm role | 每個 API 各自交換 token | 設定簡單；任一 API 外洩的 token 在 5 分鐘內可用於其他 API，但仍受角色限制 | 正式環境（token exchange） |
| Token 存於 Redis，key 只存 cookie 的雜湊，未加密內容 | 額外加密 | Redis 只在專用內部網路、需密碼且不落地；能讀取 Redis 記憶體的人可取得 token | 正式環境 |
| Refresh 以 Redis lock 協調，更新時只覆寫既有 session | 每個請求自行 refresh | 每個 refresh token 只能用一次；登出後不會被進行中的 refresh 恢復 | — |
| Session cookie 用 `__Host-` 前綴，不用 `__Host-Http-` | RFC 10017 建議的前綴 | 前者支援較廣，HttpOnly 由伺服器設定並測試 | 瀏覽器普遍支援後 |
| 登入失敗時導回 Shell 顯示訊息 | 直接回傳錯誤 JSON | 使用者能重試；原因只寫入 log | — |
| 模擬登入只留給本機 stack 測試，移除 mock Compose | 完全移除 | MF／UX 測試不需 Docker；容器 image 由測試確認不含模擬登入 | Phase 4 |
| Keycloak 資料存在記憶體，只公開 `/realms/workspace` 與 `/resources` | 外部資料庫、公開管理介面 | 每次啟動都是乾淨的測試 realm；管理需進入容器 | 正式環境 |
