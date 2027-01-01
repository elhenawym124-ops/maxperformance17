"""What one agent learns about the company reaches the others; how it does its own job does not."""
import asyncio
import json
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.pipeline.stages.skills_pipeline import _execute_one_tool
from src.services import company_knowledge
from src.services.company_knowledge import COMPANY_FACTS_CATEGORY, save_company_knowledge
from src.skills import learner
from src.skills.registry import get_skill_registry
from src.tools.definitions.tenant_learning import (
    _INTERNAL_ONLY_RE,
    COMPANY_FACT,
    MAX_COMPANY_FACT_CHARS,
    RecordLearnedRuleInput,
    record_learned_rule,
)
from src.tools.gateway import gateway

PRICE = {"rule_title": "سعر الاشتراك", "rule_instructions": "100 دينار ليبي للفرد في السنة", "company_id": "co", "agent_role": "MEDIA_BUYER"}


@pytest.fixture(autouse=True)
def _no_audit(monkeypatch):
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", AsyncMock())


@pytest.fixture
def db(monkeypatch):
    """Remembers the statements; `found` is the id of an entry with the same title."""
    state = SimpleNamespace(found=None, calls=[], indexed=AsyncMock())

    class _Session:
        async def execute(self, stmt, params=None):
            state.calls.append((str(stmt), params))
            return SimpleNamespace(scalar=lambda: state.found)

        async def commit(self):
            state.calls.append(("COMMIT", None))

    @asynccontextmanager
    async def _fresh_session(fallback=None):
        yield _Session()

    monkeypatch.setattr(company_knowledge, "fresh_session", _fresh_session)
    monkeypatch.setattr(company_knowledge, "_index", state.indexed)
    return state


def _run(**args):
    return asyncio.run(record_learned_rule(RecordLearnedRuleInput(**{**PRICE, **args})))


def _card(monkeypatch, **args):
    """The call as the pipeline handles it in a chat with the owner."""
    monkeypatch.setattr("src.pipeline.stages.skills_pipeline._run_under_trust_policy", AsyncMock(return_value=None))
    ctx = SimpleNamespace(
        agent=SimpleNamespace(id="a1", role="MEDIA_BUYER", config={}),
        company_id="co", customer_id="u", conversation_id="agentchat_1", is_customer_channel=False,
    )
    call = {**{k: v for k, v in PRICE.items() if k.startswith("rule_")}, **args}
    return asyncio.run(_execute_one_tool(
        ctx, get_skill_registry(), {"function": {"name": "record_learned_rule", "arguments": json.dumps(call, ensure_ascii=False)}},
    ))


def test_the_card_says_that_every_agent_will_see_it(monkeypatch):
    shared = _card(monkeypatch, company_wide=True)
    assert shared["status"] == "awaiting_approval"
    assert shared["action_args"]["rule_category"] == COMPANY_FACT
    assert "company_wide" not in shared["action_args"]
    assert _card(monkeypatch)["action_args"]["rule_category"] == "MEDIA_BUYER"


def test_internal_details_do_not_even_get_a_card(monkeypatch):
    refused = _card(monkeypatch, company_wide=True, rule_instructions="ميزانية الحملة 200 جنيه")
    assert refused["status"] == "failed" and "internal" in refused["error"]
    assert _card(monkeypatch, rule_instructions="ميزانية الحملة 200 جنيه")["status"] == "awaiting_approval"


def test_the_approved_fact_goes_to_the_company_and_a_rule_to_its_role(monkeypatch, db):
    playbook = AsyncMock(return_value={"success": True})
    monkeypatch.setattr(learner.autonomous_skill_learner, "_upsert_playbook_rule", playbook)

    done = asyncio.run(record_learned_rule(RecordLearnedRuleInput(**_card(monkeypatch, company_wide=True)["action_args"], approved=True)))
    assert done["success"] is True and done["rule_title"] == "سعر الاشتراك"
    insert = next(params for sql, params in db.calls if sql.startswith("INSERT INTO public.policies"))
    assert insert["category"] == COMPANY_FACTS_CATEGORY and insert["cid"] == "co"
    playbook.assert_not_awaited()

    _run(approved=True)
    assert playbook.await_args.kwargs["skill_type"] == "MEDIA_BUYER"


@pytest.mark.parametrize("text", [
    "الميزانية 200 جنيه في اليوم", "هامش الربح 40%", "الحساب الإعلاني act_1007678321887103", "ROAS المطلوب 3", "الاستهداف ليبيا 25-50",
])
def test_internal_details_are_refused_after_an_approval_too(text, db):
    assert _run(rule_category=COMPANY_FACT, rule_instructions=text, approved=True)["success"] is False
    assert db.calls == []


def test_ordinary_facts_pass_and_a_long_document_does_not():
    assert not _INTERNAL_ONLY_RE.search("سعر الشحن 50 جنيه، الدفع عند الاستلام، مواعيد العمل 9 لـ 9")
    assert _run(company_wide=True, rule_instructions="ا" * (MAX_COMPANY_FACT_CHARS + 1))["success"] is False


def test_a_correction_replaces_only_an_entry_of_the_same_kind(db):
    db.found = "old"
    saved = asyncio.run(save_company_knowledge("policy", "co", " سعر الاشتراك ", "120 دينار", COMPANY_FACTS_CATEGORY, correct=True))
    assert saved == {"success": True, "id": "old", "title": "سعر الاشتراك", "replaced": True}
    update, params = db.calls[0]
    assert 'category = :category' in update and '"companyId" = :cid' in update and params["category"] == COMPANY_FACTS_CATEGORY
    assert not any(sql.startswith("INSERT") for sql, _ in db.calls)


@pytest.mark.parametrize(("tool", "args", "table"), [
    ("knowledge_create_policy", {"title": "الاسترجاع", "content": "خلال 14 يوم"}, "policies"),
    ("knowledge_create_faq", {"question": "فيه معاينة؟", "answer": "أيوه"}, "faqs"),
])
def test_an_approved_entry_is_written_and_an_unapproved_one_is_not(tool, args, table, db, monkeypatch):
    """Both tools used to report success after an approval without saving anything."""
    monkeypatch.setattr("src.tools.gateway.ToolGateway._check_app_entitlement", AsyncMock(return_value=None), raising=False)
    waiting = asyncio.run(gateway.execute(tool, "co", input_data=args))
    assert db.calls == [] and "AWAITING" in str(waiting.get("status")).upper()
    done = asyncio.run(gateway.execute(tool, "co", input_data=args, approval_granted=True))
    assert done["result"]["success"] is True
    assert any(sql.startswith(f"INSERT INTO public.{table}") for sql, _ in db.calls)
