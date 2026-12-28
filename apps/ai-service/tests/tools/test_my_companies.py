"""One question over several companies: only the asker's own, only as a manager there, and only reads."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

import src.tools.registry as registry
from src.pipeline.agent_scope import asking_user, asking_user_scope
from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _execute_one_tool, _filter_skills_for_agent
from src.skills.registry import get_skill_registry
from src.tools.definitions import my_companies
from src.tools.definitions.my_companies import MyCompaniesReadInput, _pick, my_companies_read
from src.tools.runtime_inventory import merge_role_shipping_tools

TOOL = "my_companies_read"


def _company(cid, name, role, currency="EGP"):
    return {"id": cid, "name": name, "currency": currency, "role": role}


MINE = [
    _company("agency", "وكالتي", "OWNER"),
    _company("swan", "سوان", "MANAGER"),
    _company("flora", "فلورا", "COMPANY_ADMIN", "SAR"),
    _company("shop", "متجر العمل", "AGENT"),
]


@pytest.fixture
def reads(monkeypatch):
    """Memberships per user, and what each company's sales read gives. Returns the companies that were read."""
    seen = []

    async def _fake_memberships(user_id):
        return MINE if user_id == "u1" else []

    async def _fake_sales(input_data):
        seen.append(input_data.company_id)
        if input_data.company_id == "flora":
            raise RuntimeError("password=secret timeout")
        return {"revenue": "100", "period": input_data.period}

    monkeypatch.setattr(my_companies, "_memberships", _fake_memberships)
    monkeypatch.setattr("src.tools.definitions.sales.sales_revenue", _fake_sales)
    return seen


def _ctx(*, channel="dashboard", user="u1", company="agency", memory=None, asking=None, tools=(TOOL, "sales_revenue")):
    agent = SimpleNamespace(
        id="a1", name="سليم", role="EXECUTIVE_ASSISTANT", allowed_tools=list(tools),
        allowed_skills=[], config={}, forbidden_tools=None,
    )
    return PipelineContext(
        message="مبيعات كل شركاتي", thread_id="t1", company_id=company, customer_id=user, channel=channel,
        is_customer_channel=channel == "whatsapp", agent=agent, external_memory_context=memory or {}, asking_user_id=asking,
    )


async def _run(ctx, **arguments):
    call = {"function": {"name": TOOL, "arguments": json.dumps({"report": "sales", **arguments})}}
    return await _execute_one_tool(ctx, get_skill_registry(), call)


async def test_reads_only_the_companies_the_asker_manages(reads):
    result = (await _run(_ctx()))["result"]
    assert sorted(reads) == ["agency", "flora", "swan"]
    assert [(r["company"], r["currency"]) for r in result["results"]] == [("وكالتي", "EGP"), ("سوان", "EGP")]
    # A company that failed is named, and its internal error stays inside.
    assert result["could_not_read"] == ["فلورا"]
    assert result["not_a_manager_in"] == ["متجر العمل"]
    assert "secret" not in json.dumps(result)


async def test_the_model_cannot_name_another_person_or_company(reads):
    result = (await _run(_ctx(user="stranger"), user_id="u1", company_id="agency"))["result"]
    assert result["error"] == "OWNER_OF_OPEN_COMPANY_ONLY"
    result = (await _run(_ctx(), companies=["متجر العمل"]))["result"]
    assert result["error"] == "COMPANY_NOT_CLEAR"
    result = (await _run(_ctx(), companies=["شركة منافسة"]))["result"]
    assert result["error"] == "COMPANY_NOT_CLEAR"
    assert reads == []


@pytest.mark.parametrize("company", ["swan", "flora", "shop"])
async def test_refuses_where_other_owners_would_read_the_chat(reads, company):
    assert (await _run(_ctx(company=company)))["result"]["error"] == "OWNER_OF_OPEN_COMPANY_ONLY"
    assert reads == []


@pytest.mark.parametrize(
    "ctx",
    [
        {"channel": "whatsapp"},
        {"channel": "WHATSAPP_ADMIN"},
        {"channel": "external_api"},
        {"channel": "web_chat"},
        {"user": "anonymous"},
        {"memory": {"chatMode": "customer_preview"}},
    ],
)
async def test_only_a_signed_in_user_in_the_dashboard_or_app(reads, ctx):
    context = _ctx(**ctx)
    assert TOOL not in {s.name for s in _filter_skills_for_agent(context, get_skill_registry())}
    result = await _run(context)
    assert result["status"] in ("forbidden", "failed")
    assert reads == []


async def test_is_offered_in_the_dashboard():
    assert TOOL in {s.name for s in _filter_skills_for_agent(_ctx(), get_skill_registry())}


async def test_every_other_way_to_run_a_tool_has_no_asker(reads):
    assert asking_user() is None
    result = await my_companies_read(MyCompaniesReadInput(report="sales"))
    assert result["error"] == "SIGNED_IN_USER_REQUIRED"
    await _run(_ctx())
    assert asking_user() is None


