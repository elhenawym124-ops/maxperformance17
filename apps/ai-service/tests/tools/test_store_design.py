"""Unit tests for storefront design tools (`store_design.py`).

Mock backend client and cover request shapes, bridge identity, approvals,
error propagation (code + message + every error detail), and missing company id.
"""

from __future__ import annotations

import asyncio
from unittest.mock import patch

from src.tools.backend_client import BackendAPIError, _strict_capability_identity
from src.tools.definitions.store_design import (
    StoreDesignColors,
    StoreDesignDraftDiscardInput,
    StoreDesignDraftSaveInput,
    StoreDesignPublishInput,
    StoreDesignReadInput,
    StoreDesignRestoreInput,
    StoreDesignSectionOp,
    StoreDesignShape,
    StoreDesignTypography,
    StoreSectionCatalogInput,
    StoreThemeSearchInput,
    store_design_draft_discard,
    store_design_draft_discard_tool,
    store_design_draft_save,
    store_design_draft_save_tool,
    store_design_publish,
    store_design_publish_tool,
    store_design_read,
    store_design_read_tool,
    store_design_restore,
    store_design_restore_tool,
    store_section_catalog,
    store_section_catalog_tool,
    store_theme_search,
    store_theme_search_tool,
)


class _RecordingClient:
    def __init__(self, responses: list[dict] | None = None, error: Exception | None = None):
        self.calls: list[dict] = []
        self.responses = list(responses or [])
        self.error = error

    async def request_capability(self, method, path, params=None, json_body=None):
        assert _strict_capability_identity.get() is True, "must run inside strict_capability_identity()"
        self.calls.append(
            {"method": method, "path": path, "params": params, "json_body": json_body}
        )
        if self.error is not None:
            raise self.error
        return self.responses.pop(0) if self.responses else {"success": True, "data": {}}


def _run(coro):
    return asyncio.run(coro)


def _patched(client):
    return patch("src.tools.definitions.store_design.get_backend_client", return_value=client)


def test_read_sends_get_params_and_unwraps_design():
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "themeId": "tpl-1",
                    "themeName": "قالب تجريبي",
                    "colors": {"primary": "#112233"},
                    "typography": {"headingFont": "Cairo"},
                    "shape": {"borderRadius": 12},
                    "draft": {"themeId": "tpl-1", "updatedAt": "2026-01-01T10:00:00Z", "source": "agent"},
                    "pages": {
                        "home": {
                            "source": "custom",
                            "sections": [
                                {"index": 0, "type": "hero-banner", "label": "الهيرو", "variant": "split"}
                            ],
                        }
                    },
                    "revisions": [{"id": "rev_1", "revisionNumber": 3, "note": "store designer agent"}],
                },
            }
        ]
    )
    with _patched(client):
        result = _run(store_design_read(StoreDesignReadInput(page="home", view="draft", company_id="comp_1")))
    assert result["success"] is True
    assert result["design"]["themeName"] == "قالب تجريبي"
    assert client.calls == [
        {
            "method": "GET",
            "path": "/api/v1/storefront-design",
            "params": {"view": "draft", "page": "home", "companyId": "comp_1"},
            "json_body": None,
        }
    ]
    formatted = store_design_read_tool.format_result(result)
    assert "قالب تجريبي" in formatted
    assert "hero-banner" in formatted
    assert "rev_1" in formatted


def test_theme_search_sends_query_free_and_limit():
    client = _RecordingClient(
        responses=[{"success": True, "data": [{"themeId": "tpl-2", "name": "متجر", "requiresPurchase": False}]}]
    )
    with _patched(client):
        result = _run(
            store_theme_search(
                StoreThemeSearchInput(query="ملابس", free_only=True, limit=5, company_id="comp_1")
            )
        )
    assert result["success"] is True
    assert result["themes"][0]["themeId"] == "tpl-2"
    assert client.calls[0]["method"] == "GET"
    assert client.calls[0]["path"] == "/api/v1/storefront-design/themes"
    assert client.calls[0]["params"] == {
        "query": "ملابس",
        "limit": 5,
        "free": "true",
        "companyId": "comp_1",
    }
    assert "tpl-2" in store_theme_search_tool.format_result(result)


