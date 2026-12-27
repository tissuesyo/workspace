# Design

## Verified facts
2026-12-28 以臨時的 Keycloak 26.8.4（開發模式，測試後已移除）實測，並對照[官方文件](https://www.keycloak.org/securing-apps/token-exchange)。Standard token exchange V2 預設可用，但每個 client 需另外開啟。

| 情況 | 實際結果 |
|---|---|
| Alice 以 `scope=drive.read`、`audience=drive-api` 交換 | `aud` 只有 `drive-api`，scope 含 `drive.read`，沒有 refresh token |
| 交換後 token 的期限 | 與原 token 相同，不會延長 |
| Bob（沒有 drive 角色）交換 Drive token | 400 `Requested audience not available` |
| Bob 交換時省略 audience | 200，但 token 沒有 Drive 的 audience 與 scope |
| scope 與 audience 不相符，或 audience 不存在 | 400 |
| 要求 client 未被指派的 scope | 400 `invalid_scope` |
| Client 沒有開啟交換功能 | 400 |
| 其他 client 拿 Workspace 的 token 交換 | 403 `Client is not within the token audience` |
| 以 ID token 交換 | 400 |
| Refresh token 已撤銷，或 SSO session 已結束 | 400，不能再交換 |
| 連續 100 次交換 | p50 16 ms、p95 22 ms（開發模式、單一使用者，只供參考） |

因此 BFF 必須同時送出 `scope` 與 `audience`，並檢查回傳的 token。只送 scope 時，權限不足不會得到錯誤。

## Decisions

### 1. 每個 API 與動作使用各自的 token
- Client scope：`chat.read`、`chat.write`、`drive.read`、`drive.write`、`task.read`、`task.write`。每個 scope 對應一個 audience 與一個同名角色，並設為 `workspace-bff` 的 optional scope。
- 移除登入 token 中三個 API 的 audience。它只用於交換。
- `GET` 使用 `*.read`，其他方法使用 `*.write`。由 BFF 的固定路由決定，瀏覽器不能指定。
- API 依序檢查簽章、issuer、audience、期限、允許的 client、scope、角色與資源擁有者。Token 無效回 401，缺少 scope 或角色回 403。
- 不採用「一張含三個 audience 的 token」，因為範圍過大。不採用 legacy exchange V1，因為已棄用。

### 2. 交換後的 token 快取在 session 內
- 存在該 session 的 Redis 紀錄旁，key 由 session 雜湊、audience 與 scope 組成，期限早於 token 到期 30 秒。
- Refresh 成功、登出或 session 失效時一併清除。
- 同一組 key 同時只交換一次，沿用現有的 Redis lock。
- 交換失敗時不改用登入 token。Keycloak 沒有回應時回 503；Keycloak 拒絕時回 403 並記錄原因，不記錄 token。

### 3. 獨立網站重用相同的 BFF 與 Shell
- 每個網站是同一個 image 的另一個 instance，使用自己的 origin、client、secret、Redis key 前綴，registry 只有一個模組。
- 每個 client 只能取得自己模組的 scope。`drive-web` 無法換到 Task 的 token。
- 網站使用不同的網域，瀏覽器會視為不同網站，因此能測出 cookie 是否真的分開。
- Domain API 改為接受設定中列出的 client，而不是只接受 `workspace-bff`。
- 這模擬「獨立網站有自己的 client 與 session」的情況。它不能證明任何既有系統可直接接入。

### 4. 登出
- 在一個網站登出時，立即刪除該網站的 session，並結束 Keycloak 的 SSO session。
- 其他網站的 session 會在下一次 refresh 時失效，最慢為 access token 的 5 分鐘期限。測試會量測並記錄這段時間。
- 需要立即登出時，應加入 backchannel logout。這是待決定事項。

### 5. 量測方式
- 使用 `tools/measure.mjs`，不新增套件。每個情境先暖機，再用固定的並行數送出請求，記錄 p50、p95、p99、錯誤數與樣本數。整次執行約一分鐘。
- 情境：直接轉送（以目前的 `main` 作基準）、交換且命中快取、交換且未命中快取、登入。
- BFF 增加的時間：以 request ID 對應 BFF 與 domain API 的 log，計算兩者的差。目前 log 的單位是整數毫秒，需改為小數。
- Keycloak 負載：量測期間的 token endpoint 請求數與容器 CPU。
- 事先不訂合格門檻，因為沒有可依據的數字。結果只代表這台電腦上的單一節點，不可推論正式環境。
- 量測不作為 gate 的速度門檻，避免電腦忙碌造成誤判。Gate 只確認指令能產生完整、沒有錯誤的報告。

### 6. 比較報告
以量測與測試結果比較「各網站自行登入」與「由 Workspace BFF 集中登入」：登入次數與轉址數、token 存放位置、登出行為、延遲，以及每個應用需要維護的設定。兩個方案都使用 BFF 保管 token，因此不涵蓋由瀏覽器保管 token 的做法。

## Risks
| 風險 | 處理 |
|---|---|
| Keycloak 成為每次快取未命中的必要服務 | 快取到 token 到期前；失敗時明確回 503；測試中斷情境 |
| 快取造成跨使用者或跨 API 混用 | Key 包含 session、audience 與 scope；測試兩位使用者與兩個 API |
| 登出後，已交換的 token 在期限內仍有效 | Token 只存在伺服器端，期限最長 5 分鐘；登出時清除快取 |
| 額外的兩個 BFF 與網站增加啟動時間 | 放在 Compose profile `sites`，預設示範不啟動 |

## Rollback
還原 commit、重建 Keycloak realm 並清除 Redis session。沒有需要遷移的資料。

## Decisions for the user
1. 是否把 backchannel logout 納入這次變更。建議先不納入，先量測實際的登出延遲。
2. 是否同意在 hosts 檔加入 `drive.test` 與 `task.test`。沒有這一步就無法驗收獨立網站。
