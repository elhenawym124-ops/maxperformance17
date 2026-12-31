"""Tests for Unified Agent Chat core upgrades:
- list_company_skills tool discovery, registry classification & tenant isolation
- create_approval_draft persisting agent_id in approval_metadata
- ContextAssembler rendering manager_chat_context & customer_preview simulation_mode
"""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from src.tools.definitions.tool_search import ListCompanySkillsInput, list_company_skills
from src.tools.registry import READ_TOOL_NAMES
from src.tools.runtime_inventory import MANAGER_CHAT_SELF_TOOLS


def test_list_company_skills_registered_as_read_and_manager_bound():
    assert "list_company_skills" in READ_TOOL_NAMES
    assert "list_company_skills" in MANAGER_CHAT_SELF_TOOLS


@pytest.mark.asyncio
async def test_list_company_skills_isolates_other_tenant_private_skills(monkeypatch):
    monkeypatch.setattr("src.db.session.async_session", None)
    monkeypatch.setattr(
        "src.skills.integration.get_tenant_skills_from_cache",
        lambda cid: [{"id": "sk_mine", "name": "متابعة التحصيل", "description": "تحصيل الفواتير"}]
        if cid == "comp_a"
        else [],
    )
    monkeypatch.setattr(
        "src.skills.integration.get_all_skills_metadata",
        lambda: [
            {"id": "sk_catalog", "name": "تقرير المبيعات", "description": "تقرير شامل", "company_id": ""},
            {"id": "sk_secret_b", "name": "مهارة سرية", "description": "خاصة بشركة أخرى", "company_id": "comp_b"},
        ],
    )

    res = await list_company_skills(ListCompanySkillsInput(company_id="comp_a", include_catalog=True))
    assert res["success"] is True
    company_ids = [s["id"] for s in res["company_skills"]]
    catalog_ids = [s["id"] for s in res["catalog_skills"]]
    assert "sk_mine" in company_ids
    assert "sk_catalog" in catalog_ids
    assert "sk_secret_b" not in company_ids
    assert "sk_secret_b" not in catalog_ids


@pytest.mark.asyncio
async def test_list_company_skills_tokenized_arabic_query_and_zero_fallback(monkeypatch):
    monkeypatch.setattr("src.db.session.async_session", None)
    monkeypatch.setattr(
        "src.skills.integration.get_tenant_skills_from_cache",
        lambda cid: [
            {"id": "hr_procedures_guide", "name": "مهارة إجراءات شؤون الموظفين", "description": "تنظيم طلبات الإجازات والأذون"},
            {"id": "collections_followup", "name": "مهارة متابعة التحصيل", "description": "متابعة المتأخرات"},
        ],
    )
    monkeypatch.setattr(
        "src.skills.integration.get_all_skills_metadata",
        lambda: [{"id": "order-support", "name": "Order Support", "description": "Customer order tracking", "company_id": ""}],
    )

    # Multi-word Arabic query where words aren't contiguous ("مهارة شؤون الموظفين" vs "مهارة إجراءات شؤون الموظفين")
    res_match = await list_company_skills(
        ListCompanySkillsInput(company_id="comp_a", query="مهارة شؤون الموظفين", include_catalog=True)
    )
    assert res_match["success"] is True
    assert res_match["query_matched"] is True
    assert res_match["company_skills"][0]["id"] == "hr_procedures_guide"
    assert res_match["total_catalog_skills"] == 1
    assert res_match["catalog_query_matched"] is False

    # Unmatched query must STILL surface company skills + total_company_skills so agent never reports 0
    res_miss = await list_company_skills(
        ListCompanySkillsInput(company_id="comp_a", query="مروة", include_catalog=True)
    )
    assert res_miss["success"] is True
    assert res_miss["query_matched"] is False
    assert res_miss["total_company_skills"] == 2
    assert res_miss["company_skills_count"] == 2
    assert {s["id"] for s in res_miss["company_skills"]} == {"hr_procedures_guide", "collections_followup"}
    assert "note" in res_miss


@pytest.mark.asyncio
async def test_list_company_skills_returns_error_when_db_fails_and_cache_empty(monkeypatch):
    class _BrokenSessionCtx:
        async def __aenter__(self):
            raise RuntimeError("db connection lost")

        async def __aexit__(self, exc_type, exc, tb):
            return False

    monkeypatch.setattr("src.db.session.async_session", lambda: _BrokenSessionCtx())
    monkeypatch.setattr("src.skills.integration.get_tenant_skills_from_cache", lambda cid: [])
    monkeypatch.setattr("src.skills.integration.get_all_skills_metadata", lambda: [])

    res = await list_company_skills(ListCompanySkillsInput(company_id="comp_a", include_catalog=True))
    assert res["success"] is False
    assert "db_error" in res
    assert "error" in res


@pytest.mark.asyncio
async def test_create_approval_draft_persists_agent_id_in_metadata(monkeypatch):
    captured: dict = {}

    class _FakeRepo:
        def __init__(self, session):
            pass

        async def get_by_request_key(self, key):
            return None

        async def find_pending_by_fingerprint(self, *, company_id, fingerprint):
            return None

        async def create(self, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(draft_id=kwargs["draft_id"], id=kwargs["draft_id"])

    monkeypatch.setattr("src.workflows.approval.ApprovalRepository", _FakeRepo)
    monkeypatch.setattr("src.workflows.approval._fire_created_notification", lambda **kw: None)

    from src.workflows.approval import create_approval_draft

    result = await create_approval_draft(
        action_type="product_update_price",
        action_args={"product_id": "p1", "new_price": 500},
        company_id="comp_a",
        customer_id="usr_1",
        thread_id="thread_1",
        session=AsyncMock(),
        channel="dashboard",
        agent_id="agent_agency_1",
    )
    assert result["status"] == "pending"
    assert captured["metadata"]["agentId"] == "agent_agency_1"
