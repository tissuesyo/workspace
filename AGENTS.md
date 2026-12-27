# Agent Instructions
適用整個 repository；在子目錄有額外指引時一併遵守。

## 多工具共用規範
- 本檔是 Codex、Claude Code、OpenCode 的 Single Source of Truth；CLAUDE.md 只維護工具入口，不複製本檔的規範。START_CODEX.md 為相容入口。
- 跨工具交接前檢查 repo 狀態、OpenSpec tasks 與 verification reports，驗證前一階段證據；未通過 gate 不可逕自進下一階段。
- 記憶、技能與舊對話可輔助，但不能覆蓋規格、security 要求以及使用者授權。不把機密或個資寫進 Agent memory。

## 工作順序
- 先讀 README.md、START_AI_AGENT.md 所列文件、OpenSpec change。確認 git status、現有設定、工具版本及可用網路。
- 只做使用者授權的 phase。Phase 0 不生成應用程式；輸出相容性矩陣、風險、待確認決策及實作順序。
- 不假定最新套件相容。針對 Federation/Vite/React 先以最小 build spike 驗證，再固定版本、提交 lockfile；不得以未驗證的範例 API 宣稱成功。
- 實作前檢查 OpenSpec CLI 版本與 schema；若未安裝，說明安裝方式並請使用者確認，仍可依 Markdown 進行規格審查。
- 每項 task 完成須執行對應測試、記錄命令/結果/限制；未實際執行的檢查標為 NOT RUN。不要以 mock test 冒充真實 federation 或 SSO 驗收。
- 所有規格改動須有理由，記錄 ADR 或更新 change；不無聲改需求。
- 每 phase 更新 tasks checklist 與 docs/verification/phase-N.md，回報變更、證據、風險、下一階段；不得自行 archive 尚未驗證的 change。

## Frontend
- React + TS strict；feature-based directory；共享 package 只放跨模組能力。
- Shell 管理 root router、session、theme、locale；Remote 只暴露業務入口，不能建立第二個 BrowserRouter。
- Host 與 Remote 必須各自 build/容器化，不得使用 workspace source import 假裝 federation。
- TanStack Query 管 server state；Zustand 僅必要本地狀態；不跨 remote 共用 store。
- shadcn primitives 放 packages/ui；Tailwind theme tokens、CSS layer 與掃描路徑明確；portal/暗色模式/樣式順序須測試。
- 不用任何真實服務商標、正式 UI 或公司資料作為假資料。

## Backend
- Go net/http + Chi（待相容性驗證）；handler/service/client/store 分層；context deadline、結構化 log、穩定 error envelope。
- 所有 API 依 API_CONTRACT.md，權限檢查在 domain API，不只前端；拒絕不可信 token 及 client-supplied identity headers。
- 不把 token、secret、cookie、authorization code 或敏感內容寫進 log、前端 bundle、localStorage、Git。
- POC 亦採 fail closed；不可保留能在正式設定誤開的假登入、skip TLS/JWT validation 或任意 proxy URL。

## Quality gate
- lint/typecheck/unit/build；Go test ./...、go vet ./...；有容器時執行 integration 與 Playwright。
- 實際 built remote 由 HTTP 載入；CI 不靠 Vite dev mode 當唯一證據。
- 失敗或缺工具應明確報告並停在 gate，不偽造成功、不放寬安全需求繞過。
