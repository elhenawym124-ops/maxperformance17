from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from src.context.assembler import ContextAssembler
from src.llm.client import LLMClient
from src.pipeline.context import PipelineContext
from src.pipeline.sdk_workflow import PipelineWorkflowSnapshot
from src.pipeline.stages.retrieve_knowledge import retrieve_knowledge
from src.rag.knowledge_evidence import load_company_knowledge_corpus
from src.services.prompt_cache_service import PromptCacheService


class _FakeScalars:
    def __init__(self, items):
        self._items = items

    def all(self):
        return self._items


class _FakeExecuteResult:
    def __init__(self, items):
        self._items = items

    def scalars(self):
        return _FakeScalars(self._items)


@pytest.mark.asyncio
async def test_load_company_knowledge_corpus_uses_cag_under_threshold():
    faq = SimpleNamespace(
        id="faq_1",
        question="الشحن بكام؟",
        answer="الشحن 50 جنيه للقاهرة",
        category="shipping",
    )
    policy = SimpleNamespace(
        id="pol_1",
        title="سياسة الاستبدال",
        content="الاستبدال خلال 14 يوم بالفاتورة",
        category="returns",
    )
    session = AsyncMock(spec=AsyncSession)
    session.execute.side_effect = [
        _FakeExecuteResult([faq]),
        _FakeExecuteResult([policy]),
    ]

    result = await load_company_knowledge_corpus(session, "comp_1", token_threshold=16_000)

    assert result.mode == "cag"
    assert result.item_count == 2
    assert result.tokens > 0
    assert "الشحن بكام؟" in result.content
    assert "سياسة الاستبدال" in result.content


@pytest.mark.asyncio
async def test_load_company_knowledge_corpus_falls_back_to_rag_over_threshold():
    long_answer = "تفاصيل السياسة الطويلة " * 200
    faq = SimpleNamespace(
        id="faq_big",
        question="سؤال كبير",
        answer=long_answer,
        category="general",
    )
    session = AsyncMock(spec=AsyncSession)
    session.execute.side_effect = [
        _FakeExecuteResult([faq]),
        _FakeExecuteResult([]),
    ]

    result = await load_company_knowledge_corpus(session, "comp_1", token_threshold=50)

    assert result.mode == "rag"
    assert result.content == ""
    assert result.tokens > 50


@pytest.mark.asyncio
async def test_retrieve_knowledge_cag_mode_skips_per_turn_rag():
    faq = SimpleNamespace(
        id="faq_1",
        question="مواعيد العمل",
        answer="من 9 صباحاً لـ 9 مساءً",
        category="general",
    )
    session = AsyncMock(spec=AsyncSession)
    session.execute.side_effect = [
        _FakeExecuteResult([faq]),
        _FakeExecuteResult([]),
    ]
    ctx = PipelineContext(
        message="بتفتحوا امتى؟",
        thread_id="t1",
        company_id="comp_1",
        customer_id="cust_1",
        session=session,
    )

    with patch("src.pipeline.stages.retrieve_knowledge.get_knowledge_evidence", new_callable=AsyncMock) as mock_rag:
        out = await retrieve_knowledge(ctx)

    assert out.knowledge_mode == "cag"
    assert "مواعيد العمل" in out.static_company_knowledge
    assert out.rag_evidence == ""
    mock_rag.assert_not_awaited()


@pytest.mark.asyncio
async def test_retrieve_knowledge_falls_back_to_rag_when_corpus_exceeds_threshold():
    long_faq = SimpleNamespace(
        id="faq_big",
        question="كتالوج كبير",
        answer="كلام كثير جداً " * 500,
        category="general",
    )
    session = AsyncMock(spec=AsyncSession)
    session.execute.side_effect = [
        _FakeExecuteResult([long_faq]),
        _FakeExecuteResult([]),
    ]
    ctx = PipelineContext(
        message="سياسة الاسترجاع؟",
        thread_id="t1",
        company_id="comp_1",
        customer_id="cust_1",
        session=session,
    )

    with (
        patch("src.pipeline.stages.retrieve_knowledge.get_settings") as mock_settings,
        patch(
            "src.pipeline.stages.retrieve_knowledge.get_knowledge_evidence",
            new_callable=AsyncMock,
            return_value="Source [HYBRID_KNOWLEDGE] (Rel: 0.91): الاسترجاع خلال 14 يوم",
        ) as mock_rag,
    ):
        mock_settings.return_value.cag_token_threshold = 30
        out = await retrieve_knowledge(ctx)

    assert out.knowledge_mode == "rag"
    assert out.static_company_knowledge == ""
    assert "الاسترجاع خلال 14 يوم" in out.rag_evidence
    mock_rag.assert_awaited_once()


