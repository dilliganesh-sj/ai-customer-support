import argparse
import asyncio
import sys
import time
from dataclasses import dataclass

import httpx
from groq import APITimeoutError as GroqAPITimeoutError
from pydantic_evals import Case, Dataset
from pydantic_evals.evaluators import Evaluator, EvaluatorContext
from pydantic_ai.exceptions import ModelHTTPError

from app.ai.decide import decide
from app.ai.schemas import Decision
from evals.golden_emails import GOLDEN_EMAILS


@dataclass
class SectionMatches(Evaluator):
    def evaluate(self, ctx: EvaluatorContext) -> bool:
        return ctx.output.section == ctx.expected_output["section"]


@dataclass
class ActionMatches(Evaluator):
    def evaluate(self, ctx: EvaluatorContext) -> bool:
        return ctx.output.action == ctx.expected_output["action"]


def _dataset_for(case: dict) -> Dataset:
    return Dataset(
        name="golden-emails",
        cases=[
            Case(
                name=case["name"],
                inputs=case["email"],
                expected_output={"section": case["section"], "action": case["action"]},
            )
        ],
        evaluators=[SectionMatches(), ActionMatches()],
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--case",
        action="append",
        choices=[case["name"] for case in GOLDEN_EMAILS],
        help="Run only the named case; may be supplied more than once.",
    )
    args = parser.parse_args()
    cases = [
        case for case in GOLDEN_EMAILS
        if args.case is None or case["name"] in args.case
    ]

    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    for index, case in enumerate(cases):
        if index:
            time.sleep(5)

        usage_by_attempt: dict[int, list[tuple[str, int | None]]] = {}
        state = {"attempt": 1}

        def record_usage(stage: str, input_tokens: int | None) -> None:
            usage_by_attempt.setdefault(state["attempt"], []).append((stage, input_tokens))

        def run_pipeline(email: str) -> Decision:
            for attempt in (1, 2):
                state["attempt"] = attempt
                try:
                    return decide(email, on_usage=record_usage)
                except (
                    TimeoutError,
                    httpx.TimeoutException,
                    GroqAPITimeoutError,
                    ModelHTTPError,
                ) as exc:
                    if isinstance(exc, ModelHTTPError) and exc.status_code != 429:
                        raise
                    if attempt == 2:
                        raise
                    print(f"{case['name']}: retrying once after {type(exc).__name__}")
            raise AssertionError("Unreachable retry state")

        report = _dataset_for(case).evaluate_sync(run_pipeline, max_concurrency=1)
        print(f"\n{case['name']} prompt input tokens (provider-reported):")
        for attempt, usage in sorted(usage_by_attempt.items()):
            counts = ", ".join(
                f"{stage}={tokens if tokens is not None else 'unavailable'}"
                for stage, tokens in usage
            )
            total = sum(tokens for _, tokens in usage if tokens is not None)
            print(f"  attempt {attempt}: {counts}; total={total}")
        report.print(include_input=False, include_output=True, include_durations=False)