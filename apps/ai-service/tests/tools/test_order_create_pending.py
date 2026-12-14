"""order_create_pending — the strict chat-order path.

Covers the merchant contract (Ahmed Gad, 2026-12-14): complete data or a clear
rejection, PENDING only, a duplicate guard, and an activity-log row carrying the
agent and the conversation.
"""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from pathlib import Path
from types import SimpleNamespace

import pytest

from src.pipeline.agent_scope import agent_scope
from src.tools.repositories.order_repository import (
    OrderRepository,
    _items_fingerprint,
    normalize_egyptian_mobile,
)

CID = "cmttxw3hg1wq4ju430g8muja0"
CONV = "cmx4p9k4j011djumr79j5s0el"
AGENT_NAME = "ياسمين — مسؤولة الدعم الفني"


class _Result:
    def __init__(self, rows=(), scalar=None):
        self._rows = list(rows)
        self._scalar = scalar

    def first(self):
        return self._rows[0] if self._rows else None

    def all(self):
        return list(self._rows)

    def scalar_one_or_none(self):
        return self._scalar


class _FakeSession:
    """Async session stub that answers by SQL text and records every write."""

    def __init__(self, *, settings=None, duplicates=(), duplicate_items=(), customer=None,
                 conversation=None, agent_name=None, product=None, next_num=130):
        self.settings = settings
        self.duplicates = list(duplicates)
        self.duplicate_items = list(duplicate_items)
        self.customer = customer
        self.conversation = conversation
        self.agent_name = agent_name
        self.product = product
        self.next_num = next_num
        self.writes: list[tuple[str, dict]] = []
        self.reads: list[tuple[str, dict]] = []
        self.committed = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    @asynccontextmanager
    async def begin_nested(self):
        yield

    async def commit(self):
        self.committed = True

    async def execute(self, statement, params=None):
        sql = str(statement)
        params = dict(params or {})
        if sql.lstrip().startswith(("INSERT", "UPDATE")):
            self.writes.append((sql, params))
            return _Result()
        self.reads.append((sql, params))
        if "FROM companies" in sql:
            return _Result([SimpleNamespace(settings=json.dumps(self.settings) if self.settings else None)])
        if "FROM orders o" in sql:
            return _Result(self.duplicates)
        if "FROM order_items" in sql:
            return _Result(self.duplicate_items)
        if "FROM customers" in sql:
            return _Result([self.customer] if self.customer else [])
        if "pg_advisory_xact_lock" in sql:
            return _Result()
        if "AS next_num" in sql:
            return _Result([SimpleNamespace(next_num=self.next_num)])
        if "FROM conversations" in sql:
            return _Result([SimpleNamespace(id=self.conversation)] if self.conversation else [])
        if "FROM ai.agents" in sql:
            return _Result([SimpleNamespace(name=self.agent_name)] if self.agent_name else [])
        if "FROM products" in sql:
            return _Result([self.product] if self.product else [])
        return _Result()

    def written(self, marker: str) -> list[dict]:
        return [params for sql, params in self.writes if marker in sql]


def _product(price=1200.0):
    return SimpleNamespace(id="prod_1", sku="HF-120", price=price)


ORDER = {
    "customer_name": "سيد بدر",
    "customer_phone": "01005023195",
    "governorate": "الدقهلية",
    "address": "شارع 23 يوليو",
    "items": [{"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": 3, "unit_price": None}],
    "conversation_id": CONV,
    "agent_id": "agent_1",
    "agent_name": "not-the-profile-name",
}


# ── phone / fingerprint helpers ──────────────────────────────────────────────


@pytest.mark.parametrize("raw", ["01005023195", "٠١٠٠٥٠٢٣١٩٥", "+20 100 502 3195", "201005023195"])
def test_normalizes_every_spelling_of_an_egyptian_mobile(raw):
    assert normalize_egyptian_mobile(raw) == "01005023195"


@pytest.mark.parametrize("raw", ["", None, "12345", "01312345678", "0100502319", "ahmed"])
def test_rejects_anything_that_is_not_an_egyptian_mobile(raw):
    assert normalize_egyptian_mobile(raw) is None