@pytest.mark.asyncio
async def test_assembler_places_static_cag_knowledge_in_invariant_prefix():
    assembler = ContextAssembler()

    ctx1 = PipelineContext(
        message="الشحن بكام؟",
        thread_id="t1",
        company_id="comp_1",
        customer_id="",
        system_prompt="You are a sales assistant.",
        static_company_knowledge="[FAQs]\n- Q (shipping): الشحن بكام؟\n  A: 50 جنيه",
        external_memory_context={"cart": ["item_1"]},
    )
    ctx2 = PipelineContext(
        message="الاستبدال ازاي؟",
        thread_id="t1",
        company_id="comp_1",
        customer_id="",
        system_prompt="You are a sales assistant.",
        static_company_knowledge="[FAQs]\n- Q (shipping): الشحن بكام؟\n  A: 50 جنيه",
        external_memory_context={"cart": ["item_1", "item_2"]},
    )

    static1, dynamic1 = await assembler.build_system_prompt_parts(ctx1)
    static2, dynamic2 = await assembler.build_system_prompt_parts(ctx2)

    assert '<company_knowledge mode="cag">' in static1
    assert static1 == static2
    assert "<session_working_memory>" in dynamic1
    assert dynamic1 != dynamic2


def test_assembler_enforce_token_budget_drops_cag_knowledge_when_exceeded():
    assembler = ContextAssembler()
    big_knowledge = "معلومة مهمة " * 500
    prompt = (
        "Base prompt"
        f'\n<company_knowledge mode="cag">\n{big_knowledge}\n</company_knowledge>'
    )
    trimmed_prompt, _ = assembler._enforce_token_budget(
        system_prompt=prompt,
        history=[{"role": "user", "content": "hi"}],
        current_message="hi",
        budget=50,
    )
    assert "<company_knowledge" not in trimmed_prompt
    assert "Base prompt" in trimmed_prompt


def test_workflow_snapshot_preserves_cag_fields():
    ctx = PipelineContext(
        message="hi",
        thread_id="t1",
        company_id="c1",
        customer_id="u1",
        static_company_knowledge="[FAQs]...",
        knowledge_mode="cag",
        cached_content_name="cachedContents/abc123",
        dynamic_prompt_tail="<session_state>...</session_state>",
    )
    snap = PipelineWorkflowSnapshot.from_context(ctx)
    restored = snap.to_context()

    assert restored.static_company_knowledge == "[FAQs]..."
    assert restored.knowledge_mode == "cag"
    assert restored.cached_content_name == "cachedContents/abc123"
    assert restored.dynamic_prompt_tail == "<session_state>...</session_state>"


