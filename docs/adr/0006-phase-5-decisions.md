# ADR-0006 — Phase 5 決策
Status: Accepted for POC
Date: 2026-12-28

取代 ADR-0004 中「access token 同時含三個 API 的 audience」的決策。

| 決策 | 替代方案 | 理由與取捨 | 重新評估時機 |
|---|---|---|---|
| 每個 API 與動作（read／write）換取各自的 token | 一張含三個 audience 的 token；每個 API 一個 scope | 外洩的 token 只能用於一個 API 的一種動作；第一次呼叫多一次 Keycloak 請求 | API 數量大幅增加 |
| 交換後的 token 與 session 綁定，存在 Redis | 只存在 BFF 記憶體 | 多個 BFF 可共用，登出時能一次清除；每個請求多一次 Redis 讀取 | 延遲成為問題時 |
| 交換被拒絕時先 refresh 一次再判斷 | 直接回 403 | Keycloak 對「session 已結束」與「沒有權限」回相同的錯誤碼；refresh 可區分 401 與 403 | Keycloak 提供不同錯誤碼 |
| 同時檢查 Keycloak 回傳的 audience、scope、使用者與 client | 信任回應 | 只送 scope 時，權限不足不會得到錯誤，因此必須檢查結果 | — |
| 獨立網站重用相同 image，以 `SITE_MODULES` 限制模組 | 另寫一個網站 | 變更小，且能真實測試不同網域的 cookie 與 client。它不能證明既有系統可直接接入 | 接入真實系統時 |
| Redis key 以 client ID 為前綴 | 每個網站一個 Redis | 一個網站的 cookie 在另一個網站無效；Redis 本身仍共用同一組密碼 | 網站由不同團隊維運 |
| Domain API 以 `OIDC_CLIENT_IDS` 列出可接受的 client | 接受任何 client | 新網站需要明確核准 | — |
| 簽章金鑰由所有請求共用 | 每次驗證重新下載 | 原本每個請求都會呼叫 Keycloak，量測時才發現；共用後，Keycloak 短暫中斷時仍可驗證已知金鑰簽發的 token | — |
| 效能結果不設門檻，也不作為 gate 條件 | 訂定毫秒上限 | 同一版本在這台電腦上的結果會變動；沒有可依據的目標值 | 有正式環境的目標值 |
| 建置時固定 manifest 內共用套件的順序 | 放寬「同版本不同內容就拒絕」的檢查 | 保留不可變版本的保護，讓相同原始碼得到相同結果 | 外掛自行固定順序 |
