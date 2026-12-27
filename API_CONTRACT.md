# API contract v1
所有瀏覽器 API 經 Workspace origin。JSON UTF-8；request ID response header X-Request-ID；mutation 需 CSRF header。ID 由服務產生；fixture 不含公司資料。

| Method | Path | Success | Access |
|---|---|---|---|
| GET | /auth/login?returnTo=/drive | 302 | anonymous; internal allowlisted return path |
| GET | /auth/callback | 302 | valid one-time transaction |
| POST | /auth/logout | 200 | authenticated + CSRF |
| GET | /api/me | 200 | session |
| GET | /api/workspace/modules | 200 | session; filtered |
| GET | /api/workspace/dashboard | 200 | session; filtered sections |
| GET | /api/chat/messages | 200 | chat |
| POST | /api/chat/messages | 201 | chat |
| GET | /api/drive/files | 200 | drive + ownership |
| POST | /api/drive/files | 201 | drive |
| DELETE | /api/drive/files/:id | 204 | drive + ownership |
| GET | /api/task/tasks | 200 | task + ownership |
| POST | /api/task/tasks | 201 | task |
| PATCH | /api/task/tasks/:id | 200 | task + ownership |
| GET | /healthz /readyz | 200/503 | infra network; no sensitive contents |

/api/me sample: {"id":"alice-sub","displayName":"Alice","roles":["chat","drive","task"],"csrfToken":"<opaque>"}.
CSRF token is not OAuth token. /api/me Cache-Control: no-store; keep CSRF in runtime memory, bind to session.
Domain data:
- Message { id, text, authorDisplayName, createdAt }; POST {text: 1..1000 chars}; shared demo room.
- File {id, name, sizeBytes, createdAt}; POST {name:1..128 chars,sizeBytes:0..10485760}; metadata only.
- Task {id,title,status,createdAt}; POST {title:1..200 chars}; PATCH {status:"todo"|"doing"|"done"}.
- Lists use {"items":[...]}; small fixture bounded to 100 items; input reject unknown fields, invalid JSON, oversize body (default 32KiB).
- All timestamps RFC3339 UTC; no trust in client owner/role fields. Resource access against sub; foreign resource id returns 404 to avoid enumeration.

Dashboard: parallel calls only to authorized domains within bounded deadline; return {"sections":{"chat":{"status":"ok","count":2},"task":{"status":"unavailable"}}}; omit unauthorized section. 已授權的 domain 全部失敗時仍回 200，並逐區標示 unavailable；503 只用於 BFF 自身必要依賴（如 session store）失敗。 BFF upstream failure 502/504 for direct request; dashboard partial 200 with explicit section failure. Dependency-wide unavailable → 503.

Error envelope:
```json
{"error":{"code":"FORBIDDEN","message":"Access denied","requestId":"req-example"}}
```
400 INVALID_REQUEST; 401 AUTH_REQUIRED; 403 FORBIDDEN/CSRF_FAILED; 404 NOT_FOUND; 409 CONFLICT; 413 PAYLOAD_TOO_LARGE; 429 RATE_LIMITED; 502 UPSTREAM_ERROR; 503 UNAVAILABLE; 504 UPSTREAM_TIMEOUT. Never leak internal exception, token or upstream addresses. BFF 只在自身 session、refresh 或 Keycloak session 失效時回 401。Keycloak 拒絕為該 API 換取 token 時回 403，沒有回應時回 503，兩者都不呼叫 domain API。BFF 已附上有效 token 而 domain API 仍回 401，代表設定錯誤：記錄後回 502 UPSTREAM_ERROR，不清除 session。401 clears invalid session in BFF; UI shows login action (not an endless redirect). Domain API never trusts caller-supplied User headers. Rate limits and timeouts require explicit config；POC 至少限制 `/auth/login` 與 `/auth/callback`。Edge 不對外提供 `/healthz`、`/readyz`。

Logout: delete local session, expire cookie, perform Keycloak RP-initiated logout via controlled browser navigation when configured; callback returns safe redirect. Local logout MUST succeed even if IdP logout fails; UI differentiate local vs IdP logout. POST returns {"localLoggedOut":true,"logoutUrl":null} or an approved IdP logout navigation URL. The host navigates only to the configured logout endpoint; do not return raw tokens. Phase 0 決定：先刪除本地 session 並撤銷 refresh token，再導向 Keycloak end-session endpoint，只帶 `client_id` 與 `post_logout_redirect_uri`，不帶 `id_token_hint`；使用者可能看到 Keycloak 確認頁。 Avoid putting refresh/access tokens into logout URL; IdP logout uses approved mechanism. Prefer server-side revocation where supported; clarify already-issued access tokens may remain valid until expiration.
