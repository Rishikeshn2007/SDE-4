# Week 4 - Workflow Policy Matrix

## Purpose

This document describes the validation, approval, execution, retry,
timeout, and recovery policies enforced by the GMU SDE-4 workflow engine.

## Policy matrix

| Area | Policy | Expected system behavior |
|---|---|---|
| Tool registration | Only registered and executable tools are allowed. | Unknown or unavailable tools are rejected. |
| Input validation | Required arguments must be present and unexpected arguments are rejected. | Invalid tool inputs cause workflow validation to fail. |
| Permission scope | A step must use the exact permission scope defined by its tool specification. | A mismatched scope is rejected. |
| Consequential actions | Consequential steps require explicit approval. | Execution pauses and an approval request is recorded. |
| Approval rejection | Approval must explicitly be granted. | The workflow fails without executing the consequential tool. |
| Approval expiry | Approval requests have a 300-second validity period. | Expired approval is rejected. |
| Duplicate approvals | Multiple matching approval records are not accepted. | The workflow fails before tool execution. |
| Approval identity | A supplied approval ID must match the expected ID. | An incorrect ID is rejected. |
| Retry limit | Retry count must be between 0 and 3. | Invalid retry counts are rejected. |
| Retry safety | Retries are allowed only for idempotent tools. | Retry configuration for a non-idempotent tool is rejected. |
| Execution timeout | The effective timeout is the smaller of the step timeout and tool timeout. | A timeout is recorded and the step may be retried if configured. |
| Dependency handling | Dependencies must exist and must complete before dependent steps run. | Missing, circular, or incomplete dependencies prevent execution. |
| Cancellation | Cancellation is checked before the next tool starts. | The workflow enters the cancelled state. |
| Pause | Pause is checked before the next step starts. | The workflow enters the paused state and saves a checkpoint. |
| Checkpoint recovery | Resume requires a matching plan signature. | Modified plans are rejected during resume. |
| Audit trail | Workflow events are recorded and saved. | Execution and failure decisions can be reviewed. |

## Current registered tools

| Tool | Permission scope | Idempotent | Tool timeout |
|---|---|---|---|
| mock_calculator | safe | Yes | 5 seconds |
| mock_note_preview | safe | Yes | 5 seconds |

These are mock tools used for controlled testing. The current registry
does not establish permission to perform real-world external actions.

## Approval policy

1. A consequential step must receive explicit approval.
2. An absent approval creates an approval request.
3. A rejected, expired, duplicate, or incorrectly identified approval
   prevents tool execution.
4. Approval is checked before the consequential tool is called.

## Failure and recovery policy

1. Validation failures stop execution.
2. Tool errors are recorded in the audit log.
3. A configured retry is attempted only when the tool is idempotent.
4. A timeout is recorded as a step timeout.
5. Completed steps and their results are stored in a checkpoint.
6. Resume checks the saved plan signature before continuing.

## Timeout limitation

A timeout limits how long the workflow waits for a tool result.
Cancelling a future does not guarantee that an already-running Python
thread is terminated. A timed-out operation may continue in the background.

## Evidence

Automated Week 4 tests:

- `tests/test_week4_failure_injection.py`
- `tests/test_week4_replay.py`

Replay fixtures:

- `tests/fixtures/week4_replay/replay_success.json`
- `tests/fixtures/week4_replay/replay_retry_exhaustion.json`
- `tests/fixtures/week4_replay/replay_dependent_step_blocked.json`