def test_fingerprint_ignores_order_diacritics_and_digit_spelling():
    messy = [
        {"product_name": "حِجْـر الخفاف", "variant": "ألوان", "quantity": "٣"},
        {"product_name": "كرتونة", "variant": "أسود", "quantity": 1},
    ]
    clean = [
        {"product_name": "كرتونة", "variant": "أسود", "quantity": 1},
        {"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": 3},
    ]
    assert _items_fingerprint(messy) == _items_fingerprint(clean)
    assert _items_fingerprint(messy) != _items_fingerprint(clean[:1])


# ── tool: validation gate ───────────────────────────────────────────────────


def _input(**overrides):
    from src.tools.definitions.order_pending import OrderCreatePendingInput

    payload = {
        "customer_name": "سيد بدر",
        "customer_phone": "01005023195",
        "governorate": "الدقهلية",
        "address": "شارع 23 يوليو",
        "items": [{"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": 3}],
        "conversation_id": CONV,
        "company_id": CID,
    }
    payload.update(overrides)
    return OrderCreatePendingInput(**payload)


@pytest.fixture
def _no_db(monkeypatch):
    """Any attempt to open a session fails the test: rejections must not touch it."""
    def _boom():
        raise AssertionError("a rejected order must not open a DB session")

    monkeypatch.setattr("src.db.session.async_session", _boom)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "overrides, missing",
    [
        ({"customer_name": "  "}, ["customer_name"]),
        ({"customer_phone": "01312345678"}, ["customer_phone"]),
        ({"governorate": ""}, ["governorate"]),
        ({"address": None}, ["address"]),
        ({"items": []}, ["items"]),
        ({"items": [{"product_name": "حجر الخفاف", "quantity": 3}]}, ["items[0].variant"]),
        ({"items": [{"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": 0}]}, ["items[0].quantity"]),
        ({"items": [{"variant": "ألوان", "quantity": 3}]}, ["items[0].product_name"]),
        ({"conversation_id": ""}, ["conversation_id"]),
    ],
)
async def test_incomplete_payload_is_rejected_before_the_database(_no_db, overrides, missing):
    from src.tools.definitions.order_pending import order_create_pending

    result = await order_create_pending(_input(**overrides))
    assert result["success"] is False
    assert result["errorCode"] == "MISSING_FIELDS"
    assert result["missingFields"] == missing
    assert result["error"].startswith("الأوردر اترفض ومتسجلش")


@pytest.mark.asyncio
async def test_rejection_names_the_missing_data_in_arabic(_no_db):
    from src.tools.definitions.order_pending import order_create_pending

    result = await order_create_pending(_input(governorate="", customer_phone="12345"))
    assert result["missingFields"] == ["governorate", "customer_phone"]
    assert "المحافظة" in result["error"]
    assert "11 رقم" in result["error"]
    assert "متسجلش الأوردر غير لما تكتمل" in result["error"]

    item = await order_create_pending(_input(items=[{"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": 0}]))
    assert "الصنف 1: الكمية" in item["error"]


@pytest.mark.asyncio
async def test_rejection_without_any_company(_no_db):
    from src.tools.definitions.order_pending import order_create_pending

    result = await order_create_pending(_input(company_id=None))
    assert result["success"] is False
    assert result["errorCode"] == "MISSING_COMPANY"


@pytest.mark.asyncio
async def test_oversized_basket_is_rejected_instead_of_trimmed(_no_db):
    from src.tools.definitions.order_pending import MAX_ITEMS, order_create_pending

    items = [{"product_name": f"منتج {n}", "variant": "نوع", "quantity": 1} for n in range(MAX_ITEMS + 1)]
    result = await order_create_pending(_input(items=items))
    assert result["success"] is False
    assert result["errorCode"] == "TOO_MANY_ITEMS"
    assert str(MAX_ITEMS) in result["error"]


def test_no_status_field_exists_for_the_agent_to_confirm():
    from src.tools.definitions.order_pending import OrderCreatePendingInput

    assert "status" not in OrderCreatePendingInput.model_fields


def test_input_coerces_arabic_digits_and_a_single_item_object():
    from src.tools.definitions.order_pending import OrderCreatePendingInput

    parsed = OrderCreatePendingInput(items={"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": "٣"})
    assert parsed.items[0].quantity == 3

    unparsable = OrderCreatePendingInput(items=[{"product_name": "x", "variant": "y", "quantity": "٣ كراتين"}])
    assert unparsable.items[0].quantity is None


# ── tool + repository: the order that lands ─────────────────────────────────


