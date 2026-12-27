## ADDED Requirements

### Requirement: Least-privilege token for each API
BFF SHALL call each domain API with a token exchanged for that API's audience and the scope of the requested action, and SHALL NOT send the sign-in token to any domain API.
#### Scenario: Exchange for one API
- **WHEN** Alice reads her files through the BFF
- **THEN** the Drive API receives a token whose only API audience is `drive-api` and whose only API scope is `drive.read`
- **AND** the token expires no later than the token it was exchanged from
#### Scenario: Token used at another API
- **WHEN** a real token for one API is sent to another API, or a read token is used for a change
- **THEN** the wrong audience gets 401 and the missing scope gets 403
- **AND** no data is changed
#### Scenario: Exchange not allowed
- **WHEN** a client requests an audience or scope it was not given, a user lacks the module role, or another client presents a Workspace token
- **THEN** Keycloak issues no usable token for that API
- **AND** the BFF does not fall back to another token

### Requirement: Isolated exchanged token cache
BFF SHALL keep exchanged tokens on the server, separated by session, audience and scope, and only while their session is valid.
#### Scenario: Cache isolation and cleanup
- **WHEN** different users and APIs are served at the same time and one user then signs out
- **THEN** every request uses the token of its own user, API and scope
- **AND** the cached tokens of the signed-out session are deleted
#### Scenario: Exchange unavailable
- **WHEN** a new exchange is needed and Keycloak does not answer
- **THEN** the BFF returns a bounded 503 and does not call the domain API

### Requirement: Single sign-on across separate sites
Separate sites SHALL share the Keycloak sign-in while each keeps its own client and session.
#### Scenario: Open a separate site
- **WHEN** Alice is signed in to the Workspace and opens the Drive or Task site
- **THEN** she is signed in there without entering her password again
#### Scenario: Separate sessions
- **WHEN** the session cookie of one site is sent to another site
- **THEN** it does not authorize any request
- **AND** each site can get tokens only for its own module
#### Scenario: Sign out of one site
- **WHEN** Alice signs out of one site
- **THEN** that session ends immediately and a new sign-in needs her password
- **AND** her sessions on the other sites stop working within the access token lifetime
