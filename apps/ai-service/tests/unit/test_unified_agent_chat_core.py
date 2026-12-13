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
