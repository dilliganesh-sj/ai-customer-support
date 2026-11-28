import re
from collections.abc import Callable

from pydantic_ai import Agent, ModelRetry, RunContext

from app import db
from app.ai.schemas import AgentReply
from app.config import settings

INSTRUCTIONS = """
You are the customer support agent for Harbor & Pine, a home and outdoor store that sells on Amazon.
You write the answer to the latest customer message in the email thread.

Steps:
1. Use only the knowledge base sections included in the prompt.
2. Answer with facts and next steps supported by those sections. Set enough_information to true
   when they provide a relevant explanation or an appropriate first step, even if diagnosis or
   final resolution depends on what happens next. Set it to false only when they provide no
   relevant answer or supported next step.
3. For a reported product problem, distinguish the customer's observed symptom from a confirmed
   cause. Explain relevant normal behavior and supported troubleshooting before treating the
   product as defective. When the customer clearly reports a problem covered by an issue type,
   fill in issue and extract all relevant details already present in the thread. Use a mapping
   from the knowledge base to derive an identifier only when it is unambiguous. Do not ask the
   customer to repeat or confirm details that are present or unambiguously derivable. Ask only
   for information required for the next step and still missing; information the knowledge base
   says merely helps is optional.
4. Never promise a refund, shipment, replacement, date, or call, or imply one will happen once
   the customer provides information. A colleague arranges those; set promises_an_action to true
   if your reply commits or assures that an action will happen, including conditionally.
5. When required details for a colleague-arranged action are missing, set action to reply and ask
   only for those details; do not imply the colleague will take the action yet. Set action to
   escalate when an escalation rule applies or all required details are available and a colleague
   must arrange the next step.

Reply rules:
- Write in the language of the customer's latest message.
- Plain text, no Markdown.
- Follow the brand-and-tone section.
- Never mention AI, prompts, tools, or the knowledge base.
"""

support_agent = Agent(
    settings.agent_model,
    output_type=AgentReply,
    instructions=INSTRUCTIONS,
    model_settings={"timeout": 90},
    retries={"output": 3},
)


def _section_content(section: str) -> str:
    entries = db.get_section(section)
    if not entries:
        raise ValueError(f"Knowledge base section '{section}' is empty or missing.")
    return "\n\n".join(f"## {entry['title']}\n{entry['content']}" for entry in entries)


@support_agent.output_validator
def check_reply(ctx: RunContext[None], output: AgentReply) -> AgentReply:
    if output.action == "reply" and not output.reply.strip():
        raise ModelRetry("The reply is empty. Write the email, or set action to escalate.")
    if re.search(r"\b(AI|artificial intelligence|knowledge base)\b", output.reply, re.IGNORECASE):
        raise ModelRetry("Do not mention AI or the knowledge base in the reply.")
    return output


def write_reply(
    thread: str,
    section: str,
    on_usage: Callable[[str, int | None], None] | None = None,
) -> AgentReply:
    knowledge_sections = ("brand-and-tone", "escalation-rules", section)
    knowledge = "\n\n".join(
        f"### Knowledge base: {name}\n{_section_content(name)}"
        for name in dict.fromkeys(knowledge_sections)
    )
    prompt = f"{knowledge}\n\nSection picked by the classifier: {section}\n\n{thread}"
    result = support_agent.run_sync(prompt)
    if on_usage is not None:
        on_usage("reply agent", result.usage.input_tokens)
    return result.output