# POC Product Scope
## Why
驗證 Workspace 由多團隊獨立交付仍能呈現一致 UX；由 BFF 統一登入與 token handling；在部分 remote/API 不可用時保留其餘功能。

## Demo personas
| User fixture | Module access | Domain access |
|---|---|---|
| alice | chat, drive, task | 自己的檔案/任務、共同示範聊天室 |
| bob | chat, task | 自己的任務、共同示範聊天室；drive API 403 |
| carol | drive, task | 自己的檔案/任務；用於驗證 Drive 與 Task 跨使用者存取回 404 |
| anonymous | 無 | protected endpoints 401 |

只有測試使用者。測試 realm 為每位使用者固定 UUID，domain fixture 的 owner 使用相同值，並以測試確認一致。直接開啟未出現在 registry 的 module 路由時，Shell 統一顯示「無法使用或沒有權限」。Domain service 依 sub/role 與 resource owner 驗證，不能依 UI 隱藏推斷授權。資料 in-memory、每次重啟重設，無實際檔案內容。

## UX
| Page | Owner | Required behavior |
|---|---|---|
| Home | Shell | 三個摘要卡：訊息、檔案、任務；無權限不顯示，部分 API 失敗顯示 unavailable |
| Layout | Shell | Header user/logout、Sidebar modules、Responsive、light/dark、zh-TW/en |
| Chat | Remote | list messages；新增文字訊息（非即時 websocket） |
| Drive | Remote | list/add/delete mock file metadata；不做真實上傳 |
| Task | Remote | list/create/change status |
| Error | Shell/Remote | 401 觸發重新登入提示；403 顯示禁止存取；loading/empty/retry；remote crash 不使 shell 掛掉 |
| Navigation | Shell | 深連結、重新整理、上一頁、下一頁、同一 root router |

UI Design 使用自行設計的 shadcn dashboard，不複製既有產品 UI。頁面按鈕有真實 API 或狀態行為。

## Non-goals
Rocket.Chat production integration、即時聊天、真實 storage、企業 realm、跨 realm、外部 IAM/GAM、完整 API gateway、multi-tenant isolation、K8S production、HA/DR、正式效能 SLA。

## Success criteria
- Phase 1：host build 後，remote rebuild/redeploy 不修改 host bundle；舊 remote 掛掉時可切至另一 remote；共用 theme/locale 與 reload 深連結。
- Phase 2：三個 domain API 經同源 BFF，registry 驗證/allowlist；跨服務 dashboard 支援 partial error。
- Phase 3：真實測試 Keycloak 登入、token refresh、過期/撤銷、CSRF、role/ownership；browser 無 OAuth token。
- Phase 4：Compose clean start、獨立部署 demo、E2E 及負面測試全部有 evidence，文件能交接。
具體契約參見 API_CONTRACT.md、MODULE_CONTRACT.md、SECURITY.md 及 OpenSpec change。
