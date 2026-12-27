# workspace-shell Specification

## Purpose

Define the Shell that users work in: navigation between modules, deep links, shared settings and the basic work in each module.

## Requirements

### Requirement: Unified Workspace navigation
Workspace SHALL expose authorized modules within a single shell with shared header, navigation and consistent route history.
#### Scenario: Switch between modules
- **WHEN** an authorized user navigates from chat to drive
- **THEN** drive replaces content without a full document reload
- **AND** shell navigation and session remain available
#### Scenario: Deep link
- **WHEN** an authorized user reloads /drive
- **THEN** drive is restored within shell

### Requirement: Shared user experience
Workspace SHALL provide consistent supported theme and locale across all loaded modules.
#### Scenario: Change settings
- **WHEN** user switches dark mode or zh-TW/en
- **THEN** the shell and active module reflect the same setting

### Requirement: Minimal domain interactions
Workspace SHALL support mock message creation, file metadata list/add/delete, and task creation/status change with loading, empty and error states.
#### Scenario: Create task
- **WHEN** an authorized user creates a valid task
- **THEN** it appears in the task list with initial todo status
#### Scenario: Invalid input
- **WHEN** user submits an invalid domain item
- **THEN** a validation error is displayed and no item is created
