import unittest
from unittest.mock import patch

from workflow.schemas import WorkflowPlan, WorkflowStep, WorkflowState
from workflow.executor import execute_plan


class TestWeek4FailureInjection(unittest.TestCase):

    def test_repeated_tool_failure_exhausts_retries(self):
        plan = WorkflowPlan(
            plan_id="week4-retry-exhaustion",
            steps=[
                WorkflowStep(
                    step_id="s1",
                    tool_name="mock_calculator",
                    inputs={"a": 1, "b": 2},
                    retries=1,
                )
            ],
        )

        calls = {"count": 0}

        def failing_tool(inputs):
            calls["count"] += 1
            raise RuntimeError("Injected test failure")

        with patch(
            "workflow.executor.MOCK_TOOLS",
            {"mock_calculator": failing_tool},
        ):
            result = execute_plan(plan)

        self.assertEqual(result.state, WorkflowState.FAILED)
        self.assertEqual(calls["count"], 2)
        self.assertIn("Injected test failure", result.error)

        error_events = [
            event for event in result.audit_events
            if event["event"] == "step_error"
        ]
        self.assertEqual(len(error_events), 2)

        self.assertFalse(
            any(
                event["event"] == "step_succeeded"
                for event in result.audit_events
            )
        )

    def test_failed_step_prevents_dependent_step(self):
        plan = WorkflowPlan(
            plan_id="week4-dependent-step-failure",
            steps=[
                WorkflowStep(
                    step_id="s1",
                    tool_name="mock_calculator",
                    inputs={"a": 1, "b": 2},
                ),
                WorkflowStep(
                    step_id="s2",
                    tool_name="mock_note_preview",
                    inputs={
                        "title": "Must not run",
                        "content": "Dependency failed",
                    },
                    dependencies=["s1"],
                ),
            ],
        )

        def failing_tool(inputs):
            raise RuntimeError("Injected dependency failure")

        with patch(
            "workflow.executor.MOCK_TOOLS",
            {
                "mock_calculator": failing_tool,
                "mock_note_preview": unittest.mock.Mock(),
            },
        ) as tools:
            result = execute_plan(plan)

        self.assertEqual(result.state, WorkflowState.FAILED)
        tools["mock_note_preview"].assert_not_called()
        self.assertEqual(len(result.step_results), 0)


if __name__ == "__main__":
    unittest.main()