def test_section_catalog_supports_page_list_and_type_detail():
    list_client = _RecordingClient(
        responses=[{"success": True, "data": [{"type": "hero-banner", "label": "هيرو", "variantCount": 3}]}]
    )
    with _patched(list_client):
        list_result = _run(store_section_catalog(StoreSectionCatalogInput(company_id="comp_1")))
    assert list_client.calls[0]["path"] == "/api/v1/storefront-design/sections"
    assert list_client.calls[0]["params"] == {"page": "home", "companyId": "comp_1"}
    assert "hero-banner" in store_section_catalog_tool.format_result(list_result)

    detail_client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "label": "هيرو",
                    "variants": [{"value": "split", "label": "مقسم"}],
                    "fields": [{"key": "title", "label": "العنوان", "type": "text"}],
                },
            }
        ]
    )
    with _patched(detail_client):
        detail_result = _run(
            store_section_catalog(
                StoreSectionCatalogInput(section_type="hero-banner", company_id="comp_1")
            )
        )
    assert detail_client.calls[0]["params"] == {"type": "hero-banner", "companyId": "comp_1"}
    formatted = store_section_catalog_tool.format_result(detail_result)
    assert "split" in formatted and "title" in formatted


def test_draft_save_builds_typed_body_and_full_editor_url():
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "draft": {"themeId": "tpl-9", "updatedAt": "2026-01-02T09:00:00Z"},
                    "changes": [{"label": "اللون الأساسي", "before": "#000000", "after": "#b23a1a"}],
                    "warnings": ["تباين النص قريب من الحد"],
                    "editorPath": "/settings/storefront/editor?draft=1&theme=tpl-9",
                    "requiresPurchase": True,
                    "price": 290,
                },
            }
        ]
    )
    input_data = StoreDesignDraftSaveInput(
        theme_id="tpl-9",
        colors=StoreDesignColors(primary="#b23a1a", primary_foreground="#ffffff"),
        typography=StoreDesignTypography(heading_font="Cairo", body_font="Tajawal", base_font_size=16),
        shape=StoreDesignShape(border_radius="12px", button_radius=999),
        section_ops=[
            StoreDesignSectionOp(
                op="update", page="home", index=0, expect_type="hero-banner", variant="split",
                settings={"title": "عرض جديد"},
            ),
            StoreDesignSectionOp(op="add", page="home", index=1, type="product-grid", variant="grid-4"),
            StoreDesignSectionOp(op="remove", page="shop", index=2, expect_type="banner"),
            StoreDesignSectionOp(op="move", page="pdp", index=3, expect_type="reviews", to_index=1),
        ],
        on_existing_draft="continue",
        dry_run=True,
        company_id="comp_1",
    )
    with _patched(client):
        result = _run(store_design_draft_save(input_data))

    body = client.calls[0]["json_body"]
    assert client.calls[0]["method"] == "PUT"
    assert client.calls[0]["path"] == "/api/v1/storefront-design/draft"
    assert body == {
        "companyId": "comp_1",
        "themeId": "tpl-9",
        "colors": {"primary": "#b23a1a", "primaryForeground": "#ffffff"},
        "typography": {"headingFont": "Cairo", "bodyFont": "Tajawal", "baseFontSize": 16},
        "shape": {"borderRadius": "12px", "buttonRadius": 999},
        "sectionOps": [
            {
                "op": "update", "page": "home", "index": 0, "expectType": "hero-banner",
                "variant": "split", "settings": {"title": "عرض جديد"},
            },
            {"op": "add", "page": "home", "index": 1, "type": "product-grid", "variant": "grid-4"},
            {"op": "remove", "page": "shop", "index": 2, "expectType": "banner"},
            {"op": "move", "page": "pdp", "index": 3, "expectType": "reviews", "toIndex": 1},
        ],
        "onExistingDraft": "continue",
        "dryRun": True,
    }
    assert result["success"] is True
    assert result["editorUrl"] == "https://maxp.online/settings/storefront/editor?draft=1&theme=tpl-9"
    formatted = store_design_draft_save_tool.format_result(result)
    assert "https://maxp.online/settings/storefront/editor?draft=1&theme=tpl-9" in formatted
    assert "#000000" in formatted and "#b23a1a" in formatted
    assert "290" in formatted
    assert "تباين النص قريب من الحد" in formatted
    assert "الموبايل" in formatted