@pytest.mark.asyncio
async def test_registers_a_pending_order_with_items_and_audit(monkeypatch):
    from src.tools.definitions.order_pending import order_create_pending

    session = _FakeSession(customer=SimpleNamespace(id="cust_1"), conversation=CONV,
                           agent_name=AGENT_NAME, product=_product())
    monkeypatch.setattr("src.db.session.async_session", lambda: session)

    with agent_scope("agent_1", "SUPPORT"):
        result = await order_create_pending(_input(items=[
            {"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": 3},
            {"product_name": "حجر الخفاف", "variant": "أسود", "quantity": 2, "unit_price": 1150},
        ]))

    assert result["created"] is True
    assert result["success"] is True
    assert result["orderNumber"] == "130"
    assert result["orderStatus"] == "PENDING"
    assert result["statusLabel"] == "قيد الانتظار"
    assert result["message"].startswith("الأوردر اتسجل برقم 130")
    assert "متقولش إنه مؤكد" in result["message"]

    order, = session.written("INSERT INTO orders")
    order_sql = next(sql for sql, _ in session.writes if "INSERT INTO orders" in sql)
    assert "'PENDING', 'PENDING'" in order_sql  # status and paymentStatus are SQL literals
    assert "'ai_conversation'" in order_sql  # source = محادثة
    assert "status" not in order  # nothing the agent could push to CONFIRMED
    assert order["conv_id"] == CONV
    assert order["created_by_name"] == AGENT_NAME  # the profile name wins
    assert order["cphone"] == "01005023195"
    assert order["cname"] == "سيد بدر" and order["gov"] == "الدقهلية"
    assert json.loads(order["saddr"]) == {
        "governorate": "الدقهلية", "city": "الدقهلية", "address": "شارع 23 يوليو",
        "phone": "01005023195", "country": "مصر",
    }
    assert json.loads(order["meta"])["createdByAgent"] == {"id": "agent_1", "name": AGENT_NAME}
    assert order["total"] == 3 * 1200.0 + 2 * 1150.0

    lines = session.written("INSERT INTO order_items")
    assert [(i["variant"], i["qty"], i["price"], i["pid"]) for i in lines] == [
        ("ألوان", 3, 1200.0, "prod_1"),  # nothing quoted → catalog price
        ("أسود", 2, 1150.0, "prod_1"),   # the price told to the customer wins
    ]
    assert [i["priceSource"] for i in result["items"]] == ["catalog", "agent"]

    (audit_sql, audit), = [row for row in session.writes if "INSERT INTO activity_logs" in row[0]]
    assert "'ORDER_CREATED_BY_AGENT'" in audit_sql and "'ORDERS'" in audit_sql
    assert audit["oid"] == order["id"]
    assert AGENT_NAME in audit["desc"] and CONV in audit["desc"] and "130" in audit["desc"]
    assert json.loads(audit["meta"]) == {
        "orderNumber": "130", "status": "PENDING", "conversationId": CONV,
        "agentId": "agent_1", "agentName": AGENT_NAME, "customerPhone": "01005023195",
        "items": [{"productName": "حجر الخفاف", "variant": "ألوان", "quantity": 3},
                  {"productName": "حجر الخفاف", "variant": "أسود", "quantity": 2}],
        "source": "agent_conversation",
    }
    assert session.committed is True


@pytest.mark.asyncio
async def test_same_phone_and_items_inside_the_window_is_not_registered_twice():
    existing = SimpleNamespace(id="ord_old", orderNumber="77", status="PENDING")
    session = _FakeSession(
        duplicates=[existing],
        duplicate_items=[SimpleNamespace(orderId="ord_old", productName="حِجر الخفاف", productColor="ألوان", quantity=3)],
        settings={"duplicateOrderSettings": {"windowMinutes": 240}},
    )

    result = await OrderRepository(session).create_pending_order(CID, **ORDER)

    assert result["success"] is True
    assert result["created"] is False and result["duplicate"] is True
    assert result["orderNumber"] == "77" and result["orderStatus"] == "PENDING"
    assert result["windowMinutes"] == 240
    assert "ممنوع تسجيله مرة تانية" in result["message"]
    assert session.writes == [] and session.committed is False
    (lookup_sql, lookup), = [row for row in session.reads if "FROM orders o" in row[0]]
    assert lookup["mins"] == 240 and lookup["pkey"] == "1005023195"
    assert "OUT_FOR_DELIVERY" in lookup_sql  # only still-active orders count


