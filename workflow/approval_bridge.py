"""Bridge backend-approved proposals to the mock workflow executor."""

import time

from workflow.proposal_adapter import proposal_to_plan
from workflow.executor import execute_plan, make_approval_id
from workflow.executor import APPROVAL_TTL_SECONDS


def execute_approved_proposal(proposal, approval_response):
    """Run a supported mock workflow only after verified backend approval."""

    if not isinstance(approval_response, dict):
        raise ValueError("Approval response must be a dictionary")

    if approval_response.get("proposal_id") != proposal.proposal_id:
        raise ValueError("Approval proposal ID does not match")

    if approval_response.get("approved") is not True:
        raise ValueError("Backend approval is not confirmed")

    if approval_response.get("status") != "approved":
        raise ValueError("Proposal status is not approved")

    if approval_response.get("executed") is not False:
        raise ValueError("Expected a non-executing backend approval response")

    # The adapter accepts pending proposals, so convert before backend
    # approval status is applied to the proposal object.
    plan = proposal_to_plan(proposal)

    step_id = plan.steps[0].step_id
    approval_id = make_approval_id(plan.plan_id, step_id)

    executor_approval = {
        "approved": True,
        "approval_id": approval_id,
        "expires_at": time.time() + APPROVAL_TTL_SECONDS,
    }

    return execute_plan(
        plan,
        approvals={step_id: executor_approval},
    )
