import unittest
from dataclasses import dataclass

from workflow.proposal_adapter import proposal_to_plan


@dataclass
class FakeProposal:
    proposal_id: str = "proposal-test-1"
    action_type: str = "create_note"
    description: str = "Test note preview"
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


class TestProposalAdapter(unittest.TestCase):

    def test_valid_proposal_maps_to_consequential_mock_step(self):
        proposal = FakeProposal()

        plan = proposal_to_plan(proposal)

        self.assertEqual(plan.plan_id, proposal.proposal_id)
        self.assertEqual(len(plan.steps), 1)
        self.assertEqual(plan.steps[0].tool_name, "mock_note_preview")
        self.assertTrue(plan.steps[0].consequential)
        self.assertEqual(
            plan.steps[0].inputs["content"],
            proposal.description,
        )

    def test_unsupported_action_is_rejected(self):
        proposal = FakeProposal(action_type="draft_message")

        with self.assertRaises(ValueError):
            proposal_to_plan(proposal)

    def test_non_pending_proposal_is_rejected(self):
        proposal = FakeProposal(status="approved")

        with self.assertRaises(ValueError):
            proposal_to_plan(proposal)

    def test_confirmation_required(self):
        proposal = FakeProposal(requires_confirmation=False)

        with self.assertRaises(ValueError):
            proposal_to_plan(proposal)


if __name__ == "__main__":
    unittest.main()
