"""A preview answers like a real chat and saves, sends and announces nothing."""
from __future__ import annotations

import ast
import inspect
import json
import re
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

import src.db.session as db_session
import src.tools.backend_client as backend_module
import src.tools.registry  # noqa: F401 - loads every tool and its facts
from src.api.admin import agents as agents_api
from src.llm.client import ProviderResponse
from src.pipeline.context import PipelineContext
from src.pipeline.stages import skills_pipeline as sp
from src.skills.register_all import ALL_SKILLS
from src.skills.registry import get_skill_registry
from src.tools.catalog import build_catalog_function_tool
from src.tools.facts import TOOL_FACTS, facts_of

PREVIEW = {"external_memory_context": {"chatMode": "customer_preview"}}
LOOKS_ONLY = sorted(name for name, facts in TOOL_FACTS.items() if facts.access == "read")
DOES_SOMETHING = sorted(name for name, facts in TOOL_FACTS.items() if facts.access != "read")


def _ctx(channel: str = "store_chat", **extra) -> PipelineContext:
    agent = SimpleNamespace(id="a1", name="ياسمين", role="SALES", allowed_tools=[], allowed_skills=[], forbidden_tools=[], config={})
    return PipelineContext(
        message="عايز أكلم حد", thread_id="agentchat_1", company_id="co1", customer_id="preview_u1", agent=agent, channel=channel, **extra,
    )


@pytest.fixture(autouse=True)
def _offline(monkeypatch):
    async def quiet(*args, **kwargs):
        return None

    monkeypatch.setattr(sp, "is_tool_blocked", quiet)
    monkeypatch.setattr(sp, "_record_tool_call_telemetry", quiet)
    monkeypatch.setattr("src.tools.repositories.audit_repository.log_agent_audit_event", quiet)


async def _call(name: str, ctx: PipelineContext, **args):
    """Call one tool through the real gate, with a stand-in for what it does. Returns the answer and how often it ran."""
    real = get_skill_registry().resolve(name)
    func = AsyncMock(return_value={"success": True, "from": "the tool"})
    checks_itself = TOOL_FACTS[name].refuses is not None
    tool = SimpleNamespace(name=name, func=func, input_model=real.input_model if checks_itself else dict, approval_mode=getattr(real, "approval_mode", "never_require"))
    registry = SimpleNamespace(resolve=lambda _name: tool)
    answer = await sp._execute_one_tool(ctx, registry, {"function": {"name": name, "arguments": json.dumps(args)}})
    return answer, func.await_count


@pytest.mark.parametrize("mode", [PREVIEW, {"dry_run": True}, {"dry_run": True, "is_customer_channel": True}], ids=["preview", "dry_run", "dry_run_live"])
async def test_a_tool_that_does_something_never_runs_in_a_preview(mode):
    assert len(DOES_SOMETHING) > 150
    for name in DOES_SOMETHING:
        answer, ran = await _call(name, _ctx(**mode), action="create")
        assert ran == 0, name
        assert answer["status"] != "awaiting_approval", name  # a draft is a saved row, and its notice reaches the owner's phone


@pytest.mark.parametrize("name", ["escalate_to_human", "knowledge_ask_merchant", "ask_merchant", "support_complaint", "order_postpone", "handoff_to_agent"])
async def test_the_agent_hears_it_worked_and_a_real_customer_still_gets_it(name):
    answer, ran = await _call(name, _ctx(**PREVIEW))
    assert (ran, answer["status"], answer["result"]["simulated"]) == (0, "success", True)

    answer, ran = await _call(name, _ctx("whatsapp", is_customer_channel=True))
    assert (ran, answer["result"]) == (1, {"success": True, "from": "the tool"})


@pytest.mark.parametrize("channel", ["store_chat", "dashboard"])
def test_a_preview_offers_what_a_real_customer_chat_offers(channel):
    """Order taking looked different in a preview as long as its tools were hidden there."""
    def offered(ctx):
        ctx.agent.allowed_tools = sorted(TOOL_FACTS)
        found = sp._filter_skills_for_agent(ctx, get_skill_registry())
        return {(spec.get("function") or spec)["name"] for spec in sp._build_skill_tool_dicts(found, ctx)} - {"escalate_to_human"}

    preview = offered(_ctx(channel, **PREVIEW))
    assert {"order_create_pending", "order_confirm", "order_cancel", "shipping_ticket_create"} <= preview
    assert preview == offered(_ctx("store_chat", is_customer_channel=True))


