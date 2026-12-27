# 技術選型
前端版本已由 Phase 1 驗證並固定在 `pnpm-workspace.yaml` 的 catalog 與 lockfile；後端與基礎設施版本仍待 Phase 2、3 驗證。

| Layer | Target | 說明 |
|---|---|---|
| Frontend | React 19 + TypeScript strict | Host/Remote 使用相容範圍、同一 React runtime |
| Build | Vite + @module-federation/vite | 以 manifest/官方 runtime 載入獨立 build |
| UI | shadcn/ui + Tailwind CSS + Lucide | pnpm packages/ui；統一 theme tokens |
| Router | React Router | Host root router，remote relative routes |
| State | TanStack Query / Zustand (optional) | query cache scope per domain；不跨域 store |
| i18n | i18next | zh-TW / en，模組 namespace |
| Package | pnpm workspace | packageManager 欄位與 lockfile 固定 |
| Testing | Vitest + Testing Library / Playwright | build output smoke + 實際瀏覽器驗證 |
| Backend | Go stable supported release + Chi | Go modules、go.sum；標準 net/http |
| Proxy | net/http/httputil ReverseProxy | Rewrite、固定 allowlist upstream、timeout |
| OIDC | coreos/go-oidc/v3 + golang.org/x/oauth2 | 驗證 ID token、state/nonce/PKCE；官方 metadata |
| Store | Redis | server-side session，TTL、原子 refresh lock |
| Data | In-memory domain fixtures | 重啟清空；不應拿來當正式資料層 |
| Infra | Nginx + Docker Compose | 本機 HTTPS、同一 origin；公開 Keycloak 測試登入 origin |
| Observability | slog + request ID | 無敏感值；Phase 4 health/readiness |
| Tooling | OpenSpec + AGENTS.md | Codex / Claude Code / OpenCode；以 repo 文件為準 |

版本檢查：Node LTS 與 Vite engines、React/React DOM/JSX runtime singleton sharing、federation runtime entry/manifest URL、CSS chunk/publicPath、Tailwind workspace source scanning、Go versions、Keycloak OIDC discovery issuer、Redis compatibility、Compose healthchecks。若不相容先提出版本調整，不自行換成其他框架。

官方參考（實作時再核對版本）：
- https://module-federation.io/integrations/build-tool/vite
- https://ui.shadcn.com/docs/monorepo
- https://ui.shadcn.com/docs/installation/vite
- https://pkg.go.dev/net/http/httputil
- https://www.keycloak.org/docs/latest/server_admin/
- https://datatracker.ietf.org/doc/rfc10017/
- https://github.com/Fission-AI/OpenSpec/blob/main/docs/getting-started.md

AI Coding Agent 文件參考：
- https://code.claude.com/docs/en/memory
- https://opencode.ai/docs/instructions
- https://developers.openai.com/codex/guides/agents-md
