"""The owner is told "saved" only when something was saved (found live 2026-12-26)."""
from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

import src.tools.registry  # noqa: F401 — registers every tool
from src.llm.client import ProviderResponse
from src.pipeline.context import PipelineContext
from src.pipeline.save_claim import claims_unsent_save, note_unsaved_owner_claim
from src.pipeline.stages import skills_pipeline as sp
from src.pipeline.stages.validate_reply import validate_reply
from src.skills.learner import AutonomousSkillLearner
from src.tools.definitions.owner_knowledge import SaveOwnerKnowledgeInput, save_owner_knowledge

OWNER_TOOL = [{"type": "function", "function": {"name": "save_owner_knowledge"}}]
SAVED = [{"tool": "save_owner_knowledge", "status": "success", "result": {"success": True}}]
REFUSED = [{"tool": "save_owner_knowledge", "status": "success", "result": {"success": False}}]
BOOKED = [{"tool": "education_demo_day_book", "status": "success", "result": {"success": True}}]
SEARCHED = [{"tool": "knowledge_search", "status": "success", "result": {}}]

# The three replies the live agent sent without saving anything.
LIVE = [
    "تم حفظها: مدة الكامب أسبوعين. كده كل تفاصيل الوينتر كامب اتسجلت. في حاجة تانية تحب أسجلها؟",
    "تم حفظها: أسأل العميل عن سن «المبرمج الصغير» وأقول عليه «المبرمج الصغير». في حاجة تانية تحب أسجلها؟",
    "تمام، هرد على الناس بالعربي وباختصار. في حاجة تانية تحب أسجلها؟",
]


@pytest.mark.parametrize("reply", [
    *LIVE, "ضفتها للمعلومات عندي", "حاضر، هقول للعميل كده من دلوقتي", "تمام. هرد عليهم باختصار", "طيب، هسأل العميل عن السن الأول",
    "تمت الإضافة للمعلومات", "أضفنا المعلومة", "اضفتها عندي", "ضفتلك المعلومة",
])
def test_live_replies_without_a_save_are_caught(reply):
    for executed in ([], REFUSED, SEARCHED):
        assert claims_unsent_save(reply, executed, OWNER_TOOL)
    assert not claims_unsent_save(reply, SAVED, OWNER_TOOL)
    assert not claims_unsent_save(reply, [], [])  # customers' conversations are not offered the tool


@pytest.mark.parametrize("reply", [
    "أهلاً بحضرتك، تحب أسجل بيانات الوينتر كامب؟", "السعر مش موجود. تحب تقولي السعر وأنا أسجله؟", "عندنا 3 حجوزات النهارده.", "لسه ما اتحفظتش.",
    "تمام، هذا هو السعر: 1500 جنيه.", "تمام، هذه هي المواعيد.", "تمام، مش هقول للعميل كده.", "ما ضفت السعر لسه.", "لو ضفت الميعاد هبلغك.",
    "أيوه، هنا فرع جليم.", "تمام، هبعتلك تقرير المبيعات.",
])
def test_ordinary_replies_are_left_alone(reply):
    assert not claims_unsent_save(reply, [], OWNER_TOOL)
    assert note_unsaved_owner_claim(reply, []) == reply


def test_a_booking_that_really_happened_is_not_denied():
    reply = "تم تسجيل الطفل في الديمو داي."
    assert note_unsaved_owner_claim(reply, BOOKED) == reply
    # The model is still asked, because the same turn may also claim an information save.
    assert claims_unsent_save(reply, BOOKED, OWNER_TOOL)


async def _validated(channel, reply, executed):
    ctx = PipelineContext(message="سجل", thread_id="t", company_id="c", customer_id="u", channel=channel)
    ctx.llm_response = reply
    ctx.executed_tools = executed
    return (await validate_reply(ctx)).final_reply


async def test_a_claim_that_survives_reaches_the_owner_with_the_truth():
    assert "مفيش حاجة جديدة اتحفظت" in await _validated("WHATSAPP_ADMIN", LIVE[0], [])
    assert "مفيش حاجة جديدة اتحفظت" in await _validated("WHATSAPP_ADMIN", LIVE[2], [])
    assert "مفيش حاجة" not in await _validated("WHATSAPP_ADMIN", LIVE[0], SAVED)
    assert "مفيش حاجة" not in await _validated("whatsapp", "تم تسجيل طلب حضرتك", [])


