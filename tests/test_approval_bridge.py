import unittest
from dataclasses import dataclass

from workflow.approval_bridge import execute_approved_proposal
from workflow.schemas import WorkflowState


@dataclass
class FakeProposal:
    proposal_id: str = "proposal-bridge-test"
    action_type: str = "create_note"
    description: str = "Bridge test preview"
    source_ids: list = None
    requires_confirmation: bool = True
    status: str = "pending"

    def validate(self):
        if not self.proposal_id:
            raise ValueError("Invalid proposal ID")
        if self.action_type not in {
            "summarize",
            "create_note",
            "draft_message",
            "organize_task",
        }:
            raise ValueError("Unsupported action")
        if not self.description.strip():
            raise ValueError("Empty description")
        if not isinstance(self.requires_confirmation, bool):
            raise ValueError("Invalid confirmation flag")
        if self.status not in {"pending", "approved", "rejected"}:
            raise ValueError("Invalid status")


class TestApprovalBridge(unittest.TestCase):

    def valid_response(self, proposal):
        return {
            "proposal_id": proposal.proposal_id,
            "approved": True,
            "status": "approved",
            "executed": False,
        }

    def test_verified_approval_runs_mock_workflow(self):
        proposal = FakeProposal()

        result = execute_approved_proposal(
            proposal,
            self.valid_response(proposal),
        )

        self.assertEqual(result.state, WorkflowState.SUCCEEDED)

    def test_mismatched_proposal_id_is_rejected(self):
        proposal = FakeProposal()
        response = self.valid_response(proposal)
        response["proposal_id"] = "another-proposal"

        with self.assertRaises(ValueError):
            execute_approved_proposal(proposal, response)

    def test_unapproved_response_is_rejected(self):
        proposal = FakeProposal()
        response = self.valid_response(proposal)
        response["approved"] = False

        with self.assertRaises(ValueError):
            execute_approved_proposal(proposal, response)

    def test_non_approved_status_is_rejected(self):
        proposal = FakeProposal()
        response = self.valid_response(proposal)
        response["status"] = "pending"

        with self.assertRaises(ValueError):
            execute_approved_proposal(proposal, response)

    def test_backend_must_not_claim_execution(self):
        proposal = FakeProposal()
        response = self.valid_response(proposal)
        response["executed"] = True

        with self.assertRaises(ValueError):
            execute_approved_proposal(proposal, response)

    def test_non_dictionary_response_is_rejected(self):
        proposal = FakeProposal()

        with self.assertRaises(ValueError):
            execute_approved_proposal(proposal, "approved")


if __name__ == "__main__":
    unittest.main()
