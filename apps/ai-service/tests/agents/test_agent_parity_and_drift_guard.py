"""Anti-drift CI parity guards & unit tests for Yasmine v2.0 + DeepSeek V4.1 Flash.

Prevents the exact regression patterns that previously left customer-facing agents
behind platform upgrades:
1. Banned machine-translated fallback models (gpt-oss) on Yasmine / support templates.
2. DeepSeek V4.1 Flash capabilities (parallel_tool_calls, OpenCode reasoning_effort,
   1M catalog metadata, and channel-aware adaptive thinking).
3. Automatic on-demand loading for SUPPORT and any future oversized staff role.
4. Strict parity & safety boundary checks on channelToolProfiles.customer.
5. Full unit tests for customer_wallet_loyalty_read, product_find_alternatives,
   and return_exchange_request_create.
"""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.llm.client import LLMClient
from src.llm.provider_models_catalog import _FALLBACK_MODELS
from src.pipeline.context import PipelineContext
from src.pipeline.stages.skills_pipeline import _resolve_effective_reasoning_effort
from src.tools import on_demand
from src.tools.names import canonical_tool_name
from src.tools.registry import get_tool, unclassified_mutating_tools
from src.tools.role_config import get_tool_names_for_role
from src.tools.runtime_inventory import MERCHANT_OPS_ONLY_TOOLS, SELF_EDIT_ONLY_TOOLS

AGENTS_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents"
YASMINE_MANIFEST_PATH = AGENTS_DIR / "whatsapp-support-agent" / "agent.json"


def _yasmine_manifest() -> dict:
    return json.loads(YASMINE_MANIFEST_PATH.read_text(encoding="utf-8"))


# ---------------------------------------------------------------------------
# 1. Anti-Drift Architectural Guards
# ---------------------------------------------------------------------------


def test_no_unclassified_mutating_tools():
    assert unclassified_mutating_tools() == []


def test_yasmine_model_policy_uses_v41_adaptive_thinking_and_clean_fallbacks():
    mp = _yasmine_manifest()["modelPolicy"]
    assert mp["default"] == "deepseek-flash"
    assert mp["thinking"] == "adaptive"
    fallbacks = mp["fallback"] if isinstance(mp["fallback"], list) else [mp["fallback"]]
    for fb in fallbacks:
        assert "gpt-oss" not in str(fb).lower(), f"banned Arabic-degrading fallback found: {fb}"
    assert any("gemini-2.5-flash" in str(fb) for fb in fallbacks)


def test_provider_catalog_reflects_deepseek_v41_flash_1m_and_vision():
    opencode_v41 = next(m for m in _FALLBACK_MODELS["OPENCODE"] if m["id"] == "deepseek-v4.1-flash")
    assert opencode_v41["context_length"] == 1048576
    assert opencode_v41["supports_vision"] is True
    assert opencode_v41["supports_reasoning"] is True

    ds_flash = next(m for m in _FALLBACK_MODELS["DEEPSEEK"] if m["id"] == "deepseek-flash")
    assert ds_flash["context_length"] == 1048576
    assert ds_flash["supports_vision"] is True


def test_yasmine_customer_profile_parity_and_safety_boundaries():
    manifest = _yasmine_manifest()
    allowed = {canonical_tool_name(t) for t in manifest["allowedTools"]}
    role_tools = {canonical_tool_name(t) for t in get_tool_names_for_role("SUPPORT")}
    customer = [canonical_tool_name(t) for t in manifest["channelToolProfiles"]["customer"]]

    assert 15 < len(customer) <= 28
    assert set(customer).issubset(allowed)
    assert set(customer).issubset(role_tools)
    for t in customer:
        assert get_tool(t) is not None, f"unregistered tool in customer profile: {t}"
        assert t not in MERCHANT_OPS_ONLY_TOOLS, f"merchant-ops tool leaked into customer profile: {t}"
        assert t not in SELF_EDIT_ONLY_TOOLS, f"self-edit tool leaked into customer profile: {t}"
        assert not t.startswith("desktop_"), f"desktop tool leaked into customer profile: {t}"
        assert t != "whatsapp_send"


def test_support_role_has_on_demand_starting_tools():
    assert "SUPPORT" in on_demand.STARTING_TOOLS
    assert "search_tools" in on_demand.STARTING_TOOLS["SUPPORT"]


