"""Tests for the 100%-coverage deepseek-flash Conversation Quality Auditor."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from src.services.conversation_auditor import (
    _extract_json_object,
    build_auditor_system_prompt,
    normalize_audit_verdict,
    run_agent_conversation_audit,
    upsert_audit_finding,
)


def test_build_auditor_system_prompt_contains_ground_truth_and_soul():
    prompt = build_auditor_system_prompt(
        agent_name="نور",
        agent_role="EDUCATION_CENTER",
        soul_text="السعر القديم 500 جنيه. فرع جليم لسه هيتفتح.",
        agents_text="رد بمختصر ووضوح.",
        ground_truth_snapshot="الباقة الأساسية: السعر 900 ج\nفرع جليم: مفتوح ونشط",
    )
    assert "900" in prompt
    assert "فرع جليم: مفتوح ونشط" in prompt
    assert "outdated_soul" in prompt
    assert "<untrusted_customer_transcript>" in prompt


def test_normalize_audit_verdict_extracts_silent_factual_error():
    raw = """```json
    {
      "verdict": "issue",
      "issues": [
        {
          "issue_key": "Outdated Price 500 vs 900!",
          "category": "outdated_soul",
          "severity": "critical",
          "title": "ذكر سعر قديم 500 بدل 900",
          "summary": "نور قالت 500 جنيه والعميل قال تمام شكراً بدون ما يعترض، لكن السعر الحي 900.",
          "evidence_quote": "العميل: بكام؟ | الوكيل: 500 جنيه",
          "suggested_fix_target": "SOUL",
          "suggested_fix": "استبدال 500 بـ 900 في SOUL.md"
        }
      ]
    }
    ```"""
    parsed = _extract_json_object(raw)
    issues = normalize_audit_verdict(parsed)
    assert len(issues) == 1
    assert issues[0]["issue_key"] == "outdated_price_500_vs_900"
    assert issues[0]["category"] == "outdated_soul"
    assert issues[0]["severity"] == "critical"
    assert issues[0]["suggested_fix_target"] == "SOUL"


def test_normalize_audit_verdict_clean_returns_empty():
    assert normalize_audit_verdict({"verdict": "clean", "issues": []}) == []


class _FakeResult:
    def __init__(self, rows=None, scalar=None):
        self._rows = rows or []
        self._scalar = scalar

    def mappings(self):
        return self

    def all(self):
        return self._rows

    def first(self):
        return self._rows[0] if self._rows else None

    def scalar_one_or_none(self):
        return self._scalar


@pytest.mark.asyncio
async def test_upsert_audit_finding_clusters_duplicate_issues_and_escalates_severity():
    existing_row = {
        "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "severity": "medium",
        "occurrence_count": 3,
        "sample_conversations": [
            {"conversation_id": "wa_1", "channel": "whatsapp"},
        ],
    }
    session = AsyncMock()
    session.execute = AsyncMock(side_effect=[_FakeResult([existing_row]), _FakeResult()])

    await upsert_audit_finding(
        session,
        company_id="comp_1",
        agent_id="agent_nour_01",
        issue={
            "issue_key": "outdated_price_500_vs_900",
            "category": "outdated_soul",
            "severity": "critical",
            "title": "سعر قديم",
            "summary": "سعر قديم 500",
            "evidence_quote": "السعر 500",
            "suggested_fix_target": "SOUL",
            "suggested_fix": "حدّث السعر لـ 900",
        },
        conversation_id="wa_2",
        channel="whatsapp",
        customer_label="ولي أمر",
    )

    assert session.execute.call_count == 2
    update_params = session.execute.call_args_list[1].args[1]
    assert update_params["sev"] == "critical"
    samples = json.loads(update_params["samples"])
    assert len(samples) == 2
    assert samples[1]["conversation_id"] == "wa_2"


@pytest.mark.asyncio
async def test_run_agent_conversation_audit_reviews_100_percent_including_polite_silent_errors():
    """No regex triage: even a polite 'تمام شكراً' thread gets audited by deepseek-flash."""
    agent = SimpleNamespace(
        id="agent_nour_01",
        company_id="comp_codetreps",
        name="نور",
        role="EDUCATION_CENTER",
        channels=["whatsapp", "facebook"],
        persona={"soulInstructions": "السعر 500 جنيه", "agentInstructions": ""},
        soul="السعر 500 جنيه",
        rules="",
    )
    fake_conversations = [
        {
            "conversation_id": "wa_silent_1",
            "channel": "whatsapp",
            "customer_label": "أم سلمى",
            "last_at": datetime.now(UTC),
            "turns": [
                {"role": "customer", "content": "الكورس بكام؟", "timestamp": "2026-12-14 06:00"},
                {"role": "ai_agent", "content": "500 جنيه يا فندم", "timestamp": "2026-12-14 06:01"},
                {"role": "customer", "content": "تمام شكراً جداً", "timestamp": "2026-12-14 06:02"},
            ],
        },
        {
            "conversation_id": "fb_clean_1",
            "channel": "facebook",
            "customer_label": "محمد",
            "last_at": datetime.now(UTC),
            "turns": [
                {"role": "customer", "content": "مواعيد الديمو داي؟", "timestamp": "2026-12-14 06:10"},
                {"role": "ai_agent", "content": "السبت 19 ديسمبر الساعة 7 مساءً", "timestamp": "2026-12-14 06:11"},
            ],
        },
    ]

    fake_llm = SimpleNamespace(
        model="deepseek-flash",
        generate=AsyncMock(
            side_effect=[
                SimpleNamespace(
                    text=json.dumps(
                        {
                            "verdict": "issue",
                            "issues": [
                                {
                                    "issue_key": "outdated_price_500_vs_900",
                                    "category": "outdated_soul",
                                    "severity": "critical",
                                    "title": "سعر قديم 500 بدل 900",
                                    "summary": "الوكيل قال 500 رغم إن السعر الحي 900",
                                    "evidence_quote": "500 جنيه يا فندم",
                                    "suggested_fix_target": "SOUL",
                                    "suggested_fix": "تحديث السعر إلى 900 جنيه",
                                }
                            ],
                        },
                        ensure_ascii=False,
                    )
                ),
                SimpleNamespace(text='{"verdict":"clean","issues":[]}'),
            ]
        ),
    )

    fake_session = AsyncMock()
    fake_session.execute = AsyncMock(
        side_effect=[
            _FakeResult(scalar=agent),  # select AgentModel
            _FakeResult(scalar=None),   # prev watermark
            _FakeResult(),              # insert audit run
            _FakeResult(),              # update audit run COMPLETED
        ]
    )
    fake_session.commit = AsyncMock()

    with (
        patch("src.services.conversation_auditor.ensure_audit_tables", AsyncMock()),
        patch(
            "src.services.conversation_auditor.fetch_ai_conversations_since",
            AsyncMock(return_value=fake_conversations),
        ),
        patch(
            "src.services.conversation_auditor.build_live_ground_truth_snapshot",
            AsyncMock(return_value="الباقة: 900 ج"),
        ),
        patch("src.services.conversation_auditor.upsert_audit_finding", AsyncMock()) as mock_upsert,
    ):
        outcome = await run_agent_conversation_audit(
            company_id="comp_codetreps",
            agent_id="agent_nour_01",
            session=fake_session,
            trigger="manual",
            llm_client=fake_llm,
            model_override="deepseek-flash",
        )

    assert outcome["success"] is True
    assert outcome["conversations_scanned"] == 2
    assert outcome["issues_found"] == 1
    assert outcome["model_used"] == "deepseek-flash"
    # Verify BOTH conversations received the exact same system prompt (KV Cache reuse!)
    assert fake_llm.generate.call_count == 2
    sys_prompt_0 = fake_llm.generate.call_args_list[0].kwargs["messages"][0]["content"]
    sys_prompt_1 = fake_llm.generate.call_args_list[1].kwargs["messages"][0]["content"]
    assert sys_prompt_0 == sys_prompt_1
    assert mock_upsert.call_count == 1
    assert mock_upsert.call_args.kwargs["conversation_id"] == "wa_silent_1"


@pytest.mark.asyncio
async def test_run_agent_conversation_audit_survives_orm_expiry_after_rollback():
    """Agent ORM attributes must be snapshotted before ground-truth rollbacks (no xd2s)."""

    class _ExpiringAgent:
        def __init__(self) -> None:
            self.expired = False

        def _get(self, value):
            if self.expired:
                raise RuntimeError("greenlet_spawn has not been called (xd2s simulated)")
            return value

        @property
        def name(self):
            return self._get("نور")

        @property
        def role(self):
            return self._get("EDUCATION_CENTER")

        @property
        def channels(self):
            return self._get(["whatsapp"])

        @property
        def persona(self):
            return self._get({"soulInstructions": "soul", "agentInstructions": "rules"})

        @property
        def soul(self):
            return self._get("soul")

        @property
        def rules(self):
            return self._get("rules")

    agent = _ExpiringAgent()

    async def _expire_during_ground_truth(*_args, **_kwargs):
        agent.expired = True
        return "snapshot"

    fake_llm = SimpleNamespace(
        model="deepseek-flash",
        generate=AsyncMock(return_value=SimpleNamespace(text='{"verdict":"clean","issues":[]}')),
    )
    fake_session = AsyncMock()
    fake_session.execute = AsyncMock(
        side_effect=[
            _FakeResult(scalar=agent),
            _FakeResult(scalar=None),
            _FakeResult(),
            _FakeResult(),
        ]
    )
    fake_session.commit = AsyncMock()

    with (
        patch("src.services.conversation_auditor.ensure_audit_tables", AsyncMock()),
        patch(
            "src.services.conversation_auditor.fetch_ai_conversations_since",
            AsyncMock(
                return_value=[
                    {
                        "conversation_id": "wa_1",
                        "channel": "whatsapp",
                        "customer_label": "عميل",
                        "last_at": datetime.now(UTC),
                        "turns": [{"role": "customer", "content": "مرحبا", "timestamp": "2026-12-16 03:00"}],
                    }
                ]
            ),
        ),
        patch(
            "src.services.conversation_auditor.build_live_ground_truth_snapshot",
            AsyncMock(side_effect=_expire_during_ground_truth),
        ),
    ):
        outcome = await run_agent_conversation_audit(
            company_id="comp_1",
            agent_id="ag_1",
            session=fake_session,
            trigger="scheduled",
            llm_client=fake_llm,
            model_override="deepseek-flash",
        )

    assert outcome["success"] is True
    assert outcome["conversations_scanned"] == 1


@pytest.mark.asyncio
async def test_build_live_ground_truth_formats_demo_days_in_cairo_time():
    """Demo days must be converted from UTC to Africa/Cairo so the auditor matches education_tools."""
    from src.services.conversation_auditor import build_live_ground_truth_snapshot

    utc_dt = datetime(2026, 12, 19, 17, 0, tzinfo=UTC)

    async def _fake_query(_session, sql, _params):
        if "education_demo_days" in sql:
            return [
                {
                    "title": "Demo Day Gleem",
                    "scheduled_at": utc_dt,
                    "location_type": "OFFLINE",
                    "status": "SCHEDULED",
                    "capacity": 20,
                    "room": "A1",
                }
            ]
        return []

    from datetime import timedelta, timezone as _tz

    with (
        patch("src.services.conversation_auditor._safe_query_rows", AsyncMock(side_effect=_fake_query)),
        patch("src.tools.datetime_labels.resolve_tz", return_value=_tz(timedelta(hours=2))),
    ):
        snapshot = await build_live_ground_truth_snapshot(
            AsyncMock(), company_id="comp_codetreps", agent_role="EDUCATION_CENTER"
        )

    assert "Demo Day Gleem" in snapshot
    assert "07:00 PM" in snapshot
    assert "توقيت مصر" in snapshot


@pytest.mark.asyncio
async def test_build_live_ground_truth_queries_public_policies_and_faqs():
    """Must query public.policies and public.faqs (not missing ai.policies/ai.faqs tables)."""
    from src.services.conversation_auditor import build_live_ground_truth_snapshot

    seen_sql: list[str] = []

    async def _fake_query(_session, sql, _params):
        seen_sql.append(sql)
        if "public.policies" in sql:
            return [{"title": "سياسة الاستبدال", "content": "خلال 14 يوم"}]
        if "public.faqs" in sql:
            return [{"question": "الشحن كام؟", "answer": "70 جنيه"}]
        return []

    with patch("src.services.conversation_auditor._safe_query_rows", AsyncMock(side_effect=_fake_query)):
        snapshot = await build_live_ground_truth_snapshot(
            AsyncMock(), company_id="comp_1", agent_role="SUPPORT"
        )

    assert any("public.policies" in s for s in seen_sql)
    assert any("public.faqs" in s for s in seen_sql)
    assert all("ai.policies" not in s and "ai.faqs" not in s for s in seen_sql)
    assert "سياسة الاستبدال" in snapshot
    assert "الشحن كام؟" in snapshot
