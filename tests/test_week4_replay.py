import json
import unittest
from pathlib import Path
from unittest.mock import patch

from workflow.schemas import WorkflowPlan, WorkflowStep, WorkflowState
from workflow.executor import execute_plan
from workflow.mock_tools import MOCK_TOOLS


FIXTURE_DIR = Path(__file__).parent / "fixtures" / "week4_replay"


class TestWeek4ReplayFixtures(unittest.TestCase):

    def test_all_replay_fixtures(self):
        fixture_files = sorted(FIXTURE_DIR.glob("*.json"))
        self.assertEqual(len(fixture_files), 3)

        for fixture_file in fixture_files:
            with self.subTest(fixture=fixture_file.name):
                with fixture_file.open(
                    "r", encoding="utf-8-sig"
                ) as file:
                    fixture = json.load(file)

                plan_data = fixture["plan"]

                plan = WorkflowPlan(
                    plan_id=plan_data["plan_id"],
                    steps=[
                        WorkflowStep(
                            step_id=step["step_id"],
                            tool_name=step["tool_name"],
                            inputs=step["inputs"],
                            dependencies=step["dependencies"],
                            retries=step["retries"],
                        )
                        for step in plan_data["steps"]
                    ],
                )

                calls = {
                    "mock_calculator": 0,
                    "mock_note_preview": 0,
                }

                def calculator(inputs):
                    calls["mock_calculator"] += 1

                    if fixture["failure_mode"] == "always_fail":
                        raise RuntimeError("Replay-injected failure")

                    return MOCK_TOOLS["mock_calculator"](inputs)

                def note_preview(inputs):
                    calls["mock_note_preview"] += 1
                    return MOCK_TOOLS["mock_note_preview"](inputs)

                replay_tools = {
                    "mock_calculator": calculator,
                    "mock_note_preview": note_preview,
                }

                with patch(
                    "workflow.executor.MOCK_TOOLS",
                    replay_tools,
                ):
                    result = execute_plan(plan)

                self.assertEqual(
                    result.state.value,
                    fixture["expected_state"],
                )

                self.assertTrue(
                    any(
                        event["event"] == fixture["expected_event"]
                        for event in result.audit_events
                    )
                )

                self.assertEqual(
                    calls,
                    fixture["expected_calls"],
                )


if __name__ == "__main__":
    unittest.main()
