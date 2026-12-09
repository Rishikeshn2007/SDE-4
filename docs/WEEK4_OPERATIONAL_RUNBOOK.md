# Week 4 - Operational Runbook

## Purpose
Instructions for validating, operating, troubleshooting, and recovering the SDE-4 workflow engine.

## Environment
- Windows
- PowerShell
- Python 3.15
- pytest
- Workflow source: workflow/
- Tests: tests/
- Audit logs: audit_logs/
- Checkpoints: checkpoints/

## Prepare environment
Run from the project root:

    $env:PYTHONPATH = Join-Path (Get-Location) "src"

## Run failure-injection tests

    py -3.15 -m pytest tests/test_week4_failure_injection.py -v

## Run replay tests

    py -3.15 -m pytest tests/test_week4_replay.py -v

## Run all tests

    $env:PYTHONPATH = Join-Path (Get-Location) "src"
    py -3.15 -m pytest -q

## Inspect audit logs

    Get-ChildItem audit_logs -File
    Get-Content audit_logs/retry.json

Audit events include step_error, step_succeeded, and workflow_succeeded.

## Inspect checkpoints

    Get-ChildItem checkpoints -File
    Get-Content checkpoints/retry.json

Checkpoints contain completed steps, results, workflow state, idempotency keys, audit events, and plan signature.

## Recovery
Resume only when a compatible checkpoint exists. The plan ID and plan signature must match. Run Python examples through a Python script or Python interpreter, not directly as PowerShell commands.

## Troubleshooting
- Import error for sde4_stt: set PYTHONPATH to the src directory.
- pytest unavailable: check Python and pytest installation.
- Workflow failure: inspect its audit log and checkpoint.
- Resume rejected: verify plan ID and plan signature.
- Timeout: an already-running Python worker thread may continue after timeout.

## Operational safety
- Use registered tools only.
- Validate inputs and permission scopes.
- Require approval for consequential steps.
- Retry only idempotent operations.
- Review audit logs after failures.
- Mock tools do not authorize real-world external actions.

## Week 4 deliverables
- Failure-injection tests: tests/test_week4_failure_injection.py
- Replay tests: tests/test_week4_replay.py
- Replay fixtures: tests/fixtures/week4_replay/
- Policy matrix: docs/WEEK4_POLICY_MATRIX.md
- Operational runbook: docs/WEEK4_OPERATIONAL_RUNBOOK.md

## Final verification
Run the complete pytest suite and record the actual result in the project evidence report.