@pytest.mark.asyncio
async def test_prompt_cache_service_skips_small_prompts_and_caches_large_ones():
    svc = PromptCacheService()
    svc._settings = SimpleNamespace(
        google_gemini_model="gemini-2.5-flash",
        prompt_cache_min_tokens=100,
    )

    # Small prompt -> skips API call
    with patch.object(svc, "_create_cached_content", new_callable=AsyncMock) as mock_create:
        small = await svc.get_or_create_cached_prompt("comp_1", "agent_static", "too short")
        assert small.cached_content_name == ""
        mock_create.assert_not_awaited()

    # Large prompt -> creates cache once, then hits cache, and isolates per company
    large_text = "instruction block " * 150
    with patch.object(
        svc,
        "_create_cached_content",
        new_callable=AsyncMock,
        side_effect=["cachedContents/c1_abc", "cachedContents/c2_def"],
    ) as mock_create:
        first = await svc.get_or_create_cached_prompt("comp_1", "agent_static", large_text, model="gemini-2.5-flash")
        second = await svc.get_or_create_cached_prompt("comp_1", "agent_static", large_text, model="gemini-2.5-flash")
        other_tenant = await svc.get_or_create_cached_prompt("comp_2", "agent_static", large_text, model="gemini-2.5-flash")

        assert first.cached_content_name == "cachedContents/c1_abc"
        assert first.is_fresh is False
        assert second.cached_content_name == "cachedContents/c1_abc"
        assert second.is_fresh is True
        assert other_tenant.cached_content_name == "cachedContents/c2_def"
        assert mock_create.await_count == 2

    svc.invalidate("comp_1", "agent_static")
    assert all(not k.startswith("comp_1:agent_static:") for k in svc._cache)


@pytest.mark.asyncio
async def test_google_client_uses_cached_content_and_falls_back_on_error():
    client = LLMClient(provider="GOOGLE", model="gemini-2.5-flash", api_key="fake-key")

    mock_response = MagicMock()
    mock_response.model_dump.return_value = {
        "candidates": [{"content": {"parts": [{"text": "تمام، الشحن بـ 50 جنيه."}]}}],
        "usageMetadata": {"promptTokenCount": 4000, "cachedContentTokenCount": 3600},
    }

    fake_genai_client = MagicMock()
    # First call (with cached_content) succeeds
    fake_genai_client.models.generate_content.return_value = mock_response

    with patch("google.genai.Client", return_value=fake_genai_client):
        res = await client._generate_google(
            messages=[
                {"role": "system", "content": "static system"},
                {"role": "user", "content": "الشحن بكام؟"},
            ],
            tools=[{"type": "function", "function": {"name": "search", "description": "d", "parameters": {"type": "object", "properties": {}}}}],
            options={"cached_content": "cachedContents/xyz"},
        )

    assert res.text == "تمام، الشحن بـ 50 جنيه."
    assert res.usage["prompt_cache_hit_tokens"] == 3600
    assert res.usage["cache_hit_ratio"] == 0.9
    call_cfg = fake_genai_client.models.generate_content.call_args.kwargs["config"]
    assert call_cfg.cached_content == "cachedContents/xyz"
    assert call_cfg.system_instruction is None
    assert call_cfg.tools is None

    # Now test fallback when cached_content expires/fails
    fake_genai_client.models.generate_content.side_effect = [
        RuntimeError("404 CachedContent not found"),
        mock_response,
    ]
    with patch("google.genai.Client", return_value=fake_genai_client):
        res2 = await client._generate_google(
            messages=[
                {"role": "system", "content": "static system"},
                {"role": "user", "content": "الشحن بكام؟"},
            ],
            tools=None,
            options={"cached_content": "cachedContents/expired"},
        )

    assert res2.text == "تمام، الشحن بـ 50 جنيه."
    assert fake_genai_client.models.generate_content.call_count == 3
    fallback_cfg = fake_genai_client.models.generate_content.call_args_list[-1].kwargs["config"]
    assert fallback_cfg.cached_content is None
    assert fallback_cfg.system_instruction == "static system"


