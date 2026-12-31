from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

import src.tools.registry  # noqa: F401 - register tools
from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import (
    _build_skill_tool_dicts,
    _execute_one_tool,
    _filter_skills_for_agent,
)
from src.prompts.template_registry import PromptTemplateRegistry
from src.skills.registry import get_skill_registry
from src.tools.carrier_scope import (
    CARRIER_CAPABILITY_AREA_MAP,
    CARRIER_CAPABILITY_LIVE_TRACK,
    CARRIER_CAPABILITY_SHIPMENT_CHAT,
    CARRIER_CAPABILITY_TICKETS,
    capabilities_for_carriers,
    get_company_carrier_capabilities,
    invalidate_company_carriers,
    required_carrier_capability,
)

AGENTS_ROOT = Path(__file__).resolve().parents[3] / "backend" / "agents"
MANIFEST = json.loads((AGENTS_ROOT / "whatsapp-support-agent" / "agent.json").read_text(encoding="utf-8"))


def _support_agent():
    return SimpleNamespace(
        id="agent_support_test",
        name="سارة — مسؤولة الدعم الفني",
        role="SUPPORT",
        template_slug="whatsapp-support-agent",
        allowed_tools=list(MANIFEST["allowedTools"]),
        allowed_skills=list(MANIFEST.get("allowedSkills") or []),
        forbidden_tools=list(MANIFEST.get("forbiddenTools") or []),
        channel_tool_profiles=MANIFEST.get("channelToolProfiles") or {},
    )


# ---------------------------------------------------------------------------
# Phase 2: Layered Prompt Architecture (<merchant_rules> + TOOLS.md sync)
# ---------------------------------------------------------------------------


def test_layered_prompt_renders_merchant_rules_overlay_with_jinja():
    reg = PromptTemplateRegistry(agents_root=AGENTS_ROOT)
    reg._load_from_files()
    reg._loaded = True

    hydrated = reg.build_prompt(
        slug="whatsapp-support-agent",
        variables={
            "agent_name": "ندى — خدمة عملاء رويال",
            "company_name": "رويال",
        },
        merchant_rules="قاعدة خاصة بمتجر {{ company_name }}: ممنوع تأكيد تأجيل المندوب بدون طلب العميل، وباسم {{ agent_display_name }}.",
    )

    assert "<merchant_rules>" in hydrated.text
    assert "قاعدة خاصة بمتجر رويال: ممنوع تأكيد تأجيل المندوب بدون طلب العميل، وباسم ندى." in hydrated.text
    assert "ندى" in hydrated.text
    assert "ياسمين" not in hydrated.text


def test_layered_prompt_omits_merchant_rules_tag_when_empty():
    reg = PromptTemplateRegistry(agents_root=AGENTS_ROOT)
    reg._load_from_files()
    reg._loaded = True

    hydrated = reg.build_prompt(slug="whatsapp-support-agent", variables={"company_name": "TestStore"})
    assert "<merchant_rules>" not in hydrated.text


# ---------------------------------------------------------------------------
# Phase 3: Carrier Capabilities Auto-Gating
# ---------------------------------------------------------------------------


def test_capabilities_for_carriers_maps_providers_accurately():
    turbo_caps = capabilities_for_carriers({"TURBO"})
    assert {
        CARRIER_CAPABILITY_TICKETS,
        CARRIER_CAPABILITY_SHIPMENT_CHAT,
        CARRIER_CAPABILITY_AREA_MAP,
        CARRIER_CAPABILITY_LIVE_TRACK,
    }.issubset(turbo_caps)

    bosta_mega_caps = capabilities_for_carriers({"BOSTA", "MEGA"})
    assert CARRIER_CAPABILITY_LIVE_TRACK in bosta_mega_caps
    assert CARRIER_CAPABILITY_TICKETS not in bosta_mega_caps
    assert CARRIER_CAPABILITY_SHIPMENT_CHAT not in bosta_mega_caps
    assert CARRIER_CAPABILITY_AREA_MAP not in bosta_mega_caps

    manual_caps = capabilities_for_carriers({"MANUAL"})
    assert manual_caps == set()

    assert required_carrier_capability("shipping_ticket_create") == CARRIER_CAPABILITY_TICKETS
    assert required_carrier_capability("shipment_conversation_send") == CARRIER_CAPABILITY_SHIPMENT_CHAT
    assert required_carrier_capability("search_area_by_text") == CARRIER_CAPABILITY_AREA_MAP
    assert required_carrier_capability("shipment_track") is None
    assert required_carrier_capability("shipping_customer_answer") is None
    assert required_carrier_capability("order_lookup") is None


