# Workspace POC Starter Kit v1.6
文件日期：2026-12-27 ｜ 狀態：Phase 5 已完成並由使用者同意結案：每個 API 專用 token、獨立網站 SSO 與效能量測

目標：以 React 19、TypeScript、Vite、shadcn/ui、Go BFF、Keycloak 驗證企業 Workspace 的 Micro Frontend、集中認證與獨立部署。各階段完成狀態見 docs/verification/。

## Quick start
1. 將本資料夾內所有檔案（含 openspec/）複製到空白 Git repository 根目錄。
2. 閱讀 POC_SPEC.md、ARCHITECTURE.md、SECURITY.md，確認選型與驗收範圍。
3. 在 repo 根目錄啟動 Codex、Claude Code 或 OpenCode，貼上 START_AI_AGENT.md 的啟動指令。
4. 若環境已有 OpenSpec CLI，先確認版本及原本設定，再依該版本初始化整合；保留預先建立的 change，驗證其格式。不得覆蓋現有規格。
5. 先完成 Phase 0 review，依 IMPLEMENTATION_PLAN.md 一階段一階段實作；每階段須保留驗證證據。

## 本機執行
需要 Node 24、Go 1.27、Docker Desktop 與 Microsoft Edge（E2E 使用）。資料只存在記憶體，重新啟動會還原。
```bash
corepack pnpm install --frozen-lockfile
corepack pnpm build
corepack pnpm release:local   # 內容變更但版本相同時會拒絕；示範環境可加 --clean
corepack pnpm start:local     # http://127.0.0.1:8088
corepack pnpm gate            # 完整驗收
```
以容器執行（真實 Keycloak 登入）。第一次需要安裝 [mkcert](https://github.com/FiloSottile/mkcert)、執行 `mkcert -install`，並在 hosts 檔加入 `127.0.0.1 workspace.test auth.test drive.test task.test`：
```bash
node tools/setup-local.mjs    # 產生 infra/.env 與 HTTPS 憑證，不會進入 Git
docker compose -f infra/docker-compose.yml up --build --detach --wait
docker compose -f infra/docker-compose.yml down
```
開啟 https://workspace.test。測試使用者是 alice、bob、carol，密碼是 `infra/.env` 的 `DEMO_PASSWORD`。443 port 被占用時，在 `infra/.env` 設定 `WORKSPACE_PORT=8443`。

`start:local` 使用模擬身分，只供前端開發與測試；cookie `workspace_mock_user` 可設為 `bob` 或 `carol`。

## 文件索引
| 檔案 | 用途 |
|---|---|
| AGENTS.md | Coding Agent 工作規範 |
| CLAUDE.md | Claude Code 入口，引用 AGENTS.md |
| START_AI_AGENT.md | 通用啟動、階段 Review 與跨工具交接 Prompt |
| START_CODEX.md | 舊 Codex 啟動檔相容入口 |
| CHANGELOG.md | 版本變更紀錄 |
| ARCHITECTURE.md | 系統架構、部署與資料流 |
| TECH_STACK.md | 技術選型、版本策略 |
| POC_SPEC.md | 範圍、畫面、角色與驗收 |
| MODULE_CONTRACT.md | Host/Remote、Registry、SDK 契約 |
| SECURITY.md | OIDC、Session、Token、授權與威脅 |
| IMPLEMENTATION_PLAN.md | Phase 0–4 與驗證門檻 |
| API_CONTRACT.md | API 契約、錯誤碼 |
| TEST_PLAN.md | 測試矩陣及 demo 劇本 |
| docs/adr/ | 設計決策與替代方案 |
| docs/RUNBOOK.md | 啟動、發布與還原、加入模組、疑難排解 |
| infra/ | Nginx、Compose 與模組 registry |
| harness/ | 驗收指令、架構規則測試、規格與測試的追溯表 |
| docs/verification/ | 各階段報告與自動產生的證據 |
| openspec/specs/ | 正式規格（四個 capability） |
| openspec/changes/archive/ | 已完成的 change，保留 proposal、design 與 tasks |

規格以 `openspec/specs/` 作為行為基準；其他根目錄文件提供設計與補充驗收細節。若有衝突，先提出差異並更新文件，不自行猜測。新的行為變更先建立 OpenSpec change，待證據通過且使用者同意後才 archive。

## POC 與正式環境差異
採自建模擬 Chat 而非 Rocket.Chat；用測試 realm、測試資料與單一 BFF。不得連公司正式服務、匯入正式憑證或個資。Rocket.Chat、GAM、SPIFFE/SPIRE、K8S/Argo CD 為後續研究。
