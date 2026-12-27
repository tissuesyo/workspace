# Changelog

## v1.6 — 2026-12-28
- 完成 Phase 5：每個 API 專用的 token 與 scope、獨立網站 SSO、延遲與 Keycloak 負載量測。詳見 docs/adr/0006-phase-5-decisions.md 與 docs/verification/sso-comparison.md。
- 修正：BFF 與 domain API 每次驗證 token 都會重新下載簽章金鑰，改為共用。
- 修正：相同原始碼重新建置模組時，manifest 的順序可能不同，造成容器拒絕啟動。
- 修正：Keycloak 尚未就緒時健康檢查就回報 healthy，電腦忙碌時其他服務可能因此啟動失敗。
- 升級時需重新執行 `node tools/setup-local.mjs`（新增兩個 secret 與憑證網域），並重建 Keycloak 容器。

## v1.5 — 2026-12-28
- 完成 Phase 4：容器內的模組版本發布與還原、行事曆範例模組、服務中斷測試與操作手冊。詳見 docs/adr/0005-phase-4-decisions.md 與 docs/RUNBOOK.md。
- 使用者同意結案。OpenSpec change 已 archive，正式規格在 openspec/specs/。

## v1.4 — 2026-12-27
- 完成 Phase 3：Keycloak 登入、Redis session、token refresh、登出、domain API 驗證與本機 HTTPS。詳見 docs/adr/0004-phase-3-decisions.md。
- Compose 移除模擬登入，改用測試 Keycloak。

## v1.3 — 2026-12-27
- 完成 Phase 2：Go domain API、BFF、Nginx、Dockerfile 與 Compose。詳見 docs/adr/0003-phase-2-decisions.md。
- 本機 stack 改用真實 Go 服務，移除模擬 API。gate 新增 Go 檢查與容器測試。

## v1.2 — 2026-12-27
- 依 Phase 0 審查修正規格：registry 提供雙語名稱與版本化 entry、登出流程、下游 401 處理、測試使用者 carol。詳見 docs/adr/0002-phase-1-decisions.md。
- 新增 harness：單一 gate 指令、架構規則、規格追溯、自動證據。
- 完成 Phase 1 前端：Shell、Chat、Drive、Task。

## v1.1 — 2026-12-27
- 新增 CLAUDE.md，引用共用 AGENTS.md。
- 新增 START_AI_AGENT.md：通用啟動指令、分階段執行、Review、跨工具交接。
- 保留 START_CODEX.md 相容入口。
- 更新 README、AGENTS 與 TECH_STACK 文件索引及工具指引。
- 原本 architecture、module/API contracts、security、POC scope、phase plan、test matrix、OpenSpec requirements 保持原樣。

未進行應用程式開發，尚未實際執行 Coding Agent、OpenSpec 或 POC 相容性測試。

## v1.0 — 2026-12-27
建立 Workspace POC 設計、規格、驗收與 OpenSpec change。