@pytest.mark.asyncio
async def test_bosta_only_company_hides_and_blocks_turbo_only_tools():
    registry = get_skill_registry()
    agent = _support_agent()

    # Dashboard turn for a Bosta-only company: no tickets, no shipment chat, no Turbo area map
    dash_ctx = PipelineContext(
        message="افتح تذكرة شحن للشحنة دي",
        thread_id="t_bosta_dash",
        company_id="comp_bosta_only",
        customer_id="merchant_1",
        agent=agent,
        channel="dashboard",
        is_customer_channel=False,
        external_memory_context={"chatMode": "manager"},
        active_carrier_capabilities=capabilities_for_carriers({"BOSTA"}),
    )
    offered = _filter_skills_for_agent(dash_ctx, registry)
    dicts = _build_skill_tool_dicts(offered, dash_ctx)
    names = {((t.get("function") or {}).get("name") or t.get("name")) for t in dicts}

    for turbo_only in (
        "shipping_ticket_create",
        "shipping_ticket_list",
        "shipping_ticket_reply",
        "shipment_conversation_list",
        "shipment_conversation_send",
        "search_area_by_text",
        "shipping_company_governorates",
    ):
        assert turbo_only not in names, f"{turbo_only} must be hidden for Bosta-only store"

    # Multi-carrier core tools stay intact!
    assert {
        "order_lookup",
        "shipment_track",
        "shipping_customer_answer",
        "shipping_rates",
        "return_requests_list",
        "return_courier_audit",
        "escalate_to_human",
    }.issubset(names)

    # Customer WhatsApp turn for Bosta-only company: strips all Turbo-only ticket/chat/area tools
    wa_ctx = PipelineContext(
        message="الشحنة واقفة",
        thread_id="t_bosta_wa",
        company_id="comp_bosta_only",
        customer_id="cust_1",
        agent=agent,
        channel="whatsapp",
        is_customer_channel=True,
        active_carrier_capabilities=capabilities_for_carriers({"BOSTA"}),
    )
    wa_dicts = _build_skill_tool_dicts(_filter_skills_for_agent(wa_ctx, registry), wa_ctx)
    wa_names = {((t.get("function") or {}).get("name") or t.get("name")) for t in wa_dicts}
    assert len(wa_names) <= 24
    for turbo_only in (
        "shipping_ticket_create",
        "shipping_ticket_list",
        "shipping_ticket_get",
        "shipment_conversation_get",
        "search_area_by_text",
    ):
        assert turbo_only not in wa_names, f"{turbo_only} must be hidden on Bosta-only WhatsApp"
    assert {"shipment_track", "shipping_customer_answer", "escalate_to_human"}.issubset(wa_names)

    # Execution defense-in-depth blocks hallucinated Turbo ticket creation
    res = await _execute_one_tool(
        wa_ctx,
        registry,
        {"function": {"name": "shipping_ticket_create", "arguments": '{"content":"تأخير","code":"BST-1"}'}},
    )
    assert res["status"] == "forbidden"
    assert res["result"]["error"] == "CARRIER_CAPABILITY_UNSUPPORTED"


@pytest.mark.asyncio
async def test_turbo_company_keeps_ticket_chat_and_area_tools():
    registry = get_skill_registry()
    agent = _support_agent()

    dash_ctx = PipelineContext(
        message="تابع تذاكر الشحن ومحادثات الشحنات",
        thread_id="t_turbo_dash",
        company_id="comp_swan",
        customer_id="merchant_1",
        agent=agent,
        channel="dashboard",
        is_customer_channel=False,
        external_memory_context={"chatMode": "manager"},
        active_carrier_capabilities=capabilities_for_carriers({"TURBO"}),
    )
    dicts = _build_skill_tool_dicts(_filter_skills_for_agent(dash_ctx, registry), dash_ctx)
    names = {((t.get("function") or {}).get("name") or t.get("name")) for t in dicts}
    assert {
        "shipping_ticket_create",
        "shipping_ticket_reply",
        "shipment_conversation_send",
        "search_area_by_text",
    }.issubset(names)


