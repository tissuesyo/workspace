# workspace-auth Specification

## Purpose

Define sign-in through Keycloak, server-side sessions and tokens, and the permission checks in the BFF and in each domain API.

## Requirements

### Requirement: Central session and SSO
Workspace SHALL authenticate through Keycloak via BFF and keep OAuth tokens server-side.
#### Scenario: Successful login
- **WHEN** Alice successfully authenticates through valid OIDC flow
- **THEN** she receives an opaque secure HttpOnly session cookie and can switch authorized modules without another login
- **AND** browser application cannot retrieve OAuth tokens
#### Scenario: Invalid login transaction
- **WHEN** callback state, nonce, PKCE or transaction validity fails
- **THEN** no valid session is created

### Requirement: Server-side session lifecycle
BFF SHALL enforce expiry, token refresh and logout without exposing tokens.
#### Scenario: Concurrent refresh
- **WHEN** several requests have an expired access token but valid refresh token/session
- **THEN** refresh rotation is coordinated and requests use the updated token
#### Scenario: Refresh invalid
- **WHEN** refresh is invalid or absolute session expires
- **THEN** old session is unusable and protected API returns 401
#### Scenario: Logout
- **WHEN** user logs out
- **THEN** session is invalidated, cookie expired and old cookie no longer authorizes API calls

### Requirement: Defense-in-depth authorization
Workspace SHALL filter module availability and enforce permissions at BFF and resource API.
#### Scenario: Forbidden module
- **WHEN** Bob without drive permission requests drive API
- **THEN** API returns 403 and Drive is absent from his registry
#### Scenario: Invalid token or foreign resource
- **WHEN** a resource server gets a wrong audience, invalid, expired or ID token
- **THEN** it rejects authentication
- **AND** valid users cannot retrieve another user's private item

### Requirement: Request integrity and dependency failure
BFF SHALL protect state changes against CSRF and fail closed for invalid session dependencies.
#### Scenario: CSRF attempt
- **WHEN** a mutation arrives without required session-bound CSRF token or allowed Origin
- **THEN** it returns 403 without a state change
#### Scenario: Session store failure
- **WHEN** BFF cannot validate a session because the store is unavailable
- **THEN** protected calls fail closed with controlled error rather than bypassing authentication
