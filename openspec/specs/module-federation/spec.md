# module-federation Specification

## Purpose

Define how business modules are built, approved, loaded, updated and rolled back at runtime without rebuilding the Shell.

## Requirements

### Requirement: Independent deployment
Each remote SHALL have an independently deployable build artifact loaded by the host at runtime.
#### Scenario: Update Drive
- **WHEN** Drive is rebuilt and deployed with a compatible manifest
- **THEN** the host loads the new version without a host rebuild
- **AND** the host artifact checksum remains unchanged
#### Scenario: Register module
- **WHEN** an approved compatible module is added via registry and required asset routing
- **THEN** authorized users can navigate to it without a host rebuild
- **AND** its navigation label is shown in the selected locale from registry data

### Requirement: Trusted compatible module registration
Workspace SHALL only load registered approved module entries with compatible contract versions.
#### Scenario: Reject insecure entry
- **WHEN** a module entry has an unapproved origin/path or incompatible contract
- **THEN** it is rejected and no unapproved code is loaded

### Requirement: Recoverable remote load errors
Workspace SHALL handle remote load/render failures in the supported boundary.
#### Scenario: Drive unavailable
- **WHEN** Drive manifest or chunks cannot be loaded
- **THEN** a recoverable error state is shown
- **AND** user can navigate to Chat or Task

### Requirement: Remote rollback
Workspace SHALL support switching to a previous compatible deployed remote version.
#### Scenario: Roll back
- **WHEN** the registry entry points to a previous approved version directory
- **THEN** refreshed host sessions load it without a host rebuild