async def test_every_report_runs_a_known_read(monkeypatch, reads):
    ran = []

    def _record(name, answer=None):
        async def _fake(input_data):
            ran.append((name, input_data))
            return answer or {"ok": 1}

        return _fake

    for path in (
        "sales.company_snapshot", "sales.sales_revenue", "order.order_summary", "order.order_recent_list",
        "product.product_low_stock", "product.product_top_selling", "store_suite.unanswered_conversations_check",
        "channel_audit.inspect_channel_conversations",
    ):
        monkeypatch.setattr(f"src.tools.definitions.{path}", _record(path))
    reports = [r for r in MyCompaniesReadInput.model_fields["report"].annotation.__args__ if r != "companies"]
    with asking_user_scope("u1", "agency"):
        for report in reports:
            extra = {"conversation_id": "wa_1"} if report == "conversation" else {}
            result = await my_companies_read(MyCompaniesReadInput(report=report, companies=["سوان"], **extra))
            assert result["success"], report
        await my_companies_read(MyCompaniesReadInput(report="conversations", companies=["سوان"], query="مقاس"))
    assert len(ran) == len(reports) + 1
    assert {i.company_id for _, i in ran} == {"swan"}
    writes = registry.WRITE_TOOL_NAMES | registry.DIRECT_WRITE_TOOL_NAMES
    assert not {name.split(".")[1] for name, _ in ran} & writes
    assert [i.action for n, i in ran if n.startswith("channel_audit")] == ["list", "read", "search_messages"]


async def test_one_conversation_needs_one_company(reads):
    with asking_user_scope("u1", "agency"):
        result = await my_companies_read(MyCompaniesReadInput(report="conversation", conversation_id="wa_1"))
    assert result["error"] == "ONE_CONVERSATION_ONLY"


def test_names_are_matched_as_people_type_them():
    companies = [_company("1", "أزياء سارة", "OWNER"), _company("2", "ازياء منى", "OWNER"), _company("3", "Swan", "OWNER")]
    assert [c["id"] for c in _pick(companies, ["ازياء ساره", "swan"])[0]] == ["1", "3"]
    assert _pick(companies, ["ازياء"]) == ([], ["ازياء"])
    assert _pick(companies, ["  "]) == ([], ["  "])


@pytest.mark.parametrize("role", ["EXECUTIVE_ASSISTANT", "AGENCY_MANAGER"])
def test_agents_hired_before_it_shipped_get_it(role):
    assert TOOL in merge_role_shipping_tools(["company_snapshot"], role)
    assert TOOL not in merge_role_shipping_tools(["company_snapshot"], "SUPPORT")


async def test_an_old_chat_is_found_only_by_who_may_open_it(monkeypatch):
    """An owner's chat can hold their other companies' figures; the search must follow the chat list's rule."""
    from src.tools.definitions.session_search import SessionSearchInput, session_search

    ran = []

    class _Session:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def execute(self, sql, params):
            ran.append((str(sql), params))
            return SimpleNamespace(fetchall=lambda: [])

    monkeypatch.setattr("src.db.session.async_session", lambda: _Session())
    with asking_user_scope("mgr", "agency"):
        await session_search(SessionSearchInput(query="مبيعات", company_id="agency"))
    sql, params = next(row for row in ran if "agent_studio_sessions" in row[0])
    assert 's."userId" = :asker' in sql
    assert params["asker"] == "mgr"


async def test_a_linked_phone_asks_any_agent_on_that_number(reads):
    # The agent on a sales number was never given the tool.
    ctx = _ctx(channel="WHATSAPP_ADMIN", user="customer-row", asking="u1", tools=("product_search", "knowledge_search"))
    assert TOOL in {s.name for s in _filter_skills_for_agent(ctx, get_skill_registry())}
    result = await _run(ctx)
    assert result["status"] == "success"
    assert sorted(reads) == ["agency", "flora", "swan"]


@pytest.mark.parametrize("channel", ["whatsapp", "web_chat", "messenger"])
async def test_the_linked_user_id_means_nothing_on_a_customer_channel(reads, channel):
    ctx = _ctx(channel=channel, asking="u1")
    assert TOOL not in {s.name for s in _filter_skills_for_agent(ctx, get_skill_registry())}
    assert (await _run(ctx))["status"] in ("forbidden", "failed")
    assert reads == []


async def test_the_owner_channel_without_a_link_reads_nothing(reads):
    """Recognised by the phone saved on their account only, which other companies' admins can edit."""
    ctx = _ctx(channel="WHATSAPP_ADMIN", user="u1", memory={"asking_user_id": "u1", "askingUserId": "u1"})
    assert TOOL not in {s.name for s in _filter_skills_for_agent(ctx, get_skill_registry())}
    assert (await _run(ctx))["status"] in ("forbidden", "failed")
    assert reads == []


async def test_the_chat_endpoint_takes_the_asker_from_the_header_only(monkeypatch):
    import inspect

    from src.api import chat

    source = inspect.getsource(chat.chat)
    assert 'asking_user_id=request.headers.get("X-Asking-User-Id") or None' in source
    assert "asking_user_id" not in chat.ChatRequest.model_fields
