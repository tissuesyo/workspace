# bff-api Specification

## Purpose

Define how the browser reaches domain data through the BFF: fixed routes, a stable error format, bounded failures and a dashboard that survives a partial outage.

## Requirements

### Requirement: Unified API origin
Workspace browser SHALL call domain APIs through same-origin BFF, with predetermined upstream routes and bounded timeouts.
#### Scenario: Valid domain request
- **WHEN** an authenticated authorized user requests task data
- **THEN** BFF forwards to the configured task API and returns JSON
#### Scenario: Unavailable upstream
- **WHEN** a configured upstream times out
- **THEN** BFF returns a bounded standardized error without leaking internal details
#### Scenario: Arbitrary target
- **WHEN** client supplies an unapproved proxy target or forged identity headers
- **THEN** it cannot route to an arbitrary service or impersonate another user

### Requirement: Partial dashboard aggregation
Dashboard SHALL return available authorized domain sections independently.
#### Scenario: Partial outage
- **WHEN** one authorized domain is unavailable while another succeeds
- **THEN** healthy data remains available with an explicit unavailable section
- **AND** unauthorized sections are not returned

### Requirement: Resource validation
Domain service SHALL validate mutations and protect stored resources according to API contract.
#### Scenario: Invalid mutation
- **WHEN** a request has invalid payload
- **THEN** the service rejects it without changing data
