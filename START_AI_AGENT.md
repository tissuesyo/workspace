# Workspace POC — AI Coding Agent 啟動指南 v1.1

> POC 的 Phase 0–4 已於 2026-12-28 完成並結案。以下 Phase 0 Prompt 保留作紀錄；接續工作請先讀 README.md、openspec/specs/ 與 docs/verification/phase-4.md，新的行為變更另建 OpenSpec change。

## 適用工具
- Codex、OpenCode（包含 Claude Model）：由 repository root 的 AGENTS.md 作為共用規範。
- Claude Code：由 CLAUDE.md 引用 AGENTS.md。
- 若工具未自動載入專案指引，請在 Prompt 中明確要求讀取 AGENTS.md。不因切換工具而改變 phase、規格或驗收標準。

## 初次啟動（直接複製以下 Prompt）

你是負責實作 Enterprise Workspace POC 的資深 Full Stack / Platform Engineer。
請先讀此 repository 的 AGENTS.md（如使用 Claude Code，亦讀 CLAUDE.md）、README.md、ARCHITECTURE.md、TECH_STACK.md、POC_SPEC.md、MODULE_CONTRACT.md、API_CONTRACT.md、SECURITY.md、IMPLEMENTATION_PLAN.md、TEST_PLAN.md、docs/adr/0001-poc-decisions.md，以及 openspec/changes/bootstrap-workspace-poc/ 內完整文件。

目前只授權執行 Phase 0：規格審查與實作準備，先不要撰寫完整應用程式。
1. 檢查 repository、可用開發環境、Node/pnpm、Go、Docker/Compose、OpenSpec CLI；不得讀取不相關私人檔案或連正式系統。
2. 依官方文件驗證 React 19、Vite、@module-federation/vite/runtime、shadcn/ui、Tailwind、Go OIDC 與 Keycloak 版本相容性，列出準備固定的版本與仍需 spike 的項目。
3. 檢查架構、API、OIDC/Session/CSRF、Token audience、Module Registry、獨立部署與 OpenSpec delta specs 是否有矛盾。
4. 提供 Phase 1–4 的實作順序、目錄、指令、驗收測試與阻塞風險；不得降低 SECURITY.md 要求。
5. 產出 docs/verification/phase-0.md，列出確認事項與建議修正；對關鍵不確定處向我提問。
6. 先停在 Phase 0 gate，等待我同意後才實作 Phase 1。

若工具或網路不足，以 NOT VERIFIED 記錄，不能假稱已驗證；若 OpenSpec CLI 尚未安裝，提供建議流程，勿覆蓋現有 change。

## 後續階段 Prompt
「依 AGENTS.md 與 IMPLEMENTATION_PLAN.md 執行 Phase 1，僅完成該階段範圍，更新 OpenSpec tasks 與 verification report，執行對應驗收；完成後停在 gate。」
Phase 2、3、4 以相同方式指定。若上一階段未通過，先處理 blocker。

## Review Prompt
「不要新增功能。針對目前 phase 做 architecture/security/code/test review，對照 OpenSpec requirements 和 TEST_PLAN.md，按 Critical/High/Medium/Low 列出缺陷與證據，修正獲准項目後重跑測試。未執行的測試不得算通過。」

## Final Prompt
「執行 Phase 4 end-to-end demo 與文件驗收。在所有必要 gate PASS 後，確認 OpenSpec change 可 archive；列出 POC 限制及正式 Workspace/Rocket.Chat 遷移的待研究項目。」

## 跨工具交接 Prompt
「請先讀 AGENTS.md、README.md、OpenSpec change/tasks.md、docs/verification/ 中最近一次 phase report，並檢查 git status 與目前分支的實際程式碼。不要只沿用前一個 Agent 的摘要。列出已驗證與未驗證項目、未完成工作、規格差異與下一步。僅執行我指定的 phase／review 範圍；接續既有變更，不重做、不覆蓋其他 Agent 的工作。完成後更新 tasks 與 verification report 並停在 gate。」

切換 Agent 前建議先保留或提交目前變更（由使用者決定）；同一 worktree 不同 Agent 不應同時修改相同檔案。平行工作若需要應以獨立 branch/worktree 隔離，合併後重跑 gate。任何 memory、chat summary 或 tool-specific skill 不得取代 repository 的規格與證據。