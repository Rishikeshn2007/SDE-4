# Adding a Safe Tool

## Purpose

This guide explains how to add a tool to the SDE-4 workflow engine
using the existing registry, validation, and execution design.

The current implementation uses mock tools for controlled testing.
Adding a tool to this project does not automatically authorize access
to external services or real-world actions.

## 1. Implement the tool

Add a Python function in `workflow/mock_tools.py`.

The function should:
- Accept one dictionary named `inputs`.
- Validate the type and values of its inputs.
- Reject invalid input with a clear exception.
- Return a predictable result.
- Avoid hidden side effects.

Example:

```python
def mock_text_length(inputs):
    text = inputs.get("text")

    if not isinstance(text, str):
        raise ValueError("text must be a string")

    return {
        "tool": "mock_text_length",
        "length": len(text),
        "mode": "mock",
    }
```

## 2. Register the implementation

Add the function to `MOCK_TOOLS` in `workflow/mock_tools.py`:

```python
MOCK_TOOLS = {
    "mock_calculator": mock_calculator,
    "mock_note_preview": mock_note_preview,
    "mock_text_length": mock_text_length,
}
```

The executor uses this mapping to locate executable tools.

## 3. Add the tool specification

In `workflow/registry.py`, import or reference the tool through
`MOCK_TOOLS`, then add a matching `ToolSpec` to `TOOL_REGISTRY`.

Example:

```python
"mock_text_length": ToolSpec(
    name="mock_text_length",
    required_arguments=("text",),
    allowed_arguments=("text",),
    permission_scope="safe",
    idempotent=True,
    timeout_seconds=5.0,
),
```

Keep the name identical in both registries.

The specification defines:
- Required arguments.
- Allowed arguments.
- Permission scope.
- Whether the operation is idempotent.
- Tool timeout.
- Whether the operation is consequential.

## 4. Understand validation

`validate_tool_call` in `workflow/registry.py` checks that:

1. The tool name is registered.
2. The tool has an executable implementation.
3. Inputs are a dictionary.
4. Required arguments are present.
5. Unexpected arguments are rejected.
6. The step permission scope matches the tool specification.

Do not bypass these checks.

## 5. Apply approval and retry rules

The workflow executor requires explicit approval for steps marked
as consequential.

For consequential tools:
- Require explicit approval.
- Reject missing or rejected approvals.
- Respect approval expiry and identity validation.
- Do not execute after approval rejection.

Retries are allowed only for idempotent tools. Set the idempotency
property accurately; do not mark an operation idempotent merely
to enable retries.

## 6. Add tests

Create tests for:
- Valid input and expected output.
- Missing required arguments.
- Unexpected arguments.
- Invalid input types.
- Unknown tool names.
- Incorrect permission scopes.
- Approval behavior for consequential operations.
- Retry behavior where applicable.

Use mocks and isolated test data. Do not call real external services
from unit tests.

## 7. Run verification

From the repository root in PowerShell:

```powershell
python -m pytest -v
```

Run the Week 4 tests separately:

```powershell
python -m pytest tests/test_week4_failure_injection.py -v
python -m pytest tests/test_week4_replay.py -v
```

## 8. Security checklist

Before proposing a tool for review:

- [ ] Validate all inputs.
- [ ] Register the implementation and ToolSpec.
- [ ] Use the least permission scope required.
- [ ] Require approval for consequential operations.
- [ ] Set realistic timeout values.
- [ ] Allow retries only for idempotent operations.
- [ ] Record and review audit events.
- [ ] Add automated tests.
- [ ] Keep credentials and secrets out of source code and logs.
- [ ] Never treat a mock tool as authorization for a real action.

## Current project limitation

The current `MOCK_TOOLS` registry contains
`mock_calculator` and `mock_note_preview`.
Both are mock implementations with the `safe` permission scope.

A real external integration requires a separately reviewed
implementation, appropriate access controls, and tests.