@pytest.mark.parametrize(("name", "waits"), [
    ("order_confirm", False), ("shipping_ticket_create", False), ("discount_create", True), ("order_cancel", True),
])
async def test_what_waits_for_the_team_in_a_real_chat_waits_in_a_preview(name, waits):
    ctx = _ctx(**PREVIEW)
    ctx.agent.config = {"approval_mode": "open"}  # lets an agent act alone with staff, never with a customer
    answer, ran = await _call(name, ctx)
    assert (ran, answer["status"], answer["result"]["simulated"]) == (0, "success", True)
    assert ("waits for the team's approval" in answer["result"]["message"]) is waits
    assert answer["result"]["number"] in answer["result"]["message"]


async def test_an_incomplete_order_is_turned_down_in_a_preview_too():
    incomplete = {k: v for k, v in ORDER.items() if k != "address"}
    call = {"function": {"name": "order_create_pending", "arguments": json.dumps(incomplete)}}
    answer = await sp._execute_one_tool(_ctx(**PREVIEW), get_skill_registry(), call)
    assert answer["status"] == "failed" and answer["result"]["missingFields"] == ["address"]


async def test_what_only_looks_still_runs_in_a_preview():
    for name, args in (("product_search", {}), ("shipping_customer_answer", {}), ("store_capability", {"action": "search"})):
        answer, ran = await _call(name, _ctx(**PREVIEW), **args)
        assert (ran, answer["status"]) == (1, "success"), name
    _, ran = await _call("store_capability", _ctx(**PREVIEW), action="execute")
    assert ran == 0


async def test_wrong_arguments_are_refused_as_in_a_real_chat():
    call = {"function": {"name": "escalate_to_human", "arguments": "{}"}}
    answer = await sp._execute_one_tool(_ctx(**PREVIEW), get_skill_registry(), call)
    assert answer["status"] == "error" and "reason" in answer["error"]


@pytest.mark.parametrize(("risk", "runs"), [("read", True), ("direct_write", False), ("write", False)])
async def test_a_tool_from_the_database_catalog_runs_only_if_it_reads(monkeypatch, risk, runs):
    """These come without facts. «returns_request_review» is one: a support agent's preview opened an approval for the owner."""
    executed = AsyncMock(return_value={"success": True})
    monkeypatch.setattr("src.tools.catalog.execute_catalog_tool", executed)
    row = SimpleNamespace(name="bridge_x", description_en="x", risk_level=risk, input_schema={"type": "object", "properties": {}})
    tool = build_catalog_function_tool(row)
    assert facts_of(tool.name) is None
    call = {"function": {"name": tool.name, "arguments": "{}"}}
    answer = await sp._execute_one_tool(_ctx(**PREVIEW), SimpleNamespace(resolve=lambda _name: tool), call)
    assert executed.await_count == int(runs)
    assert answer["status"] == "success"


ORDER = {
    "customer_name": "عميل تجربة", "customer_phone": "01000000000", "governorate": "القاهرة", "address": "شارع التجربة 1",
    "items": [{"product_name": "كوتشي", "variant": "أسود 42", "quantity": 1}],
}


@pytest.mark.parametrize(("tool", "args", "reply"), [
    ("order_create_pending", ORDER, "طلب حضرتك اتسجل برقم TEST-1001 ومستني تأكيد المتجر."),
    ("escalate_to_human", {"reason": "عايز يكلم موظف"}, "حاضر، حد من فريقنا هيتواصل مع حضرتك قريب."),
    ("knowledge_ask_merchant", {"customer_question": "عندكم فرع في أسوان؟"}, "هتأكد من المعلومة دي وأرجع لحضرتك."),
])
async def test_a_whole_preview_turn_leaves_no_trace(monkeypatch, tool, args, reply):
    """The real tools, with a database and a backend that fail the test when touched."""
    touched: list[str] = []

    async def call(self, method, path, **kwargs):
        touched.append(f"{method} {path}")
        return {}

    async def session():
        touched.append("database")
        yield AsyncMock()

    def order_session():
        touched.append("database")
        raise ConnectionError

    async def nothing(*a, **k):
        return ""

    async def no_history(self, ctx, limit=50):
        return []

    call_it = [{"id": "c1", "type": "function", "function": {"name": tool, "arguments": json.dumps(args)}}]
    read_by_model: list[list[dict]] = []

    async def first_call(ctx, system_prompt, skills):
        return ProviderResponse(text="", tool_calls=call_it)

    async def next_call(ctx, messages, tools=None, tool_choice=None):
        read_by_model.append(messages)
        return ProviderResponse(text=reply)

    monkeypatch.setattr(backend_module.BackendClient, "_request", call)
    monkeypatch.setattr(db_session, "get_session", session)
    monkeypatch.setattr("src.tools.definitions.order_pending._db_mod", SimpleNamespace(async_session=order_session))
    monkeypatch.setattr("src.context.assembler.ContextAssembler.fetch_message_history", no_history)
    monkeypatch.setattr(sp, "_build_conversation_guard", nothing)
    monkeypatch.setattr(sp, "_llm_call", first_call)
    monkeypatch.setattr(sp, "_raw_llm_call", next_call)

    async def turn(ctx):
        ctx.agent.allowed_tools = [tool]
        touched.clear()
        return await sp.process_with_skills(ctx)

    ctx = await turn(_ctx(**PREVIEW))
    assert ctx.final_reply == reply
    assert '"simulated": true' in read_by_model[0][-1]["content"]
    assert [t for t in touched if not t.startswith("GET ")] == []

    await turn(_ctx("whatsapp", is_customer_channel=True))  # the same turn with a real customer does leave one
    assert [t for t in touched if not t.startswith("GET ")]