@pytest.mark.asyncio
async def test_skills_pipeline_llm_call_wires_google_cached_content():
    from src.pipeline.stages.skills_pipeline import _llm_call
    from src.services.prompt_cache_service import CachedPrompt

    ctx = PipelineContext(
        message="السعر كام؟",
        thread_id="t1",
        company_id="comp_1",
        customer_id="cust_1",
        static_company_knowledge="[FAQs]\n- Q: السعر؟\n  A: 100 جنيه",
        external_memory_context={"cart": ["shoe_1"]},
    )
    fake_client = MagicMock(spec=LLMClient)
    fake_client.provider = "GOOGLE"
    fake_client.model = "gemini-2.5-flash"
    fake_client.api_key = "fake-google-key"
    fake_client._gemini_tools = MagicMock(return_value=[{"functionDeclarations": []}])
    fake_client.generate = AsyncMock(return_value=MagicMock(text="بـ 100 جنيه", reasoning_content=None))
    ctx.llm_client = fake_client

    with patch(
        "src.services.prompt_cache_service.prompt_cache_service.get_or_create_cached_prompt",
        new_callable=AsyncMock,
        return_value=CachedPrompt(
            cache_key="k1",
            cached_content_name="cachedContents/static_99",
            is_fresh=False,
            instructions="static",
        ),
    ) as mock_cache:
        res = await _llm_call(ctx, "Base instructions", [])

    assert res.text == "بـ 100 جنيه"
    assert ctx.cached_content_name == "cachedContents/static_99"
    mock_cache.assert_awaited_once()
    gen_kwargs = fake_client.generate.call_args.kwargs
    assert gen_kwargs["cached_content"] == "cachedContents/static_99"
    # Dynamic session working memory was folded into the user turn for the cached call
    sent_user = gen_kwargs["messages"][-1]["content"]
    assert "<session_working_memory>" in sent_user
    assert "السعر كام؟" in sent_user


@pytest.mark.asyncio
async def test_cag_respects_dynamic_half_token_budget_cap():
    # Corpus ~ 1500 tokens: under 6000 setting, but exceeds 50% of token_budget=2000 (cap=1000)
    medium_faq = SimpleNamespace(
        id="faq_med",
        question="تفاصيل الشحن",
        answer="تفاصيل الشحن لكل المحافظات " * 120,
        category="shipping",
    )
    session = AsyncMock(spec=AsyncSession)
    session.execute.side_effect = [
        _FakeExecuteResult([medium_faq]),
        _FakeExecuteResult([]),
    ]
    ctx = PipelineContext(
        message="الشحن بكام؟",
        thread_id="t_cap",
        company_id="comp_1",
        customer_id="cust_1",
        session=session,
        token_budget=2_000,
    )

    with patch(
        "src.pipeline.stages.retrieve_knowledge.get_knowledge_evidence",
        new_callable=AsyncMock,
        return_value="Source [HYBRID_KNOWLEDGE] (Rel: 0.90): الشحن 50 جنيه",
    ) as mock_rag:
        out = await retrieve_knowledge(ctx)

    assert out.knowledge_mode == "rag"
    assert out.static_company_knowledge == ""
    mock_rag.assert_awaited_once()


@pytest.mark.asyncio
async def test_deepseek_cross_customer_and_jit_skill_prefix_invariance():
    from src.skills.integration import clear_skills_cache, register_tenant_skill_in_cache

    clear_skills_cache(company_id="comp_ds")
    register_tenant_skill_in_cache("comp_ds", {
        "id": "discount_jit",
        "name": "قواعد الخصومات",
        "description": "تعليمات الخصم.",
        "instructions": "أقصى خصم 10%",
        "trigger_phrases": ["خصم", "كوبون"],
        "enabled": True,
        "skill_metadata": {"status": "ACTIVE", "skill_type": "GENERAL"},
    })

    assembler = ContextAssembler()

    async def _fake_profile(ctx):
        if ctx.customer_id == "c_a":
            return {"first_name": "Ahmed", "last_name": "Ali", "phone": "0101", "email": "a@x.com", "metadata": ""}
        return {"first_name": "Mona", "last_name": "Said", "phone": "0102", "email": "m@x.com", "metadata": ""}

    ctx_a = PipelineContext(
        message="الشحن بكام؟",
        thread_id="ta",
        company_id="comp_ds",
        customer_id="c_a",
        system_prompt="You are a sales assistant.",
        static_company_knowledge="[FAQs]\n- Q: الشحن؟\n  A: 50 جنيه",
    )
    ctx_b = PipelineContext(
        message="عايز خصم على الطلب",
        thread_id="tb",
        company_id="comp_ds",
        customer_id="c_b",
        system_prompt="You are a sales assistant.",
        static_company_knowledge="[FAQs]\n- Q: الشحن؟\n  A: 50 جنيه",
    )

    with (
        patch.object(assembler, "fetch_customer_profile", side_effect=_fake_profile),
        patch("src.tools.app_scope.get_company_app_slugs", new_callable=AsyncMock, return_value=set()),
    ):
        static_a, dyn_a = await assembler.build_system_prompt_parts(ctx_a)
        static_b, dyn_b = await assembler.build_system_prompt_parts(ctx_b)

    clear_skills_cache(company_id="comp_ds")

    # 100% identical tenant static prefix across DIFFERENT customers and DIFFERENT JIT triggers
    assert static_a == static_b
    assert '<company_knowledge mode="cag">' in static_a
    assert "<customer_profile>" not in static_a
    assert "<customer_profile>" in dyn_a and "Ahmed Ali" in dyn_a
    assert "<customer_profile>" in dyn_b and "Mona Said" in dyn_b
    assert 'mode="jit"' not in dyn_a
    assert 'mode="jit"' in dyn_b and "أقصى خصم 10%" in dyn_b