def test_draft_save_omits_false_dry_run_and_none_fields():
    client = _RecordingClient(responses=[{"success": True, "data": {"draft": {"themeId": "tpl-1"}}}])
    with _patched(client):
        result = _run(store_design_draft_save(StoreDesignDraftSaveInput(theme_id="tpl-1", company_id="comp_1")))
    assert result["success"] is True
    assert client.calls[0]["json_body"] == {"companyId": "comp_1", "themeId": "tpl-1"}


def test_draft_discard_deletes_only_draft():
    client = _RecordingClient(responses=[{"success": True, "data": {"discarded": True}}])
    with _patched(client):
        result = _run(store_design_draft_discard(StoreDesignDraftDiscardInput(company_id="comp_1")))
    assert result["success"] is True
    assert result["discarded"] is True
    assert client.calls[0] == {
        "method": "DELETE",
        "path": "/api/v1/storefront-design/draft",
        "params": {"companyId": "comp_1"},
        "json_body": None,
    }
    assert "المسودة" in store_design_draft_discard_tool.format_result(result)


def test_publish_sends_draft_updated_at_and_formats_previous_revision():
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "published": True,
                    "themeId": "tpl-9",
                    "previousRevisionId": "rev_77",
                    "storePath": "/",
                },
            }
        ]
    )
    with _patched(client):
        result = _run(
            store_design_publish(
                StoreDesignPublishInput(draft_updated_at="2026-01-02T09:00:00Z", summary="ألوان جديدة للرئيسية", company_id="comp_1")
            )
        )
    assert result["success"] is True and result["published"] is True
    assert client.calls[0]["method"] == "POST"
    assert client.calls[0]["path"] == "/api/v1/storefront-design/draft/publish"
    assert client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "draftUpdatedAt": "2026-01-02T09:00:00Z",
    }
    formatted = store_design_publish_tool.format_result(result)
    assert "rev_77" in formatted and "tpl-9" in formatted


def test_restore_encodes_revision_id_and_posts_company_id():
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "message": "Restored to revision #3",
                "revision": {"id": "rev_new"},
                "data": {"designTokens": {}},
            }
        ]
    )
    with _patched(client):
        result = _run(
            store_design_restore(
                StoreDesignRestoreInput(revision_id="rev/1 x", summary="الرجوع للتصميم السابق", company_id="comp_1")
            )
        )
    assert result["success"] is True
    assert result["revisionId"] == "rev/1 x"
    assert client.calls[0] == {
        "method": "POST",
        "path": "/api/v1/storefront-settings/revisions/rev%2F1%20x/restore",
        "params": None,
        "json_body": {"companyId": "comp_1"},
    }
    assert "رجع للتصميم المحفوظ" in store_design_restore_tool.format_result(result)


def test_backend_error_keeps_code_message_and_all_errors_in_formatted_result():
    error = BackendAPIError(
        message="في أخطاء في التصميم",
        status_code=422,
        error_code=None,
        details={
            "success": False,
            "code": "DESIGN_INVALID",
            "message": "في أخطاء في التصميم",
            "errors": [
                {"field": "colors.primary", "message": "تباين اللون أقل من 3:1"},
                {"field": "sectionOps", "message": "القسم غير موجود في الكتالوج"},
                "اختار صفحة مسموحة",
            ],
        },
    )
    client = _RecordingClient(error=error)
    with _patched(client):
        result = _run(
            store_design_draft_save(
                StoreDesignDraftSaveInput(colors=StoreDesignColors(primary="#ffffff"), company_id="comp_1")
            )
        )
    assert result["success"] is False
    assert result["code"] == "DESIGN_INVALID"
    assert result["message"] == "في أخطاء في التصميم"
    assert len(result["errors"]) == 3
    formatted = store_design_draft_save_tool.format_result(result)
    for text in (
        "DESIGN_INVALID",
        "في أخطاء في التصميم",
        "colors.primary",
        "تباين اللون أقل من 3:1",
        "sectionOps",
        "القسم غير موجود في الكتالوج",
        "اختار صفحة مسموحة",
    ):
        assert text in formatted, text


