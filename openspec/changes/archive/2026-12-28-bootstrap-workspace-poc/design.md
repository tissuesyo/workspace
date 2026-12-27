# Design
## Context
Greenfield POC; behavior contract lives in this change's specs. Root docs describe detailed design.
## Goals / Non-goals
Runtime independently deployed remotes, same-origin BFF, real SSO and fail-closed auth. Exclude enterprise production systems, real file contents/realtime chat, K8S, HA.
## Decisions
- pnpm monorepo with independent frontend builds and Dockerfiles; React19/Vite federation plugin validated by spike.
- Registry from BFF, trusted manifest/chunk sources and versioned compatible contracts; host root router, props SDK. See MODULE_CONTRACT.md.
- Go BFF handles session/OAuth, deterministic proxy and dashboard; domain APIs enforce resource auth. See API_CONTRACT.md.
- Keycloak confidential client, auth code + PKCE/state/nonce, Redis opaque cookie session and CSRF, explicit JWT audience. See SECURITY.md.
## Risks and mitigation
Federation dependency conflict→lock versions, production build tests; CSS bleed→shared tokens and route/portal E2E; remote code trust→approved artifacts, CSP and registry; refresh rotation→atomic per-session control; proxy SSRF→fixed mapping; centralized BFF risk→timeouts/partial aggregation.
## Migration / Rollback
No legacy system migration. Deploy independently with retained immutable chunks and switch registry/manifest back. For auth/config changes clear affected POC sessions if needed. Archive only after acceptance.
## Open questions
Version matrix, Keycloak issuer/TLS routing and logout details; Phase 0 decides. Formal per-service token exchange and Rocket.Chat integration are follow-up research.
