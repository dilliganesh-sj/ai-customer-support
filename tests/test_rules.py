import unittest

from app.ai.rules import complete_issue_details, resolve_issue
from app.ai.schemas import Issue


class CompleteIssueDetailsTests(unittest.TestCase):
    def test_extracts_order_number_for_known_issue(self) -> None:
        issue = Issue(product="shelving", problem="wrong-finish")

        completed = complete_issue_details(
            issue,
            "The HP-S5 arrived in white. Order 112-9001234-5566778.",
        )

        self.assertEqual(completed.order_number, "112-9001234-5566778")
        self.assertEqual(resolve_issue(completed), "exchange")

    def test_discards_order_number_not_present_in_thread(self) -> None:
        issue = Issue(
            product="shelving",
            problem="missing-hardware",
            order_number="112-9001234-5566778",
        )

        completed = complete_issue_details(issue, "There are not enough screws for my cube unit.")

        self.assertIsNone(completed.order_number)
        self.assertEqual(resolve_issue(completed), "ask-details")

    def test_prefers_full_order_number_over_model_truncated_value(self) -> None:
        issue = Issue(
            product="shelving",
            problem="wrong-finish",
            order_number="112-9001234-556677",
        )

        completed = complete_issue_details(
            issue,
            "The white finish is wrong. Order 112-9001234-5566778.",
        )

        self.assertEqual(completed.order_number, "112-9001234-5566778")

    def test_derives_damaged_panel_part_numbers_from_explicit_details(self) -> None:
        issue = Issue(product="shelving", problem="damaged-panels")

        completed = complete_issue_details(
            issue,
            "Panel 4 of my HP-S3 bookcase is cracked. Order 112-5520341-0093312.",
        )

        self.assertEqual(completed.order_number, "112-5520341-0093312")
        self.assertEqual(completed.part_numbers, ["HP-S3-04"])
        self.assertEqual(resolve_issue(completed), "ship-panels")

    def test_extracts_panel_numbers_with_optional_labels_and_separators(self) -> None:
        issue = Issue(product="shelving", problem="damaged-panels")

        completed = complete_issue_details(
            issue,
            "Panels nos. #2, 4 & 6 of my HP-C4 cube unit are damaged.",
        )

        self.assertEqual(
            completed.part_numbers,
            ["HP-C4-02", "HP-C4-04", "HP-C4-06"],
        )

    def test_does_not_guess_panel_identifier_without_model(self) -> None:
        issue = Issue(product="shelving", problem="damaged-panels")

        completed = complete_issue_details(issue, "Panel 4 is cracked.")

        self.assertEqual(completed.part_numbers, [])
        self.assertEqual(resolve_issue(completed), "ask-details")

    def test_discards_unconfirmed_slow_leak_resolution_details(self) -> None:
        issue = Issue(
            product="paddle-board",
            problem="slow-leak",
            days_since_delivery=12,
            valve_checked=True,
        )

        completed = complete_issue_details(issue, "My board is soft every morning.")

        self.assertFalse(completed.valve_checked)
        self.assertIsNone(completed.days_since_delivery)
        self.assertEqual(resolve_issue(completed), "valve-check")

    def test_extracts_completed_valve_check_and_delivery_age(self) -> None:
        issue = Issue(product="paddle-board", problem="slow-leak")

        completed = complete_issue_details(
            issue,
            "I did the valve check and tightened the valve. It arrived 12 days ago. "
            "Order 112-7712093-1180045.",
        )

        self.assertTrue(completed.valve_checked)
        self.assertEqual(completed.days_since_delivery, 12)
        self.assertEqual(resolve_issue(completed), "new-board")


if __name__ == "__main__":
    unittest.main()
