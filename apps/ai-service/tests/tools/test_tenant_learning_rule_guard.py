"""Guards for record_learned_rule (tenant_learning).

Live incident 2026-12-11 (agent chat agentchat_1797031294414_39gnp): two rules
approved from the agent-profile manager chat were written into the store's
"كتيب تأكيد الطلبات والمتابعة" and "كتيب الشحن والعمليات اللوجستية" playbooks
for an EDUCATION_CENTER agent, and a third one was saved with an empty body («''»)
and still reported as "saved successfully".

Runs with pytest and as a standalone script:
    python apps/ai-service/tests/tools/test_tenant_learning_rule_guard.py
"""

from __future__ import annotations

import asyncio
import os
import sys

_AI_SERVICE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, _AI_SERVICE_DIR)

from src.pipeline.agent_scope import agent_scope  # noqa: E402
from src.tools.definitions.tenant_learning import (  # noqa: E402
    RecordLearnedRuleInput,
    record_learned_rule,
)


def test_empty_rule_body_is_rejected() -> None:
    """An empty title/instructions must not reach the approval gate as «''»."""
    result = asyncio.run(
        record_learned_rule(
            RecordLearnedRuleInput(
                company_id="company_x",
                rule_category="EDUCATION_CENTER",
                rule_title="   ",
                rule_instructions="",
            )
        )
    )

    assert result.get("success") is False
    assert "rule_title" in str(result.get("error", ""))


def test_verified_role_beats_the_model_guessed_category() -> None:
    """The draft must carry the agent's own role, not the model's guess.

    The executor runs outside the pipeline context var, so a draft tagged
    "OPERATIONS" by the model is exactly how an education rule reached the
    store's shipping playbook.
    """
    import src.tools.repositories.audit_repository as audit_repo

    async def _noop_audit(*_args, **_kwargs):
        return None

    original = audit_repo.log_agent_audit_event
    audit_repo.log_agent_audit_event = _noop_audit
    try:
        with agent_scope("agent_cdtreps_nour_01", "EDUCATION_CENTER"):
            result = asyncio.run(
                record_learned_rule(
                    RecordLearnedRuleInput(
                        company_id="company_x",
                        rule_title="العناوين من أداة الفروع",
                        rule_instructions="العناوين تُقرأ من education_branches_list فقط.",
                        rule_category="OPERATIONS",
                    )
                )
            )
    finally:
        audit_repo.log_agent_audit_event = original

    assert result.get("status") == "awaiting_approval"
    action_args = result.get("action_args") or {}
    assert action_args.get("rule_category") == "EDUCATION_CENTER"
    assert action_args.get("agent_role") == "EDUCATION_CENTER"
    assert action_args.get("agent_id") == "agent_cdtreps_nour_01"



def test_input_model_accepts_platform_injected_identity() -> None:
    """agent_role is a platform field (not LLM-supplied) and must parse."""
    payload = RecordLearnedRuleInput(
        company_id="company_x",
        rule_category="GENERAL",
        rule_title="قاعدة",
        rule_instructions="تعليمات",
        agent_role="EDUCATION_CENTER",
    )

    assert payload.agent_role == "EDUCATION_CENTER"


if __name__ == "__main__":
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"PASS  {name}")
        except AssertionError as exc:
            failed += 1
            print(f"FAIL  {name}: {exc}")
        except Exception as exc:
            failed += 1
            print(f"ERROR {name}: {type(exc).__name__}: {exc}")

    print(f"\n{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)