@pytest.mark.asyncio
async def test_same_phone_with_different_items_is_a_new_order():
    existing = SimpleNamespace(id="ord_old", orderNumber="77", status="PENDING")
    session = _FakeSession(
        duplicates=[existing],
        duplicate_items=[SimpleNamespace(orderId="ord_old", productName="حجر الخفاف", productColor="أسود", quantity=3)],
        customer=SimpleNamespace(id="cust_1"), agent_name=AGENT_NAME,
    )
    result = await OrderRepository(session).create_pending_order(CID, **ORDER)
    assert result["created"] is True and result["orderNumber"] == "130"
    assert len(session.written("INSERT INTO orders")) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "settings",
    [None, {"duplicateOrderSettings": {}}, {"duplicateOrderSettings": {"windowMinutes": "x"}},
     {"duplicateOrderSettings": {"enabled": False, "windowMinutes": 240}}],
)
async def test_window_falls_back_to_sixty_minutes(settings):
    session = _FakeSession(settings=settings)
    assert await OrderRepository(session)._agent_duplicate_window(CID, "01005023195") == 60


@pytest.mark.asyncio
async def test_exempt_phone_switches_the_duplicate_check_off(monkeypatch):
    session = _FakeSession(
        settings={"duplicateOrderSettings": {"excludedPhones": ["+20 100 502 3195"]}},
        duplicates=[SimpleNamespace(id="ord_old", orderNumber="77", status="PENDING")],
        customer=SimpleNamespace(id="cust_1"), agent_name=AGENT_NAME,
    )
    result = await OrderRepository(session).create_pending_order(CID, **ORDER)
    assert result["created"] is True
    assert not any("FROM orders o" in sql for sql, _ in session.reads)


@pytest.mark.asyncio
async def test_env_tunes_the_base_window(monkeypatch):
    monkeypatch.delenv("AGENT_ORDER_DUPLICATE_WINDOW_MINUTES", raising=False)
    assert await OrderRepository(_FakeSession())._agent_duplicate_window(CID, "01005023195") == 60
    monkeypatch.setenv("AGENT_ORDER_DUPLICATE_WINDOW_MINUTES", "15")
    assert await OrderRepository(_FakeSession())._agent_duplicate_window(CID, "01005023195") == 15
    monkeypatch.setenv("AGENT_ORDER_DUPLICATE_WINDOW_MINUTES", "0")
    assert await OrderRepository(_FakeSession())._agent_duplicate_window(CID, "01005023195") is None


@pytest.mark.asyncio
async def test_new_customer_is_created_and_unknown_conversation_is_not_linked():
    session = _FakeSession(agent_name=AGENT_NAME)
    result = await OrderRepository(session).create_pending_order(CID, **ORDER)

    assert result["created"] is True and result["conversationLinked"] is False
    customer, = session.written("INSERT INTO customers")
    assert customer["phone"] == "01005023195" and customer["fname"] == "سيد"
    order, = session.written("INSERT INTO orders")
    assert order["conv_id"] is None
    assert json.loads(order["meta"])["conversationId"] == CONV  # still traceable
    assert CONV in session.written("INSERT INTO activity_logs")[0]["desc"]


@pytest.mark.asyncio
async def test_customer_insert_race_reuses_the_existing_row():
    class _Racy(_FakeSession):
        customer_lookups = 0

        async def execute(self, statement, params=None):
            sql = str(statement)
            if "INSERT INTO customers" in sql:
                raise RuntimeError("duplicate key value violates unique constraint")
            if "FROM customers" in sql:
                self.customer_lookups += 1
                if self.customer_lookups == 1:
                    self.reads.append((sql, dict(params or {})))
                    return _Result()  # not there yet — a concurrent insert lands first
            return await super().execute(statement, params)

    session = _Racy(customer=SimpleNamespace(id="cust_existing"), agent_name=AGENT_NAME)
    result = await OrderRepository(session).create_pending_order(CID, **ORDER)
    assert result["created"] is True
    assert session.written("INSERT INTO orders")[0]["cust_id"] == "cust_existing"


@pytest.mark.asyncio
async def test_audit_failure_does_not_lose_the_order():
    class _BrokenAudit(_FakeSession):
        async def execute(self, statement, params=None):
            if "INSERT INTO activity_logs" in str(statement):
                raise RuntimeError("audit table unavailable")
            return await super().execute(statement, params)

    session = _BrokenAudit(customer=SimpleNamespace(id="cust_1"), agent_name=AGENT_NAME)
    result = await OrderRepository(session).create_pending_order(CID, **ORDER)
    assert result["created"] is True and session.committed is True


