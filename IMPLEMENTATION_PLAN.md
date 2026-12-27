# Implementation plan
各 Phase 由使用者授權；完成 gate 才進下一階段。預估 5–9 工作天，不含企業環境整合。以下命令為目標 scripts，尚未建立。

| Phase | Scope | Gate evidence |
|---|---|---|
| 0 Review | 工具/決策/版本矩陣、OpenSpec 格式 | docs/verification/phase-0.md，無 critical 阻塞或明確待決策 |
| 1 Federation | workspace、UI、三 remotes、runtime registry fixture、獨立 static build | typecheck/lint/test/build；browser network manifest/chunk；host bundle hash before/after |
| 2 BFF | Go services、registry real API、dashboard、mock data、proxy | go test/vet；HTTP tests；same-origin；partial failure；mock auth 隔離 |
| 3 SSO | Keycloak/Redis/HTTPS/OIDC、permissions、session refresh、CSRF | real IdP integration、negative tests、clean network/storage inspection |
| 4 Delivery | Compose、E2E、deployment/rollback、docs | clean start、Playwright、versioned remote redeploy、final verification report |

## Phase 0 — review
- Check Node/pnpm/Go/Docker/OpenSpec versions, network/package registry, ports/hostname, dependency compatibility, official documentation.
- Establish exact version matrix, ADR pending decisions, test evidence plan. Confirm issuer reachable from browser and containers and TLS CA arrangement.
- OpenSpec validate bootstrap-workspace-poc with installed CLI (check help; CLI may vary). Do not archive. No full app code.

## Phase 1 — frontend only
- Scaffold pnpm workspace & shared packages, strict TS/lint/format, scripts, UI design.
- Build spike verify compatible React share, Vite federation runtime & manifest, CSS/runtime routing via production artifacts. Pin versions.
- Implement shell, remote exposures and standalone adapters, dynamic loading with local trusted fixture, theme/locale, home, error and empty/loading.
- Independent build + static servers; verify deep links, runtime loading, rebuild drive only and compare host artifact checksum; stop drive static server, verify chat/task still usable.
- Local fixtures only; no mock SSO represented as production login.

## Phase 2 — backend & BFF
- Implement Go domain services, fixture data, validation, structured errors, tests.
- Implement Go BFF registry, explicit route proxy, deadlines, dashboard aggregation partial results, health checks.
- Nginx same-origin mapping, API contracts, frontends switch from local fixture to BFF.
- Dev-only mock identity adapter isolated by build/profile; full deployment cannot initialize if real authentication config missing. No real credentials or bypass in production profile.
- Verify BFF and APIs with HTTP tests and real remote builds; phase-2 access policy tests are not substitutes for JWT validation.

## Phase 3 — identity
- Compose test Keycloak realm/config + Redis; confidential client, audiences, roles. Import only test config; secrets from .env ignored by git, example placeholders.
- Implement transaction and cookie handling, OIDC callback validation, token exchange, secure server-side sessions, concurrent refresh, logout and CSRF.
- Domain resource servers validate access tokens and ownership; UI module registry applies roles.
- Validate real login, invalid token/CSRF/ownership, expiry and logout tests; verify no token leaks.
- Remove/disable mock profile from integrated compose. Fail startup if unsafe config.

## Phase 4 — delivery
- Complete Compose health/readiness, instructions & example environment variables; clean clone/start demo.
- Playwright scenarios in TEST_PLAN.md, integration/security tests; include actual manifest/chunk network proof.
- Update drive artifact without host rebuild; register an additional minimal approved module without host rebuild; test remote outage and rollback.
- Docs: runbook, config table, known limitations, evidence, future Rocket.Chat/GAM/K8S research.
- Only mark tasks after pass; archive OpenSpec change only after user approval and all required behavior gates pass.

## Desired commands after implementation
```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
# run in each Go module
go test ./...
go vet ./...
# infra, exact secrets/CA setup in generated runbook
docker compose -f infra/docker-compose.yml up --build -d
pnpm test:e2e
```
During initial setup use pnpm install to create lockfile; later use frozen-lockfile. Record actual commands, exit codes, commit/build hashes and screenshots or sanitized logs. On missing Docker/HTTPS/Keycloak report NOT RUN and do not mark real integration gate PASS.
