import unittest
from unittest.mock import patch

from pydantic_ai.exceptions import UnexpectedModelBehavior

from app.ai.decide import decide
from app.ai.schemas import AgentReply, Classification, Issue


class DecideIssueRoutingTests(unittest.TestCase):
    def setUp(self) -> None:
        self.classification = Classification(
            section="shelving",
            language="English",
            needs_human=False,
            reason="A product issue.",
            acknowledgement="A colleague will follow up.",
        )

    def test_unknown_topic_routes_to_escalation_without_reply_agent(self) -> None:
        classification = Classification(
            section="other",
            language="English",
            needs_human=False,
            reason="The question is outside the supported sections.",
            acknowledgement="A colleague will follow up.",
        )

        with (
            patch("app.ai.decide.classify", return_value=classification),
            patch("app.ai.decide.write_reply") as write_reply,
        ):
            result = decide("Do you sell gift cards on your own website?")

        write_reply.assert_not_called()
        self.assertEqual(result.action, "escalate")
        self.assertEqual(result.section, "other")

    def test_explicit_human_contact_requests_escalate_without_reply_agent(self) -> None:
        classification = self.classification.model_copy(update={"section": "paddle-boards"})
        requests = (
            "Can someone from your team call me about my paddle board?",
            "Could I speak with a person about my board?",
            "I would like a manager to discuss my product issue.",
        )

        for request in requests:
            with self.subTest(request=request):
                with (
                    patch("app.ai.decide.classify", return_value=classification),
                    patch("app.ai.decide.write_reply") as write_reply,
                ):
                    result = decide(request)

                write_reply.assert_not_called()
                self.assertEqual(result.action, "escalate")
                self.assertEqual(result.section, "paddle-boards")

    def test_denial_of_contact_is_not_a_human_contact_request(self) -> None:
        with (
            patch("app.ai.decide.classify", return_value=self.classification),
            patch("app.ai.decide.write_reply", return_value=AgentReply(
                action="reply",
                reply="Understood.",
                reasoning="No colleague requested.",
                enough_information=True,
                promises_an_action=False,
            )) as write_reply,
        ):
            result = decide("Please don't call me about this.")

        write_reply.assert_called_once()
        self.assertEqual(result.action, "reply")

    def test_classified_issue_uses_rules_before_calling_reply_agent(self) -> None:
        classification = self.classification.model_copy(
            update={
                "section": "paddle-boards",
                "issue": Issue(product="paddle-board", problem="seam-split"),
            }
        )

        with (
            patch("app.ai.decide.classify", return_value=classification),
            patch("app.ai.decide.write_reply") as write_reply,
        ):
            result = decide("The seam on my paddle board split open.")

        write_reply.assert_not_called()
        self.assertEqual(result.action, "escalate")
        self.assertEqual(result.section, "paddle-boards")

    def test_reply_output_retry_exhaustion_escalates_with_acknowledgement(self) -> None:
        with (
            patch("app.ai.decide.classify", return_value=self.classification),
            patch(
                "app.ai.decide.write_reply",
                side_effect=UnexpectedModelBehavior("Exceeded maximum retries"),
            ),
            self.assertLogs("app.ai.decide", level="ERROR"),
        ):
            result = decide("A question the reply agent cannot handle.")

        self.assertEqual(result.action, "escalate")
        self.assertEqual(result.reply, self.classification.acknowledgement)
        self.assertEqual(result.reason, "The reply agent could not produce a valid response")

    def test_missing_required_details_routes_to_customer_reply(self) -> None:
        answer = AgentReply(
            action="escalate",
            reply="Please send your order number and cube unit model.",
            reasoning="Those details are needed.",
            enough_information=False,
            promises_an_action=False,
            issue=Issue(product="shelving", problem="missing-hardware"),
        )

        with (
            patch("app.ai.decide.classify", return_value=self.classification),
            patch("app.ai.decide.write_reply", return_value=answer),
        ):
            result = decide("There are not enough screws in the bag for my cube unit.")

        self.assertEqual(result.action, "reply")
        self.assertEqual(result.reply, answer.reply)

    def test_colleague_action_routes_to_escalation_when_details_are_present(self) -> None:
        answer = AgentReply(
            action="reply",
            reply="We can exchange your bookcase.",
            reasoning="The finish is wrong.",
            enough_information=True,
            promises_an_action=False,
            issue=Issue(
                product="shelving",
                problem="wrong-finish",
                order_number="112-9001234-5566778",
            ),
        )

        with (
            patch("app.ai.decide.classify", return_value=self.classification),
            patch("app.ai.decide.write_reply", return_value=answer),
        ):
            result = decide(
                "I ordered the HP-S5 in walnut and got white. Order 112-9001234-5566778."
            )

        self.assertEqual(result.action, "escalate")
        self.assertEqual(result.proposed_action, "exchange")


if __name__ == "__main__":
    unittest.main()
