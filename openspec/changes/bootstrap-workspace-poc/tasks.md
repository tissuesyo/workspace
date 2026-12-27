# Tasks (all planned)
## 0. Review
- [x] 0.1 Validate tooling/version matrix, ADR, OpenSpec format and phase-0 evidence.
## 1. Federation
- [x] 1.0 Harness: `pnpm gate`, architecture rules with negative tests, spec-to-test traceability, generated evidence.
- [x] 1.1 pnpm/shared packages/scaffold and build compatibility spike.
- [x] 1.2 Shell/remote routing, UI, theme/i18n and fixture domain screens.
- [x] 1.3 Runtime registry/contract, error boundary and independent production build proof (MF-01–05).
- [x] 1.4 phase-1 verification gate.
## 2. BFF
- [x] 2.1 Go domain APIs and tests; reuse contract fixtures from packages/contracts.
- [x] 2.2 BFF proxy, registry, dashboard, error/timeout handling.
- [x] 2.3 Dockerfiles, Nginx routing and frontend API integration; isolated mock development only.
- [x] 2.4 API-01–04, MF-06 and phase-2 gate.
## 3. SSO
- [x] 3.1 Test Keycloak/Redis/local TLS and realm audiences.
- [x] 3.2 OIDC transaction, cookie session, refresh and logout.
- [x] 3.3 CSRF, role / ownership and domain token validation.
- [x] 3.4 AUTH-01–12 real integration and phase-3 gate; no mock bypass in full profile.
## 4. Delivery
- [x] 4.1 Compose, health, runbook, environment config, clean startup.
- [x] 4.2 MF-02, MF-07–08, OPS-01–03 and regression E2E.
- [ ] 4.3 Final evidence, known limits, demo and user approval for archive.
