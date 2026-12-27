# Phase 3 — SSO

- 日期：2026-12-27
- 結果：**PASS**
- 分支 / commit：`phase-3-sso` / `61c0917`
- 環境：Windows 11、Node 24.21.0、Go 1.27.5、Docker Engine 29.10.2、Keycloak 26.8.4、Redis 8.12.2、Nginx 1.30.9、Microsoft Edge
- 指令：`corepack pnpm gate`（約 5 分鐘，需啟動 Docker Desktop，且已執行過 `mkcert -install`）
- 自動證據：`evidence/phase-3.json`（由 gate 產生，不可手改）

## 驗收結果

「真實」表示以瀏覽器或 HTTP 對 11 個容器與真實 Keycloak 測試。「Go」表示以程式內的測試身分提供者產生 Keycloak 不會發出的錯誤回應。

| ID | 驗證內容 | 層級 | 結果 |
|---|---|---|---|
| AUTH-01 | Alice 登入一次即可使用三個模組，並回到原本要開的頁面 | 真實 | PASS |
| AUTH-02 | Bob 的選單沒有 Drive，直接呼叫 API 得到 403 | 真實 | PASS |
| AUTH-03 | 未登入呼叫 API 得到 401 JSON，不會轉址 | 真實 | PASS |
| AUTH-04 | 重複使用 callback、錯誤的 state／nonce／PKCE 等 18 種情況都不會建立 session | 真實（重放）＋ Go | PASS |
| AUTH-05 | 瀏覽器儲存空間、回應內容與 7 個服務的 log 都沒有 token；cookie 屬性正確 | 真實 | PASS |
| AUTH-06 | Token 過期時的平行請求全部成功，只 refresh 一次 | 真實＋ Go | PASS |
| AUTH-07 | Keycloak 端結束 session 或超過時限後得到 401，並清除 session | 真實＋ Go | PASS |
| AUTH-08 | 登出後舊 cookie 失效，再次登入需要密碼；Keycloak 停止時仍可登出 | 真實＋ Go | PASS |
| AUTH-09 | 缺少或錯誤的 CSRF token、Origin 得到 403，資料不變 | 真實 | PASS |
| AUTH-10 | 每個 API 自行拒絕錯誤的簽章、issuer、audience、過期 token 與 ID token | 真實（簽章）＋ Go | PASS |
| AUTH-11 | Carol 無法讀取或修改 Alice 的資料，得到 404 | 真實 | PASS |
| AUTH-12 | 拒絕外部或格式錯誤的 returnTo | 真實＋ Go | PASS |
| MF、UX、API | Phase 1、2 的項目重新驗證；API-04 已用真實 token 重驗 | 同前 | PASS |

另外：OPS-02（Redis 停止）與 OPS-03（Keycloak 停止）已有 Go 測試且通過，但容器層級的測試屬於 Phase 4，目前為 NOT RUN。預設的 443 port 只檢查過首頁、登入轉址與 issuer；完整測試使用 8443。

## 限制

- Keycloak 是測試用的：資料存在記憶體，重新啟動後使用者需重新登入。
- 已發出的 access token 在登出後最多仍有效 5 分鐘，但它只存在伺服器端。
- 一個 access token 可用於三個 API，角色仍會限制權限。原因見 ADR-0004。
- Redis 內的 token 未加密。Redis 只在專用的內部網路，需要密碼，且不寫入磁碟。
- BFF 與 domain API 之間使用內部網路的 HTTP。
- MF 與 UX 測試的本機 stack 仍使用模擬身分；容器 image 不含模擬身分。
- Firefox 與 Safari 為 NOT RUN。

## 下一階段

Phase 4：在容器中切換與還原模組版本、不重建 Shell 即加入新模組、服務中斷測試、乾淨環境啟動與操作手冊。開始前需要使用者同意。
