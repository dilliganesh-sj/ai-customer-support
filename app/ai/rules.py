import re

from app.ai.schemas import Issue

# Steps where the reply goes to the customer, because they have to check or send something first.
CUSTOMER_STEPS = {"valve-check", "ask-details"}

_ORDER_NUMBER = re.compile(
    r"\border(?:\s+(?:number|no\.?))?\s*[:#]?\s*(?=[A-Z0-9-]*\d)([A-Z0-9][A-Z0-9-]*)\b",
    re.IGNORECASE,
)
_SHELVING_MODEL = re.compile(r"\bHP-[SC]\d+\b", re.IGNORECASE)
_SHELVING_PART_NUMBER = re.compile(r"\bHP-[SC]\d+-\d{2}\b", re.IGNORECASE)
_PANEL_NUMBERS = re.compile(
    r"""
    \b panels?                     # "panel" or "panels"
    \s*
    (?: numbers? | nos? \.? )?     # optional "number(s)" or "no(s)."
    \s*
    \#?                            # optional number sign
    \s*
    (                              # capture one or more panel numbers
        \d+
        (?: \s* (?: , | and | & ) \s* \d+ )*
    )
    """,
    re.IGNORECASE | re.VERBOSE,
)
_VALVE_CHECK_DONE = re.compile(
    r"\b(?:did|completed|performed|finished)\s+(?:the\s+)?valve\s+check\b"
    r"|\bvalve\s+(?:was\s+)?checked\b|\btightened\s+(?:the\s+)?valve\b",
    re.IGNORECASE,
)
_DELIVERY_AGE = re.compile(
    r"\b(?:arrived|delivered|received)\s+(\d+)\s+days?\s+ago\b",
    re.IGNORECASE,
)
_MISSING_ACCESSORY = re.compile(
    r"\b(?:missing|without|no|not\s+(?:included|in|inside)|"
    r"did\s+not\s+(?:receive|get|come\s+with)|didn't\s+(?:receive|get|come\s+with))\b",
    re.IGNORECASE,
)
_BOARD_ACCESSORY = re.compile(
    r"\b(?:pump|fin|paddle|leash|valve\s+wrench|carry\s+bag)\b",
    re.IGNORECASE,
)
_HUMAN_CONTACT_REQUEST = re.compile(
    r"""
    \b
    (?:
        (?: call | phone ) \s+ (?: me | us )
        |
        (?: speak | talk | chat | connect )
        \s+ (?: to | with ) \s+
        (?: a \s+ )?
        (?: person | human | representative | agent | manager | colleague | someone | somebody )
        |
        (?: need | want | would \s+ like )
        \s+ (?: a \s+ )?
        (?: person | human | representative | agent | manager | colleague )
    )
    \b
    """,
    re.IGNORECASE | re.VERBOSE,
)
_NEGATED_HUMAN_CONTACT_REQUEST = re.compile(
    r"""
    \b
    (?:
        (?: do \s+ not | don't | never | no \s+ need \s+ to )
        \s+
        (?: want \s+ (?: anyone | someone | somebody ) \s+ to \s+ )?
        (?: call | phone | speak | talk | chat | connect | contact )
    )
    \b
    """,
    re.IGNORECASE | re.VERBOSE,
)


def is_missing_board_accessory(thread: str) -> bool:
    """Identify a reported omission of a paddle-board accessory."""
    return bool(_MISSING_ACCESSORY.search(thread) and _BOARD_ACCESSORY.search(thread))


def is_human_contact_request(thread: str) -> bool:
    """Identify an explicit request for direct contact with a colleague."""
    return bool(
        _HUMAN_CONTACT_REQUEST.search(thread)
        and not _NEGATED_HUMAN_CONTACT_REQUEST.search(thread)
    )


def missing_accessory_action(thread: str) -> str | None:
    """Return the colleague action for an ordered paddle-board accessory omission."""
    if _ORDER_NUMBER.search(thread) and is_missing_board_accessory(thread):
        return "ship-part"
    return None


def complete_issue_details(issue: Issue, thread: str) -> Issue:
    """Keep issue details only when explicit or unambiguously derivable from the thread."""
    order_match = _ORDER_NUMBER.search(thread)
    provided_order = issue.order_number.strip() if issue.order_number else None
    provided_order_match = (
        re.search(
            rf"(?<![A-Z0-9]){re.escape(provided_order)}(?![A-Z0-9])",
            thread,
            re.IGNORECASE,
        )
        if provided_order
        else None
    )
    if provided_order_match:
        order_number = provided_order
    elif order_match:
        order_number = order_match.group(1)
    else:
        order_number = None
    updates: dict[str, str | list[str] | int | bool | None] = {
        "order_number": order_number,
    }

    if issue.product == "paddle-board" and issue.problem == "slow-leak":
        age_match = _DELIVERY_AGE.search(thread)
        updates["valve_checked"] = bool(_VALVE_CHECK_DONE.search(thread))
        updates["days_since_delivery"] = int(age_match.group(1)) if age_match else None

    if issue.product == "shelving" and issue.problem == "damaged-panels":
        explicit_parts = list(
            dict.fromkeys(part.upper() for part in _SHELVING_PART_NUMBER.findall(thread))
        )
        model_match = _SHELVING_MODEL.search(thread)
        panel_numbers = [
            int(number)
            for match in _PANEL_NUMBERS.finditer(thread)
            for number in re.findall(r"\d+", match.group(1))
        ]
        if explicit_parts:
            updates["part_numbers"] = explicit_parts
        elif model_match and panel_numbers:
            model = model_match.group(0).upper()
            updates["part_numbers"] = [
                f"{model}-{number:02d}" for number in dict.fromkeys(panel_numbers)
            ]
        else:
            updates["part_numbers"] = []

    return issue.model_copy(update=updates)


def resolve_issue(issue: Issue) -> str:
    """Decide the next step for a reported problem. The model reports, Python decides."""
    step = next_step(issue)
    if step not in CUSTOMER_STEPS | {"escalate"} and not issue.order_number:
        return "ask-details"
    return step


def next_step(issue: Issue) -> str:
    if issue.product == "paddle-board":
        if issue.problem == "missing-accessory":
            return "ship-part"
        if issue.problem == "slow-leak":
            if not issue.valve_checked:
                return "valve-check"
            if issue.days_since_delivery is None:
                return "ask-details"
            return "new-board" if issue.days_since_delivery <= 30 else "patch-kit"
    if issue.product == "shelving":
        if issue.problem == "missing-hardware":
            return "ship-hardware-kit"
        if issue.problem == "wrong-finish":
            return "exchange"
        if issue.problem == "damaged-frame":
            return "full-replacement"
        if issue.problem == "damaged-panels":
            if not issue.part_numbers:
                return "ask-details"
            return "ship-panels" if len(issue.part_numbers) <= 2 else "full-replacement"
    # Seam splits and anything unexpected go to a person.
    return "escalate"