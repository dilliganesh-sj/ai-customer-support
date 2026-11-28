import logging
from collections.abc import Callable

from pydantic_ai.exceptions import UnexpectedModelBehavior

from app.ai.agent import write_reply
from app.ai.classifier import classify
from app.ai.rules import (
    CUSTOMER_STEPS,
    complete_issue_details,
    is_human_contact_request,
    is_missing_board_accessory,
    missing_accessory_action,
    resolve_issue,
)
from app.ai.schemas import AgentReply, Decision, PipelineResult

logger = logging.getLogger(__name__)


def decide(
    thread: str,
    has_attachments: bool = False,
    on_usage: Callable[[str, int | None], None] | None = None,
) -> Decision:
    """Run the AI steps for one email thread. The models propose, this function decides."""
    return decide_with_trace(thread, has_attachments, on_usage).decision


def decide_with_trace(
    thread: str,
    has_attachments: bool = False,
    on_usage: Callable[[str, int | None], None] | None = None,
) -> PipelineResult:
    """Run the decision pipeline and return its intermediate and final models."""
    classification = classify(thread, on_usage)
    if is_missing_board_accessory(thread) and not classification.needs_human:
        classification.section = "paddle-boards"
    if is_human_contact_request(thread) and not classification.needs_human:
        classification.needs_human = True
        classification.reason = "The customer asks to speak with a colleague"

    def escalate(
        reason: str,
        proposed_action: str | None = None,
        answer: AgentReply | None = None,
    ) -> PipelineResult:
        return PipelineResult(
            classification=classification,
            agent_reply=answer,
            decision=Decision(
                action="escalate",
                section=classification.section,
                reply=classification.acknowledgement,
                reason=reason,
                proposed_action=proposed_action,
            ),
        )

    if has_attachments:
        return escalate("The email has attachments")
    if classification.needs_human:
        return escalate(classification.reason)

    missing_accessory_step = missing_accessory_action(thread)
    if missing_accessory_step:
        classification.section = "paddle-boards"
        return escalate(
            "A missing paddle-board accessory with an order number needs a colleague to arrange shipment.",
            proposed_action=missing_accessory_step,
        )

    classified_issue_step = None
    if classification.issue:
        classification.section = (
            "paddle-boards"
            if classification.issue.product == "paddle-board"
            else "shelving"
        )
        issue = complete_issue_details(classification.issue, thread)
        classified_issue_step = resolve_issue(issue)
        if classified_issue_step not in CUSTOMER_STEPS:
            return escalate(
                f"Next step: {classified_issue_step}",
                proposed_action=(
                    classified_issue_step if classified_issue_step != "escalate" else None
                ),
            )

    if classification.section == "other":
        return escalate("The customer asked about a topic outside the supported sections")

    try:
        answer = write_reply(thread, classification.section, on_usage)
    except UnexpectedModelBehavior:
        logger.exception("Reply agent exhausted output retries; escalating to a colleague")
        return escalate("The reply agent could not produce a valid response")

    issue_step = classified_issue_step
    if answer.issue:
        issue_step = resolve_issue(complete_issue_details(answer.issue, thread))
        if issue_step not in CUSTOMER_STEPS:
            return escalate(f"Next step: {issue_step}", proposed_action=issue_step, answer=answer)
    if issue_step not in CUSTOMER_STEPS and answer.action == "escalate":
        return escalate(answer.reasoning, answer=answer)
    if issue_step not in CUSTOMER_STEPS and not answer.enough_information:
        return escalate("The knowledge base does not answer this", answer=answer)
    if answer.promises_an_action:
        return escalate("The reply promises an action", answer=answer)

    return PipelineResult(
        classification=classification,
        agent_reply=answer,
        decision=Decision(
            action="reply",
            section=classification.section,
            reply=answer.reply,
            reason=answer.reasoning,
        ),
    )