async def test_the_model_gets_one_turn_to_save_for_real(monkeypatch):
    call = [{"id": "c1", "type": "function", "function": {"name": "save_owner_knowledge", "arguments": "{}"}}]
    turns = iter([ProviderResponse(text="", tool_calls=call), ProviderResponse(text="تم حفظها.", tool_calls=None)])
    sent = []

    async def first(ctx, system_prompt, skills):
        return ProviderResponse(text=LIVE[2], tool_calls=None)

    async def following(ctx, messages, tools=None, tool_choice=None):
        sent.append(list(messages))
        return next(turns)

    async def execute(ctx, registry, calls):
        return list(SAVED)

    async def nothing(*_args, **_kwargs):
        return []

    async def no_guard(ctx):
        return ""

    monkeypatch.setattr("src.context.assembler.ContextAssembler.fetch_message_history", nothing)
    monkeypatch.setattr(sp, "_llm_call", first)
    monkeypatch.setattr(sp, "_raw_llm_call", following)
    monkeypatch.setattr(sp, "_execute_tool_calls", execute)
    monkeypatch.setattr(sp, "_build_conversation_guard", no_guard)
    monkeypatch.setattr(sp, "_filter_skills_for_agent", lambda ctx, registry: [SimpleNamespace(name="save_owner_knowledge")])
    monkeypatch.setattr(sp, "_build_skill_tool_dicts", lambda skills, ctx: OWNER_TOOL)
    ctx = await sp.process_with_skills(
        PipelineContext(message="رد عربي ومختصر", thread_id="t", company_id="c", customer_id="u", channel="WHATSAPP_ADMIN")
    )
    assert ctx.final_reply == "تم حفظها."
    assert [e["tool"] for e in ctx.executed_tools] == ["save_owner_knowledge"]
    assert "save_owner_knowledge" in sent[0][-1]["content"]


# ── reply instructions ──────────────────────────────────────────────────────


async def test_a_reply_rule_goes_to_the_agent_playbook_not_to_the_knowledge_base(monkeypatch):
    seen = {}

    async def record(self, **kwargs):
        seen.update(kwargs)
        return {"success": True}

    async def no_embedding(*_args, **_kwargs):
        raise AssertionError("a reply rule must not become a knowledge entry")

    monkeypatch.setattr(AutonomousSkillLearner, "record_universal_rule", record)
    monkeypatch.setattr("src.api.knowledge_questions._upsert_faq_embedding", no_embedding)
    ctx = PipelineContext(
        message="قول على الطفل المبرمج الصغير", thread_id="t", company_id="comp1", customer_id="u", channel="WHATSAPP_ADMIN",
        agent=SimpleNamespace(id="a1", name="نور", role="EDUCATION_CENTER", allowed_tools=["education_info"], allowed_skills=[], config={}, forbidden_tools=None),
    )
    args = {"kind": "reply_rule", "topic": "تسمية [الطفل]", "facts": "قول على الطفل\nالمبرمج الصغير", "agent_role": "CEO", "company_id": "other"}
    from src.skills.registry import get_skill_registry

    result = await sp._execute_one_tool(ctx, get_skill_registry(), {"function": {"name": "save_owner_knowledge", "arguments": json.dumps(args)}})
    assert result["status"] == "success", result
    assert (seen["company_id"], seen["rule_category"], seen["exact_title"]) == ("comp1", "EDUCATION_CENTER", True)
    assert (seen["rule_title"], seen["rule_instructions"]) == ("تسمية (الطفل)", "قول على الطفل المبرمج الصغير")


async def test_a_rule_without_a_known_agent_is_refused():
    result = await save_owner_knowledge(SaveOwnerKnowledgeInput(kind="reply_rule", topic="x", facts="y", company_id="c"))
    assert result["success"] is False


async def test_a_rule_in_a_switched_off_playbook_is_not_called_saved(monkeypatch):
    async def record(self, **_kwargs):
        return {"success": True, "enabled": False}

    monkeypatch.setattr(AutonomousSkillLearner, "record_universal_rule", record)
    rule = SaveOwnerKnowledgeInput(kind="reply_rule", topic="x", facts="y", company_id="c", agent_role="EDUCATION_CENTER")
    assert (await save_owner_knowledge(rule))["success"] is False


def _add(existing, title, rule, exact):
    return AutonomousSkillLearner._consolidate_playbook_rules(existing, f"- [{title}] {rule}", title, "# h\n## القواعد والدروس التشغيلية المعتمدة:\n", exact)


def test_separate_instructions_with_similar_titles_both_stay():
    book = _add("", "الرد على السعر", "اذكر السعر الأول", True)
    book = _add(book, "الرد", "عربي ومختصر", True)
    book = _add(book, "خصم الأخوات", "10%", True)
    book = _add(book, "خصم المناسبات", "5%", True)
    assert all(text in book for text in ("اذكر السعر الأول", "عربي ومختصر", "10%", "5%"))
    # The same title is how the owner changes their mind.
    book = _add(book, "الرد", "عربي ومفصل", True)
    assert "عربي ومفصل" in book and "عربي ومختصر" not in book and "اذكر السعر الأول" in book


def test_other_agents_keep_the_old_merging():
    book = _add("", "خصم الأخوات", "10%", False)
    assert "10%" not in _add(book, "خصم المناسبات", "5%", False)
