"""Safe adapter from reasoning proposals to mock workflow plans."""

from workflow.schemas import WorkflowPlan, WorkflowStep
from workflow.registry import TOOL_REGISTRY


SUPPORTED_ACTIONS = {"create_note"}


def proposal_to_plan(proposal):
    """Convert a supported proposal into a validated mock-only plan."""

    proposal.validate()

    if proposal.status != "pending":
        raise ValueError("Only pending proposals can be converted")

    if not proposal.requires_confirmation:
        raise ValueError("Explicit confirmation must be required")

    if proposal.action_type not in SUPPORTED_ACTIONS:
        raise ValueError("Unsupported proposal action for this adapter")

    step = WorkflowStep(
        step_id="proposal_step",
        tool_name="mock_note_preview",
        inputs={
            "title": "Proposal preview",
            "content": proposal.description,
        },
        consequential=True,
        permission_scope="safe",
    )

    # Validate against the existing tool registry.
    TOOL_REGISTRY[step.tool_name]

    return WorkflowPlan(
        plan_id=proposal.proposal_id,
        steps=[step],
    )
