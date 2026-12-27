# ADR-0001 — Baseline POC architecture
Status: Proposed
Date: 2026-12-27

| Decision | Alternatives | Rationale / tradeoff | Revisit |
|---|---|---|---|
| Workspace monorepo / independent outputs | multi repo | 降低初期協作成本，但共用 lockfile 不等於 runtime 獨立 | 多團隊 release ownership |
| Single Go Workspace BFF | BFF per remote / API gateway only | 認證集中與前端 view aggregation；也可能變瓶頸 | scale / team boundary |
| Server-side Redis sessions | browser OAuth / encrypted cookie | 不把 OAuth token 暴露給 JS；增加 session infra | HA/logout/refresh concurrency |
| Runtime manifest registry | compile-time remotes | 新 module 無 host rebuild；需要 allowlist、contract、rollback | supply-chain & release governance |
| Shared UI source + shared React runtime | share all dependencies | 降低 runtime coupling；需 CSS/React/router 相容測試 | design system release |
| Simulated Chat remote | directly modify Rocket.Chat | 先驗證架構、不是假設 Rocket.Chat 可 federation | integration spike |
| Explicit multi-audience access token for POC | service-specific token / token exchange | 降低初期 Keycloak complexity；擴大 token audience 風險 | formal least privileges / GAM |
| Compose + local HTTPS | immediate K8S | 快速驗證同源安全邊界；不是正式部署證據 | Kubernetes ingress / mesh |

所有選擇需在 Phase 0 確認；版本未驗證。Production security/HA/tenancy/Rocket.Chat 需獨立 ADR。