@pytest.mark.parametrize(("memory", "recorded"), [({"chatMode": "customer_preview"}, 0), ({"chatMode": "manager"}, 1)])
async def test_a_preview_is_not_recorded_as_the_shipping_agents_work(monkeypatch, memory, recorded):
    agent = SimpleNamespace(
        id="a1", role="SHIPPING", template_slug="shipping-agent", config=SimpleNamespace(provider="DEEPSEEK"), ensure_client=AsyncMock(),
        process_task=AsyncMock(return_value={"status": "OK", "result": {"reply": "شحنتك في الطريق.", "tools": []}}),
    )
    record = AsyncMock()
    monkeypatch.setattr(agents_api, "_load_chat_agent", AsyncMock(return_value=agent))
    monkeypatch.setattr(agents_api, "_record_shipping_agent_run", record)
    body = agents_api.AgentChatRequest(company_id="co1", agent_id="a1", message="فين شحنتي", thread_id="t1", channel="store_chat", memory_context=memory)
    await agents_api.chat_with_agent(body, AsyncMock())
    assert record.await_count == recorded


# ── A preview trusts the word "read", so it has to be true ────────────────────

# Looked at one by one: they send a POST to ask a question, and it changes nothing.
ASKS_WITH_A_POST = {
    "agency_partner_agents_list", "browser_extract_table", "browser_list_tabs", "browser_read_page", "competitor_read_store", "coupon_validate",
    "desktop_browser_screenshot", "desktop_browser_snapshot", "desktop_local_mcp_list", "desktop_workspace_list", "desktop_workspace_read",
    "google_calendar_list", "google_drive_list", "google_sheets_read", "product_search", "remote_mcp_tools_list", "web_search",
}
WRITES = re.compile(r'"(?:POST|PUT|PATCH|DELETE)"|\.(?:post|put|patch|delete)\(|\.commit\(|session\.add\(|INSERT INTO|DELETE FROM|UPDATE\s+[\w."]+\s+SET')


def _functions(module) -> dict[str, str]:
    source = inspect.getsource(module)
    return {
        node.name: ast.get_source_segment(source, node) or ""
        for node in ast.walk(ast.parse(source)) if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef)
    }


def test_a_tool_that_says_it_only_looks_does_not_write():
    """Follows a tool through its own file and the backend client. Found nine that saved what they had read, 2027-01-01."""
    files: dict[str, dict[str, str]] = {}
    writing_requests = {name for name, body in _functions(backend_module).items() if WRITES.search(body)} - {"_request", "request_capability"}
    skills = {skill.name: skill.handler for skill in ALL_SKILLS}
    suspects = set()
    for name in LOOKS_ONLY:
        func = inspect.unwrap(skills[name] if name in skills else get_skill_registry().resolve(name).func)
        if func.__module__ not in files:
            files[func.__module__] = _functions(sys.modules[func.__module__])
        known, todo, seen = files[func.__module__], [func.__name__], set()
        while todo:
            current = todo.pop()
            if current in seen or current not in known:
                continue
            seen.add(current)
            body = known[current]
            if WRITES.search(body) or writing_requests & set(re.findall(r"\.(\w+)\(", body)):
                suspects.add(name)
            todo += re.findall(r"\b(\w+)\s*\(", body)
    assert suspects - ASKS_WITH_A_POST == set(), 'it saves or sends something: its facts must say "light", "direct" or "approval"'