@pytest.mark.asyncio
async def test_sdk_runtime_supplies_the_conversation_and_agent_from_context(monkeypatch):
    from src.tools.definitions.order_pending import order_create_pending

    session = _FakeSession(customer=SimpleNamespace(id="cust_1"), agent_name=AGENT_NAME, product=_product())
    monkeypatch.setattr("src.db.session.async_session", lambda: session)
    ctx = SimpleNamespace(
        metadata={"agent_name": AGENT_NAME},
        session=SimpleNamespace(state={"maxp_context": {"thread_id": "agent-chat-42"}}),
    )

    result = await order_create_pending(_input(conversation_id=None), ctx=ctx)

    assert result["created"] is True and result["conversationId"] == "agent-chat-42"
    assert session.written("INSERT INTO orders")[0]["created_by_name"] == AGENT_NAME


@pytest.mark.asyncio
async def test_runs_through_the_chat_pipeline_with_verified_context(monkeypatch):
    """The live WhatsApp / Messenger path: the model echoes blank context fields
    and a guessed tenant — only the verified ones may reach the order.

    Deliberately NOT wrapped in agent_scope: production runs the tool inside the
    workflow executor, where that scope is invisible (2026-12-14: the audit row
    read «الوكيل None» until the pipeline injected the agent itself).
    """
    from src.pipeline.context import PipelineContext
    from src.pipeline.stages.skills_pipeline import _execute_one_tool
    from src.tools.registry import get_tool

    session = _FakeSession(customer=SimpleNamespace(id="cust_1"), conversation=CONV,
                           agent_name=AGENT_NAME, product=_product())
    monkeypatch.setattr("src.db.session.async_session", lambda: session)

    class _Registry:
        def resolve(self, name):
            return get_tool(name)

    ctx = PipelineContext(
        message="عايز 3 كراتين ألوان", thread_id="thread-9", company_id=CID,
        customer_id="cust-1", channel="whatsapp", conversation_id=CONV,
        agent=SimpleNamespace(id="agent_1", name="Runtime Name"),
    )
    call = {"function": {"name": "order_create_pending", "arguments": json.dumps({
        "customer_name": "سيد بدر",
        "customer_phone": "+20 100 502 3195",
        "governorate": "الدقهلية",
        "address": "شارع 23 يوليو",
        "items": [{"product_name": "حجر الخفاف", "variant": "ألوان", "quantity": 3}],
        "conversation_id": None,
        "company_id": "spoofed-company",
        "agent_id": "spoofed-agent",
        "agent_name": "Spoofed Name",
    }, ensure_ascii=False)}}

    outcome = await _execute_one_tool(ctx, _Registry(), call)

    assert outcome["status"] == "success"
    assert outcome["result"]["created"] is True
    assert outcome["result"]["conversationId"] == CONV
    order, = session.written("INSERT INTO orders")
    assert order["cid"] == CID  # tenant from the verified context, not from the model
    assert order["cphone"] == "01005023195" and order["conv_id"] == CONV
    lookup, = [params for sql, params in session.reads if "FROM ai.agents" in sql]
    assert lookup["aid"] == "agent_1"  # the profile is read for the verified agent
    assert order["created_by_name"] == AGENT_NAME  # …and its name lands on the order
    assert json.loads(order["meta"])["createdByAgent"] == {"id": "agent_1", "name": AGENT_NAME}
    audit, = session.written("INSERT INTO activity_logs")
    assert audit["desc"].startswith(f"الوكيل «{AGENT_NAME}» سجّل الأوردر 130")
    assert json.loads(audit["meta"])["agentId"] == "agent_1"


# ── registry / role contract ────────────────────────────────────────────────


def test_tool_is_a_direct_write_that_never_waits_for_approval():
    from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool

    tool = get_tool("order_create_pending")
    assert tool is not None
    assert tool.approval_mode == "never_require"
    assert "order_create_pending" in DIRECT_WRITE_TOOL_NAMES
    assert "order_create_pending" not in WRITE_TOOL_NAMES