# ---------------------------------------------------------------------------
# 2. DeepSeek V4.1 Flash Runtime: OpenCode reasoning + parallel tool calls
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_opencode_and_deepseek_v41_flash_send_parallel_tools_and_reasoning():
    mock_resp = MagicMock()
    mock_choice = MagicMock()
    mock_msg = MagicMock()
    mock_msg.content = "تمام يا فندم"
    mock_msg.tool_calls = None
    mock_msg.reasoning_content = "checked order + tracking"
    mock_choice.message = mock_msg
    mock_choice.finish_reason = "stop"
    mock_resp.choices = [mock_choice]
    mock_resp.usage = None
    mock_resp.model = "deepseek-v4.1-flash"
    mock_resp.model_dump.return_value = {}

    sample_tools = [
        {
            "type": "function",
            "function": {
                "name": "order_lookup",
                "description": "Lookup order",
                "parameters": {"type": "object", "properties": {"order_number": {"type": "string"}}},
            },
        }
    ]

    with patch("openai.AsyncOpenAI") as MockAsyncOpenAI:
        mock_instance = MockAsyncOpenAI.return_value
        mock_instance.chat.completions.create = AsyncMock(return_value=mock_resp)

        # OpenCode serving deepseek-v4.1-flash must send reasoning_effort, thinking, and parallel_tool_calls=True
        oc_client = LLMClient(provider="OPENCODE", model="deepseek-v4.1-flash", api_key="dummy")
        await oc_client.generate(
            messages=[{"role": "user", "content": "فين الأوردر؟"}],
            tools=sample_tools,
            options={"reasoning_effort": "low"},
        )
        oc_kwargs = mock_instance.chat.completions.create.call_args.kwargs
        assert oc_kwargs["reasoning_effort"] == "low"
        assert oc_kwargs["extra_body"]["thinking"] == {"type": "enabled", "budget_tokens": 2048}
        assert oc_kwargs["parallel_tool_calls"] is True

        # Direct DeepSeek API serving deepseek-flash defaults parallel_tool_calls=True for V4.1 Flash
        ds_client = LLMClient(provider="DEEPSEEK", model="deepseek-flash", api_key="dummy")
        await ds_client.generate(
            messages=[{"role": "user", "content": "فين الأوردر؟"}],
            tools=sample_tools,
            options={"reasoning_effort": "low"},
        )
        ds_kwargs = mock_instance.chat.completions.create.call_args.kwargs
        assert ds_kwargs["parallel_tool_calls"] is True
        assert ds_kwargs["reasoning_effort"] == "low"


def test_adaptive_thinking_is_channel_and_complexity_aware():
    client = LLMClient(provider="OPENCODE", model="deepseek-v4.1-flash", api_key="dummy")
    agent = SimpleNamespace(
        role="SUPPORT",
        config={},
        policies={"model_policy": {"thinking": "adaptive"}},
        default_options={},
    )

    # Trivial customer message -> fast 'none'
    simple_wa = PipelineContext(
        message="بكام؟",
        thread_id="t1",
        company_id="c1",
        customer_id="u1",
        agent=agent,
        channel="whatsapp",
        is_customer_channel=True,
    )
    assert _resolve_effective_reasoning_effort(simple_wa, client) == "none"

    # Complex customer message (exchange/courier/cancel) -> 'low'
    complex_wa = PipelineContext(
        message="المندوب مكلمنيش وكتب الرقم مغلق وعايزة أبدل المقاس",
        thread_id="t2",
        company_id="c1",
        customer_id="u1",
        agent=agent,
        channel="whatsapp",
        is_customer_channel=True,
    )
    assert _resolve_effective_reasoning_effort(complex_wa, client) == "low"

    # Dashboard staff run -> 'low' by default, 'medium' for audits
    dash_basic = PipelineContext(
        message="اعرض الطلبات المتأخرة",
        thread_id="t3",
        company_id="c1",
        customer_id="staff_1",
        agent=agent,
        channel="dashboard",
        is_customer_channel=False,
    )
    assert _resolve_effective_reasoning_effort(dash_basic, client) == "low"

    dash_audit = PipelineContext(
        message="افحص تلاعب المندوب في أوردر ORD-123",
        thread_id="t4",
        company_id="c1",
        customer_id="staff_1",
        agent=agent,
        channel="dashboard",
        is_customer_channel=False,
    )
    assert _resolve_effective_reasoning_effort(dash_audit, client) == "medium"