@pytest.mark.asyncio
async def test_followup_messages_pin_turn_time_for_deepseek_kv_cache():
    from src.pipeline.stages.skills_pipeline import _build_followup_messages

    ctx = PipelineContext(
        message="عايز سعر الجزمة",
        thread_id="t1",
        company_id="comp_1",
        customer_id="cust_1",
        system_prompt="static system",
    )
    ctx._turn_time_ctx = "[Time: 10:45 UTC]"

    fake_resp = MagicMock(text="", tool_calls=[], reasoning_content=None)
    msgs = await _build_followup_messages(ctx, fake_resp, [])
    user_msg = [m for m in msgs if m["role"] == "user"][-1]["content"]
    assert "[Time: 10:45 UTC]" in user_msg


def test_build_skill_tool_dicts_is_deterministically_sorted():
    from src.pipeline.stages.skills_pipeline import _build_skill_tool_dicts

    s_z = SimpleNamespace(name="zeta_tool", description="z", parameters={"type": "object", "properties": {}})
    s_a = SimpleNamespace(name="alpha_tool", description="a", parameters={"type": "object", "properties": {}})
    s_m = SimpleNamespace(name="mid_tool", description="m", parameters={"type": "object", "properties": {}})
    ctx = PipelineContext(message="hi", thread_id="t1", company_id="c1", customer_id="u1")

    names_1 = [t["function"]["name"] for t in _build_skill_tool_dicts([s_z, s_a, s_m], ctx)]
    names_2 = [t["function"]["name"] for t in _build_skill_tool_dicts([s_m, s_z, s_a], ctx)]
    assert names_1 == ["alpha_tool", "mid_tool", "zeta_tool"]
    assert names_1 == names_2


@pytest.mark.asyncio
async def test_prompt_cache_service_isolates_api_keys_and_tracks_validity():
    svc = PromptCacheService()
    svc._settings = SimpleNamespace(google_gemini_model="gemini-2.5-flash", prompt_cache_min_tokens=50)
    large_text = "static policy instructions " * 60

    with patch.object(
        svc,
        "_create_cached_content",
        new_callable=AsyncMock,
        side_effect=["cachedContents/keyA_1", "cachedContents/keyB_2"],
    ) as mock_create:
        r_a = await svc.get_or_create_cached_prompt("comp_1", "agent_static", large_text, api_key="AIza_KEY_A")
        r_b = await svc.get_or_create_cached_prompt("comp_1", "agent_static", large_text, api_key="AIza_KEY_B")

    assert r_a.cached_content_name == "cachedContents/keyA_1"
    assert r_b.cached_content_name == "cachedContents/keyB_2"
    assert mock_create.await_count == 2
    assert svc.is_valid_name("cachedContents/keyA_1") is True

    svc.invalidate_by_name("cachedContents/keyA_1")
    assert svc.is_valid_name("cachedContents/keyA_1") is False
    assert svc.is_valid_name("cachedContents/keyB_2") is True


