# 操作手冊

適用本機示範環境（Windows、Docker Desktop）。指令都在專案根目錄執行。

## 第一次設定
需要 Node 24、Docker Desktop 與 [mkcert](https://github.com/FiloSottile/mkcert)。執行測試另需 Go 1.27 與 Microsoft Edge。

1. 執行 `mkcert -install`，在 Windows 視窗按「是」。它讓這台電腦信任本機產生的憑證。
2. 以系統管理員身分在 `C:\Windows\System32\drivers\etc\hosts` 加入 `127.0.0.1 workspace.test auth.test drive.test task.test`。
3. 執行 `node tools/setup-local.mjs`。它產生 `infra/.env`（隨機密碼）與 `infra/certs/`，兩者都不會進入 Git。

## 啟動與停止
```bash
docker compose -f infra/docker-compose.yml up --build --detach --wait
docker compose -f infra/docker-compose.yml ps                 # 11 個容器都應為 healthy（含獨立網站為 13 個）
docker compose -f infra/docker-compose.yml down               # 保留已發布的模組版本
docker compose -f infra/docker-compose.yml down --volumes     # 全部清除
```
開啟 https://workspace.test 。帳號為 `alice`、`bob`、`carol`，密碼是 `infra/.env` 的 `DEMO_PASSWORD`。

| 使用者 | 聊天 | 雲端硬碟 | 任務 |
|---|---|---|---|
| alice | ✓ | ✓ | ✓ |
| bob | ✓ | — | ✓ |
| carol | — | ✓ | ✓ |

訊息、檔案、任務與登入狀態只存在記憶體，容器重新啟動後會還原。

## 設定
| 變數 | 位置 | 說明 |
|---|---|---|
| `DEMO_PASSWORD`、`BFF_CLIENT_SECRET`、`DRIVE_SITE_CLIENT_SECRET`、`TASK_SITE_CLIENT_SECRET`、`REDIS_PASSWORD`、`KEYCLOAK_ADMIN_PASSWORD` | `infra/.env` | 由 `setup-local.mjs` 產生。更換後需 `down` 再 `up` |
| `WORKSPACE_PORT` | `infra/.env` | 443 被占用時設為 `8443`，其他值無效 |
| `CHAT_VERSION`、`DRIVE_VERSION`、`TASK_VERSION` | 指令環境變數或 `infra/.env` | 要建立的模組版本，預設 `1.0.0` |
| `SESSION_IDLE`、`SESSION_ABSOLUTE` | `docker-compose.yml` | 閒置 30 分鐘、最長 8 小時 |
| `UPSTREAM_TIMEOUT`、`DASHBOARD_TIMEOUT` | BFF 環境變數（選用） | 預設 3 秒、1.5 秒 |

## 獨立網站
`https://drive.test` 與 `https://task.test` 模擬有自己登入狀態的獨立網站，預設不啟動：
```bash
docker compose -f infra/docker-compose.yml --profile sites up --build --detach --wait
```
先登入 Workspace，再開啟獨立網站並按「登入」，不需要再輸入密碼。停止時同樣要加上 `--profile sites`。

從舊版升級時，先執行 `node tools/setup-local.mjs` 補上新的設定與憑證，再以 `up --build --force-recreate` 重建容器，Keycloak 才會載入新的 client 與 scope。

若模組容器顯示 `Refusing to start: … is already published with different content`，而原始碼並未變更，代表該版本是由 v1.5 以前的建置發布的，當時 manifest 的順序不固定。確認 volume 內只有可重新建置的版本後，移除該模組的容器與 `workspace_<模組>-releases` volume，再重新啟動。

## 量測效能
```bash
corepack pnpm measure my-label           # 約 2 分鐘，包含啟動容器
```
結果寫入 `docs/verification/evidence/performance-my-label.json`。有錯誤或樣本不足時指令會失敗。量測時請勿執行其他耗用 CPU 的工作；不同次的結果可能相差很大，比較兩個版本時應交替執行數次。

## 發布與還原模組版本
版本目錄發布後不可修改，內容不同就要用新版本號。以 Drive 1.0.1 為例（PowerShell）：
```powershell
$env:DRIVE_VERSION = "1.0.1"
docker compose -f infra/docker-compose.yml build drive-static
docker compose -f infra/docker-compose.yml up --detach --no-deps --wait drive-static
node tools/module.mjs use drive 1.0.1
```
使用者重新整理頁面後取得新版本。Shell 不需要重新 build 或重新啟動。還原：
```powershell
node tools/module.mjs use drive 1.0.0
```
之後的 `up` 也要保留 `DRIVE_VERSION`，否則容器會換回 1.0.0 的 image；已發布的 1.0.1 仍在 volume 中，不受影響。`infra/registry/registry.json` 的變更應提交到 Git。

## 加入新模組
以不需要 API 的行事曆為例。需要後端 API 的模組，另外要更新 SDK 的路徑清單、BFF 路由，並在 Keycloak 加入 `{模組}-api` client 與 `{模組}.read`、`{模組}.write` scope。
```powershell
docker compose -f infra/docker-compose.yml -f infra/docker-compose.calendar.yml up --build --detach --no-deps --wait calendar-static
Add-Content infra/nginx/routes/modules.map "~^/modules/calendar/ calendar-static:8080;"
docker compose -f infra/docker-compose.yml exec edge nginx -s reload
node tools/module.mjs add apps/calendar-remote/module.json
```
使用者需要與模組 ID 同名的角色。測試 Keycloak 的管理介面不對外，請進入容器操作：
```powershell
docker compose -f infra/docker-compose.yml exec keycloak bash
```
```bash
cd /opt/keycloak/bin
./kcadm.sh config credentials --config /tmp/kc --server http://localhost:8080 --realm master --user admin --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"
./kcadm.sh create roles --config /tmp/kc -r workspace -s name=calendar
./kcadm.sh add-roles --config /tmp/kc -r workspace --uusername alice --rolename calendar
```
Alice 重新登入後會看到行事曆。Keycloak 容器重建後，角色需重新建立。

移除：執行 `node tools/module.mjs remove calendar`，並刪除 `modules.map` 的那一行，再重新載入 edge。

## 疑難排解
每個錯誤回應都有 request ID，可用來搜尋 log：
```bash
docker compose -f infra/docker-compose.yml logs workspace-bff
```

| 現象 | 原因與處理 |
|---|---|
| 瀏覽器顯示憑證錯誤 | 尚未執行 `mkcert -install`，或執行後沒有重新開啟瀏覽器 |
| `run node tools/setup-local.mjs` | 缺少 `infra/.env`，執行該指令 |
| port 已被使用 | 在 `infra/.env` 設定 `WORKSPACE_PORT=8443`，再重新啟動 |
| 模組容器顯示 `already published with different content` | 內容已變更但版本號相同。改用新版本號；純示範環境可用 `down --volumes` 清除 |
| 登入後顯示「登入沒有完成」 | 登入頁停留超過 5 分鐘，或在其他分頁又開始一次登入。再按一次登入 |
| 全部 API 回 503 | Redis 或 Keycloak 無法使用。用 `ps` 找出不是 healthy 的容器 |
| 某個模組顯示無法使用 | 該模組的 `*-static` 容器停止。啟動後按「重試」 |

## 驗收
```bash
corepack pnpm gate                       # 全部檢查
corepack pnpm test:compose delivery      # 只測發布、還原、新模組與服務中斷
```
容器測試使用自己的專案名稱與 8443 port，不影響執行中的示範環境。示範流程在 `TEST_PLAN.md`。

## 已知限制
- 測試用 Keycloak、單一節點、記憶體資料。不可用於正式環境，也不可放入公司資料。
- 更新模組容器時，該模組會中斷幾秒，其他模組不受影響。
- 登出後，已發出的 access token 最多仍有效 5 分鐘，但它只存在伺服器端。
- 在一個網站登出並在 Keycloak 頁面確認後，其他網站最慢約 5 分鐘內才會失效。若沒有按下確認就離開，只有該網站登出，其他網站與 Keycloak 仍保持登入。
- 遠端模組與 Shell 在同一頁執行，不是安全隔離。只能發布經過審查的模組。
- Redis 內容未加密，內部服務之間使用 HTTP。
- 只在 Microsoft Edge 測試。

## 正式環境前的研究
- Rocket.Chat 取代模擬聊天；與既有帳號管理（GAM）整合。
- Kubernetes 與 Argo CD 部署；SPIFFE/SPIRE 或其他服務間 mTLS。
- Keycloak backchannel logout、Redis 內容加密、密鑰輪替、SBOM 與弱點掃描、高可用。