@pytest.mark.asyncio
async def test_get_company_carrier_capabilities_reads_db_and_caches(monkeypatch):
    invalidate_company_carriers()
    calls = {"n": 0}

    class _FakeRes:
        def __init__(self, row=None, rows=None):
            self._row = row
            self._rows = rows or []

        def first(self):
            return self._row

        def fetchall(self):
            return self._rows

    class _FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def execute(self, stmt, params=None):
            calls["n"] += 1
            sql = str(stmt)
            if "FROM public.companies" in sql:
                return _FakeRes(
                    row=SimpleNamespace(
                        turboEnabled=False,
                        turboApiKey=None,
                        turboMainClientCode=None,
                        bostaEnabled=True,
                        bostaApiKey="bosta_live_key",
                    )
                )
            return _FakeRes(
                rows=[
                    SimpleNamespace(providerKey="MEGA", integrationMode="LIVE"),
                    SimpleNamespace(providerKey="TURBO", integrationMode="DEMO"),  # DEMO must be ignored
                ]
            )

    import src.db.session as _db_mod

    monkeypatch.setattr(_db_mod, "async_session", lambda: _FakeSession())

    caps1 = await get_company_carrier_capabilities("comp_cache_test")
    assert caps1 == {CARRIER_CAPABILITY_LIVE_TRACK}
    assert calls["n"] == 2

    # Second call hits cache (zero extra DB queries)
    caps2 = await get_company_carrier_capabilities("comp_cache_test")
    assert caps2 == {CARRIER_CAPABILITY_LIVE_TRACK}
    assert calls["n"] == 2

    invalidate_company_carriers("comp_cache_test")


def test_base_agent_dedupes_db_rules_matching_agents_md_and_renders_distinct_rules():
    from src.agents.base import BaseAgent, BaseAgentConfig

    agents_md = "# قواعد التنسيق\nقاعدة قياسية من القالب"
    # Case 1: spawn_agent copied AGENTS.md verbatim into db_agent.rules -> must NOT duplicate into <merchant_rules>
    agent_dup = BaseAgent(
        BaseAgentConfig(
            id="a1",
            name="سارة — خدمة العملاء",
            role="SUPPORT",
            company_id="c1",
            template_slug="whatsapp-support-agent",
            persona={"company_name": "متجر النور"},
            instructions={"soul": "أهلاً أنا {{ agent_display_name }}", "agents": agents_md},
        )
    )
    agent_dup._db_rules = agents_md
    prompt_dup = agent_dup._get_system_prompt()
    assert "<merchant_rules>" not in prompt_dup

    # Case 2: distinct merchant rule overlay -> rendered cleanly inside <merchant_rules>
    agent_custom = BaseAgent(
        BaseAgentConfig(
            id="a2",
            name="سارة — خدمة العملاء",
            role="SUPPORT",
            company_id="c1",
            template_slug="whatsapp-support-agent",
            persona={
                "company_name": "متجر النور",
                "merchantRules": "ممنوع تأكيد تأجيل المندوب بدون موافقة العميل في {{ company_name }}.",
            },
            instructions={"soul": "أهلاً أنا {{ agent_display_name }}", "agents": agents_md},
        )
    )
    prompt_custom = agent_custom._get_system_prompt()
    assert "<merchant_rules>" in prompt_custom
    assert "ممنوع تأكيد تأجيل المندوب بدون موافقة العميل في متجر النور." in prompt_custom


@pytest.mark.asyncio
async def test_channel_profile_preserves_load_skill_when_agent_has_skills():
    from unittest.mock import AsyncMock
    from pydantic import BaseModel

    class _LoadSkillInput(BaseModel):
        skill_id: str

    agent = _support_agent()
    wa_ctx = PipelineContext(
        message="عايز ألغي الأوردر",
        thread_id="t_skill_loader",
        company_id="comp_1",
        customer_id="cust_1",
        agent=agent,
        channel="whatsapp",
        is_customer_channel=True,
    )
    fake_load = AsyncMock(return_value={"skill": "order-cancellation", "loaded": True})
    fake_registry = SimpleNamespace(
        resolve=lambda name: SimpleNamespace(name=name, func=fake_load, input_model=_LoadSkillInput)
        if name == "load_skill"
        else None,
        get_all_tools=lambda: [SimpleNamespace(name="load_skill"), SimpleNamespace(name="whatsapp_send")],
    )
    res = await _execute_one_tool(
        wa_ctx,
        fake_registry,
        {"function": {"name": "load_skill", "arguments": '{"skill_id":"order-cancellation"}'}},
    )
    assert res["status"] == "success"
    fake_load.assert_awaited_once()


def test_admin_agent_schemas_accept_merchant_rules():
    from src.api.admin.agents_schemas import AgentFilesSaveRequest, AgentUpdate

    u = AgentUpdate(merchantRules="لا توجد خصومات إضافية")
    assert u.merchantRules == "لا توجد خصومات إضافية"

    f = AgentFilesSaveRequest(merchantRules="استبدال خلال 14 يوم")
    assert f.merchantRules == "استبدال خلال 14 يوم"