def test_error_codes_from_details_reach_each_formatted_result():
    cases = [
        (
            "DRAFT_EXISTS",
            StoreDesignDraftSaveInput(theme_id="tpl-1", company_id="comp_1"),
            store_design_draft_save,
            store_design_draft_save_tool,
        ),
        (
            "DRAFT_NOT_AGENT",
            StoreDesignDraftDiscardInput(company_id="comp_1"),
            store_design_draft_discard,
            store_design_draft_discard_tool,
        ),
        (
            "LIVE_CHANGED",
            StoreDesignPublishInput(draft_updated_at="2026-01-02T09:00:00Z", summary="ألوان جديدة للرئيسية", company_id="comp_1"),
            store_design_publish,
            store_design_publish_tool,
        ),
        (
            "DRAFT_CHANGED",
            StoreDesignRestoreInput(revision_id="rev_1", summary="الرجوع للتصميم السابق", company_id="comp_1"),
            store_design_restore,
            store_design_restore_tool,
        ),
    ]
    for code, payload, func, tool in cases:
        error = BackendAPIError(
            message="رسالة من السيرفر",
            status_code=409,
            details={"success": False, "code": code, "message": "رسالة عربية للتاجر", "errors": ["تفصيل أول", "تفصيل تاني"]},
        )
        with _patched(_RecordingClient(error=error)):
            result = _run(func(payload))
        assert result["success"] is False
        assert result["code"] == code, code
        formatted = tool.format_result(result)
        assert code in formatted
        assert "رسالة عربية للتاجر" in formatted
        assert "تفصيل أول" in formatted and "تفصيل تاني" in formatted


def test_success_false_payload_is_returned_with_details():
    client = _RecordingClient(
        responses=[
            {
                "success": False,
                "code": "DESIGN_INVALID",
                "message": "قيم غير صالحة",
                "errors": [{"field": "typography.headingFont", "message": "خط غير مدعوم"}],
            }
        ]
    )
    with _patched(client):
        result = _run(
            store_design_draft_save(
                StoreDesignDraftSaveInput(typography=StoreDesignTypography(heading_font="Comic Sans"), company_id="comp_1")
            )
        )
    assert result["success"] is False
    assert result["code"] == "DESIGN_INVALID"
    assert "خط غير مدعوم" in store_design_draft_save_tool.format_result(result)


def test_publish_purchase_required_keeps_price_for_the_merchant():
    error = BackendAPIError(
        message="الثيم مدفوع ومش مملوك للتاجر.",
        status_code=402,
        details={
            "success": False,
            "code": "THEME_PURCHASE_REQUIRED",
            "message": "الثيم مدفوع ومش مملوك للتاجر.",
            "price": 490,
            "currency": "EGP",
            "themeId": "tpl-paid",
        },
    )
    with _patched(_RecordingClient(error=error)):
        result = _run(
            store_design_publish(
                StoreDesignPublishInput(draft_updated_at="2026-01-02T09:00:00Z", summary="ألوان جديدة للرئيسية", company_id="comp_1")
            )
        )
    assert result["success"] is False
    assert result["code"] == "THEME_PURCHASE_REQUIRED"
    assert result["price"] == 490
    formatted = store_design_publish_tool.format_result(result)
    assert "THEME_PURCHASE_REQUIRED" in formatted
    assert "490" in formatted and "EGP" in formatted


