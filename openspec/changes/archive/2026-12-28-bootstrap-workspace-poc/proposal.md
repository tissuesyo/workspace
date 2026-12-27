# Bootstrap Workspace POC
## Why
驗證跨團隊獨立前端部署與 Go BFF/Keycloak 集中認證是否能形成一致 Workspace UX。

## What changes
- 建立 Shell 與 Chat/Drive/Task remote，動態 registry、共享 UX、故障處理。
- 建立 Go BFF、three domain APIs、dashboard 聚合。
- 建立真實測試 Keycloak OIDC、Redis session、域服務 token/權限驗證。
- Compose 獨立部署與 E2E evidence。

## Capabilities
New: workspace-shell, module-federation, bff-api, workspace-auth.
No existing capabilities to modify.

## Impact
New repository paths apps/, packages/, services/, infra/, tests/. 不連正式系統。安全與交付 gate 參見根目錄文件。Rocket.Chat 正式接入不在本 change。
