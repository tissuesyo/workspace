# performance-evidence Specification

## Purpose

Repeatable measurement of request latency and identity provider load, with recorded conditions.

## Requirements

### Requirement: Repeatable performance measurement
The project SHALL provide one command that measures request latency and identity provider load on the container stack and records its conditions.
#### Scenario: Measure the cost of the BFF and token exchange
- **WHEN** the measurement runs against a healthy stack
- **THEN** it reports p50, p95, p99, sample size and errors for relay, cached exchange, uncached exchange and sign-in
- **AND** it reports the time added by the BFF, the number of token requests to Keycloak, the version and the environment
#### Scenario: Incomplete measurement
- **WHEN** a scenario has errors or too few samples
- **THEN** the command fails and does not present the result as valid