def test_all_tools_require_company_id_and_do_not_call_backend():
    class _NeverClient:
        async def request_capability(self, *args, **kwargs):
            raise AssertionError("backend must not be called without company_id")

    calls = [
        (store_design_read, StoreDesignReadInput()),
        (store_theme_search, StoreThemeSearchInput(query="x")),
        (store_section_catalog, StoreSectionCatalogInput()),
        (store_design_draft_save, StoreDesignDraftSaveInput()),
        (store_design_draft_discard, StoreDesignDraftDiscardInput()),
        (store_design_publish, StoreDesignPublishInput(draft_updated_at="t", summary="ألوان جديدة للرئيسية")),
        (store_design_restore, StoreDesignRestoreInput(revision_id="rev_1", summary="الرجوع للتصميم السابق")),
    ]
    with _patched(_NeverClient()):
        for func, payload in calls:
            result = _run(func(payload))
            assert result["success"] is False
            assert result["code"] == "COMPANY_ID_REQUIRED"


def test_tool_classification_and_input_models():
    from src.tools.registry import get_tool

    assert get_tool("store_design_publish").approval_mode == "always_require"
    assert get_tool("store_design_restore").approval_mode == "always_require"
    assert get_tool("store_design_draft_save").approval_mode == "never_require"
    assert get_tool("store_design_draft_discard").approval_mode == "never_require"
    for name in (
        "store_design_read",
        "store_theme_search",
        "store_section_catalog",
        "store_design_draft_save",
        "store_design_draft_discard",
        "store_design_publish",
        "store_design_restore",
    ):
        tool = get_tool(name)
        assert tool is not None, name
        assert tool.input_model is not None, name
        assert "company_id" in tool.input_model.model_fields, name

    # Nested models are strict so a typo in a colour key is rejected before the API.
    try:
        StoreDesignColors(primary="#112233", not_a_colour="#000000")
    except Exception as exc:
        assert "not_a_colour" in str(exc)
    else:
        raise AssertionError("StoreDesignColors must forbid unknown keys")


# ── The real chat path ────────────────────────────────────────────────────────
_CHAT_CALLS = {
    "store_design_read": {"page": "home"},
    "store_theme_search": {"query": "أحذية"},
    "store_section_catalog": {"page": "home"},
    "store_design_draft_save": {"typography": {"headingFont": "Cairo"}},
    "store_design_draft_discard": {},
    "store_design_publish": {"draft_updated_at": "2026-12-28T10:00:00Z", "summary": "خط جديد"},
    "store_design_restore": {"revision_id": "rev1", "summary": "الرجوع للشكل القديم"},
}


def test_every_tool_runs_with_the_fields_the_chat_adds():
    """The chat adds user_id and conversation_id to every call; refusing them broke all seven live."""
    import json

    from src.pipeline.context import PipelineContext
    import src.tools.registry  # noqa: F401  (registers every tool)
    from src.pipeline.stages.skills_pipeline import _execute_one_tool
    from src.skills.registry import get_skill_registry
    from src.tools.gateway import gateway

    registry = get_skill_registry()

    async def run(name: str, args: dict) -> dict:
        ctx = PipelineContext(
            message="صممي متجري", thread_id="t1", conversation_id="c1", company_id="comp1", customer_id="merchant"
        )
        call = {"function": {"name": name, "arguments": json.dumps(args)}}
        result = await _execute_one_tool(ctx, registry, call)
        if result["status"] == "awaiting_approval":
            return await gateway.execute(name, "comp1", input_data=result["action_args"], approval_granted=True)
        return result

    # A call that could only fail after the merchant approves it must not become an approval card.
    refused = _run(run("store_design_publish", {"draft_updated_at": "2026-12-28T10:00:00Z", "summary": "x"}))
    assert refused["status"] == "failed"

    for name, args in _CHAT_CALLS.items():
        client = _RecordingClient()
        with patch("src.tools.definitions.store_design.get_backend_client", return_value=client):
            result = _run(run(name, args))
        assert client.calls, f"{name} never reached the store: {result}"
        sent = {**(client.calls[0]["params"] or {}), **(client.calls[0]["json_body"] or {})}
        assert sent["companyId"] == "comp1"
        assert not {"user_id", "conversation_id"} & set(sent), name
