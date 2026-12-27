# Verification matrix
All tests are planned, not executed. Pass requires evidence from actual built artefacts and real test IdP. Negative scenarios should assert response and absence of leaked token/stack trace.

| ID | Phase | Scenario | Expected | Level |
|---|---|---|---|---|
| MF-01 | 1 | built Shell switch chat/drive/task | no document reload; manifest/chunks loaded via network | browser |
| MF-02 | 1/4 | rebuild drive only | new version appears after reload; host SHA256 unchanged | deploy |
| MF-03 | 1 | drive asset unavailable | shell/sidebar usable; chat/task reachable, retry state | browser |
| MF-04 | 1 | direct /drive, refresh/back-forward | correct module and route | E2E |
| MF-05 | 1 | theme, locale, dialog portal from each remote | consistent color/language; no duplicate router/React runtime errors | E2E |
| MF-06 | 1/2/4 | registry entry invalid origin/path/version | rejected safely; no unsafe code fetch | unit/E2E |
| MF-07 | 4 | approved extra module via registry and edge | appears, loads without host build | deploy |
| MF-08 | 1/4 | rollback manifest/asset version | previous module loads; existing chunk still available | deploy |
| UX-01 | 1 | create/update/delete items in each module | item appears with expected state; dashboard count updates | E2E |
| UX-02 | 1 | invalid message/file/task input | validation error; no mutation request sent | E2E |
| UX-03 | 1 | one domain API unavailable | explicit unavailable state, others usable, retry recovers | E2E |
| UX-04 | 1 | 375 px wide screen | menu usable; no sideways page scroll | E2E |
| API-01 | 2 | CRUD happy/invalid payload/missing item | 2xx/400/404; consistent envelope | Go/E2E |
| API-02 | 2 | upstream unavailable/slow | 502/504 in bounded time; request ID | integration |
| API-03 | 2 | dashboard partial failure | authorized healthy section remains; unavailable status | integration |
| API-04 | 2/3 | user-supplied proxy target/forged identity headers | denied/stripped; no arbitrary upstream | integration |
| AUTH-01 | 3 | Alice logs in once then switches modules | valid session; no extra login | real IdP E2E |
| AUTH-02 | 3 | Bob opens drive route/API | absent in nav; direct API 403 | real IdP E2E |
| AUTH-03 | 3 | anonymous protected API | 401, no redirect HTML in API | integration |
| AUTH-04 | 3 | replay callback, state/nonce/PKCE mismatch | reject auth, no session | integration |
| AUTH-05 | 3 | inspect HTML/network/storage/cookie/logs | OAuth token absent; secure cookie flags; no secrets | E2E/manual |
| AUTH-06 | 3 | expired access token; concurrent requests | single refresh rotation; requests succeed | integration |
| AUTH-07 | 3 | invalid refresh / expired absolute session | cookie/session invalidated; 401 | integration |
| AUTH-08 | 3 | logout, replay old cookie | Redis deletion, 401; separately test IdP session | E2E |
| AUTH-09 | 3 | mutation with missing/wrong CSRF or Origin | 403, data unchanged | integration |
| AUTH-10 | 3 | wrong iss/aud/signature/expired token/ID token | 401 from resource server | integration |
| AUTH-11 | 3 | valid user accesses another's resource | 404; no data disclosure | integration |
| AUTH-12 | 3 | forged redirect returnTo, route traversal | rejects external/malformed targets | integration |
| AUTH-13 | 5 | read and change data through the BFF | each API gets only its own audience and the scope of the action; expiry not extended | real IdP integration |
| AUTH-14 | 5 | real token sent to another API; read token used for a change | 401 / 403; data unchanged | real IdP integration |
| AUTH-15 | 5 | exchange for unassigned audience/scope, missing role, foreign client | no usable token; no fallback | real IdP integration |
| AUTH-16 | 5 | two users and APIs in parallel, then sign-out | cached tokens never mixed; deleted at sign-out | integration |
| AUTH-17 | 5 | signed in to Workspace, open Drive and Task sites | no password prompt; own client and session | real IdP E2E |
| AUTH-18 | 5 | cookie of one site sent to another; Drive site asks for Task token | 401; exchange rejected | real IdP integration |
| AUTH-19 | 5 | sign out of one site | session ends at once; other sites end within access token lifetime; time recorded | real IdP E2E |
| OPS-01 | 4 | clean Compose launch | healthy services, usable login, no real secrets | smoke |
| OPS-02 | 4 | Redis outage with protected API | fail closed, bounded error; no auth bypass | integration |
| OPS-03 | 4 | real IdP unavailable when refresh needed | no expired token forwarded, controlled failure | integration |
| OPS-04 | 5 | measure relay, cached and uncached exchange, sign-in | complete report without errors; no speed threshold | measurement |
| OPS-05 | 5 | real IdP unavailable when exchange needed | bounded 503; domain API not called | integration |

## Demo flow (約 10–15 min)
1. 啟動 clean Compose；顯示 health 與 Shell 首頁。
2. Alice 由 Keycloak 登入一次；切換三個 remote，展示 module network request，新增訊息/檔案 metadata/任務。
3. 切換 Dark mode / zh-TW、English，直接 deep link/reload。
4. 顯示 BFF /api 及 request id，devtools 中無 OAuth token；不要在錄影顯示 cookie 原值。
5. 用 Bob 登入，Drive 不顯示；直接 request drive API 應 403，驗證 cross-user ownership。
6. 顯示 drive 新版本，停止 drive static service 後切換 chat/task；恢復並 rollback，host artifact hash unchanged。
7. 展示 session refresh、logout、old session 失效及 CSRF negative test。IdP logout 與 local logout 各有記錄。
8. 展示新 module 透過 registry/edge route 進入 navigation（無 host rebuild）。

## Evidence format
docs/verification/phase-N.md：日期、環境、版本/commit、test ID、command、expected、actual、PASS/FAIL/NOT RUN、sanitized artifact/log/screenshot、known issues。Unit/mock 不能替代真實整合；任何必需項 FAIL/NOT RUN 就是 gate 未通過。