# ---------------------------------------------------------------------------
# 3. Unit Tests for New Yasmine v2.0 Commerce Tools
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_customer_wallet_loyalty_read_formats_balance_and_voucher():
    from src.tools.definitions.customer import (
        CustomerWalletLoyaltyReadInput,
        _format_customer_wallet_loyalty,
        customer_wallet_loyalty_read,
    )

    fake_payload = {
        "found": True,
        "customer": {"id": "cust_1", "name": "شاما محمد", "phone": "01012345678", "ordersCount": 4},
        "wallet": {"balance": 62.5, "totalEarned": 120.0, "totalSpent": 57.5, "currency": "EGP", "isActive": True, "recentTransactions": []},
        "loyalty": {"currentPoints": 250.0, "pendingPoints": 0.0, "pendingCashback": 15.0, "tier": "ذهبي", "checkInStreak": 2},
        "activeVouchers": [{"orderNumber": "ORD-1", "percent": 10.0, "amount": 50.0, "expiresAt": "2027-01-04T00:00:00"}],
    }

    fake_cm = MagicMock()
    fake_cm.__aenter__ = AsyncMock(return_value=MagicMock())
    fake_cm.__aexit__ = AsyncMock(return_value=None)

    with (
        patch("src.tools.definitions.customer._db_mod.async_session", return_value=fake_cm),
        patch("src.tools.definitions.customer.CustomerRepository.get_wallet_and_loyalty", new=AsyncMock(return_value=fake_payload)),
    ):
        res = await customer_wallet_loyalty_read(
            CustomerWalletLoyaltyReadInput(phone="01012345678", company_id="comp_swan")
        )
        assert res["found"] is True
        assert res["wallet"]["balance"] == 62.5
        rendered = _format_customer_wallet_loyalty(res)
        assert "62.50 EGP" in rendered
        assert "ذهبي" in rendered
        assert "10%" in rendered


@pytest.mark.asyncio
async def test_product_find_alternatives_returns_in_stock_matches():
    from src.tools.definitions.product import (
        ProductFindAlternativesInput,
        _format_product_find_alternatives,
        product_find_alternatives,
    )

    fake_result = {
        "found": True,
        "count": 2,
        "requestedSize": "41",
        "products": [
            {"id": "p2", "name": "كوتشي داش", "price": 499.0, "matchingVariants": [{"name": "أبيض - 41", "stock": 6}]},
            {"id": "p3", "name": "سوان أورا", "price": 549.0, "matchingVariants": [{"name": "أسود - 41", "stock": 3}]},
        ],
    }
    fake_cm = MagicMock()
    fake_cm.__aenter__ = AsyncMock(return_value=MagicMock())
    fake_cm.__aexit__ = AsyncMock(return_value=None)

    with (
        patch("src.db.session.async_session", return_value=fake_cm),
        patch("src.tools.repositories.product_search_repository.ProductSearchRepository.find_available_alternatives", new=AsyncMock(return_value=fake_result)),
    ):
        res = await product_find_alternatives(
            ProductFindAlternativesInput(product_name="كوتشي سوان إسكوتش", size="41", company_id="comp_swan")
        )
        assert res["found"] is True
        assert res["count"] == 2
        text_out = _format_product_find_alternatives(res)
        assert "كوتشي داش" in text_out
        assert "أبيض - 41" in text_out


@pytest.mark.asyncio
async def test_return_exchange_request_create_verifies_phone_and_creates_pending():
    from src.tools.definitions.returns import (
        ReturnExchangeRequestCreateInput,
        _format_return_exchange_request_create,
        return_exchange_request_create,
    )

    mock_client = MagicMock()
    mock_client.get_order_by_number = AsyncMock(
        return_value={"id": "ord_1", "orderNumber": "ORD-692325-893", "customerPhone": "01092732077"}
    )
    mock_client.request_capability = AsyncMock(
        side_effect=[
            {"data": [{"id": "reason_size", "reason": "مقاس غير مناسب"}]},
            {"success": True, "request": {"id": "ret_1", "status": "PENDING"}},
        ]
    )

    with patch("src.tools.backend_client.get_backend_client", return_value=mock_client):
        # 1. Mismatched phone is rejected before any write
        bad = await return_exchange_request_create(
            ReturnExchangeRequestCreateInput(
                order_number="ORD-692325-893",
                customer_phone="01100000000",
                request_type="EXCHANGE",
                reason="المقاس ضيق",
                requested_size_or_variant="41",
                company_id="comp_swan",
            )
        )
        assert bad["success"] is False
        assert bad["code"] == "PHONE_VERIFICATION_FAILED"
        mock_client.request_capability.assert_not_called()

        # 2. Matching phone creates PENDING exchange request without refundAmount
        ok = await return_exchange_request_create(
            ReturnExchangeRequestCreateInput(
                order_number="ORD-692325-893",
                customer_phone="+201092732077",
                request_type="EXCHANGE",
                reason="المقاس ضيق",
                requested_size_or_variant="41",
                company_id="comp_swan",
            )
        )
        assert ok["success"] is True
        assert ok["status"] == "PENDING"
        post_call = mock_client.request_capability.call_args_list[-1]
        assert post_call.args[:2] == ("POST", "/api/v1/returns/requests")
        sent_body = post_call.kwargs["json"]
        assert "refundAmount" not in sent_body
        assert sent_body["reasonId"] == "reason_size"
        assert "41" in sent_body["customerNotes"]
        assert "استبدال" in _format_return_exchange_request_create(ok)