def test_support_role_and_template_grant_it_while_old_creation_tools_stay_forbidden():
    from src.tools.registry import ROLE_TOOLS, get_tool_names_for_role

    assert "order_create_pending" in ROLE_TOOLS["SUPPORT"]
    assert "order_create_pending" in get_tool_names_for_role("SUPPORT")
    # Sales roles keep their existing tool sets untouched
    assert "order_create_pending" not in ROLE_TOOLS["SALES"]
    assert "order_create_pending" not in ROLE_TOOLS["ORDER"]

    manifest = json.loads(
        (Path(__file__).resolve().parents[3] / "backend" / "agents" / "whatsapp-support-agent" / "agent.json")
        .read_text(encoding="utf-8")
    )
    assert "order_create_pending" in manifest["allowedTools"]
    assert "order_create_pending" not in manifest["forbiddenTools"]
    assert {"order_create_draft", "order_create_confirmed"} <= set(manifest["forbiddenTools"])

    # The generic support template swaps its lax creation tool for the strict one
    templates = Path(__file__).resolve().parents[3] / "backend" / "agents"
    support = json.loads((templates / "support-agent" / "agent.json").read_text(encoding="utf-8"))
    assert "order_create_pending" in support["allowedTools"]
    assert "order_create_pending" not in support["forbiddenTools"]
    assert {"order_create_draft", "order_create_confirmed"} <= set(support["forbiddenTools"])
    from src.tools.registry import canonical_tool_name

    lax = {canonical_tool_name(t) for t in ("order_create_draft", "order_create_confirmed")}
    assert not lax & {canonical_tool_name(t) for t in support["allowedTools"]}
    # The documented tool list never advertises a tool the manifest does not grant
    documented = {
        line.split("`")[1]
        for line in (templates / "support-agent" / "TOOLS.md").read_text(encoding="utf-8").splitlines()
        if line.startswith("- `")
    }
    assert documented == set(support["allowedTools"])


def test_tool_belongs_to_the_order_change_claim_family():
    from src.pipeline.reply_policy import family_of_tool

    assert "order_change" in family_of_tool("order_create_pending")


# ── new-order merchant notification hook ────────────────────────────────────


@pytest.mark.asyncio
async def test_created_order_triggers_new_order_notification(monkeypatch):
    from src.tools.definitions.order_pending import order_create_pending

    session = _FakeSession(
        customer=SimpleNamespace(id="cust_1"),
        conversation=CONV,
        agent_name=AGENT_NAME,
        product=_product(),
    )
    monkeypatch.setattr("src.db.session.async_session", lambda: session)

    notified: list[dict] = []

    class _FakeClient:
        async def notify_new_order(self, **kwargs):
            notified.append(kwargs)
            return {"success": True}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeClient())

    with agent_scope("agent_1", "SUPPORT"):
        result = await order_create_pending(_input())

    assert result["created"] is True
    assert notified == [{"company_id": CID, "order_number": "130", "source": "conversation"}]


@pytest.mark.asyncio
async def test_duplicate_order_does_not_trigger_new_order_notification(monkeypatch):
    from src.tools.definitions.order_pending import order_create_pending

    existing = SimpleNamespace(id="ord_old", orderNumber="77", status="PENDING")
    session = _FakeSession(
        duplicates=[existing],
        duplicate_items=[SimpleNamespace(orderId="ord_old", productName="حجر الخفاف", productColor="ألوان", quantity=3)],
        settings={"duplicateOrderSettings": {"windowMinutes": 240}},
    )
    monkeypatch.setattr("src.db.session.async_session", lambda: session)

    notified: list[dict] = []

    class _FakeClient:
        async def notify_new_order(self, **kwargs):
            notified.append(kwargs)
            return {"success": True}

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _FakeClient())

    result = await order_create_pending(_input())

    assert result["duplicate"] is True
    assert result["created"] is False
    assert notified == []


@pytest.mark.asyncio
async def test_notification_failure_does_not_fail_created_order(monkeypatch):
    from src.tools.definitions.order_pending import order_create_pending

    session = _FakeSession(
        customer=SimpleNamespace(id="cust_1"),
        conversation=CONV,
        agent_name=AGENT_NAME,
        product=_product(),
    )
    monkeypatch.setattr("src.db.session.async_session", lambda: session)

    class _BrokenClient:
        async def notify_new_order(self, **kwargs):
            raise RuntimeError("backend unreachable")

    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: _BrokenClient())

    result = await order_create_pending(_input())

    assert result["success"] is True
    assert result["created"] is True
    assert result["orderNumber"] == "130"
