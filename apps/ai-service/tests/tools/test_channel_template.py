"""Unit tests for Amazon template tools (`channel_template.py`)."""

from __future__ import annotations

import asyncio
import base64
from unittest.mock import patch

from pydantic import ValidationError

from src.context.multimodal import excel_attachments, ingest_audio_and_pdf_attachments
from src.tools.backend_client import BackendAPIError
from src.tools.definitions.channel_listing import channel_listing_validate_tool
from src.tools.definitions.channel_template import (
    ChannelTemplateExportInput,
    ChannelTemplateReadInput,
    ChannelTemplateSaveInput,
    channel_template_export,
    channel_template_export_tool,
    channel_template_read,
    channel_template_read_tool,
    channel_template_save,
    channel_template_save_tool,
)


class _RecordingClient:
    def __init__(self, responses: list[dict] | None = None, error: Exception | None = None):
        self.calls: list[dict] = []
        self.responses = list(responses or [])
        self.error = error

    async def request_capability(self, method, path, params=None, json_body=None):
        self.calls.append(
            {"method": method, "path": path, "params": params, "json_body": json_body}
        )
        if self.error is not None:
            raise self.error
        return self.responses.pop(0) if self.responses else {"success": True, "data": {}}


def _run(coro):
    return asyncio.run(coro)


def _patched(client):
    return patch("src.tools.definitions.channel_listing.get_backend_client", return_value=client)


def _excel_attachment(name: str, raw: bytes, *, mime: str = "text/csv") -> dict:
    return {
        "type": "excel",
        "filename": name,
        "mime_type": mime,
        "base64_data": base64.b64encode(raw).decode("ascii"),
    }


_TEMPLATE = {
    "id": "tpl_1",
    "fileName": "Amazon_Template.xlsx",
    "country": "EGY",
    "productTypes": ["SHOES"],
    "columnCount": 24,
    "requiredCount": 9,
    "uploadedAt": "2026-12-28T12:00:00Z",
}


def test_save_takes_the_single_excel_file_and_sends_it_to_backend():
    client = _RecordingClient(responses=[{"success": True, "data": _TEMPLATE}])
    raw = b"sku,name\nA1,Shoe\n"

    async def run():
        await ingest_audio_and_pdf_attachments("جهز القالب", [_excel_attachment("Amazon_Template.csv", raw)])
        assert excel_attachments.get()[0].name == "Amazon_Template.csv"
        return await channel_template_save(
            ChannelTemplateSaveInput(country="EGY", company_id="comp_1")
        )

    with _patched(client):
        result = _run(run())
    assert result["success"] is True
    assert client.calls[0]["method"] == "POST"
    assert client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/templates"
    assert client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "fileName": "Amazon_Template.csv",
        "contentBase64": base64.b64encode(raw).decode("ascii"),
        "country": "EGY",
    }
    formatted = channel_template_save_tool.format_result(result)
    assert "tpl_1" in formatted and "Amazon_Template.xlsx" in formatted
    assert "SHOES" in formatted and "24" in formatted


def test_save_picks_by_file_name_and_lists_names_when_ambiguous():
    first = b"sku,name\nA1,One\n"
    second = b"sku,name\nB2,Two\n"
    client = _RecordingClient(responses=[{"success": True, "data": _TEMPLATE}])

    async def run():
        await ingest_audio_and_pdf_attachments(
            "قالبين",
            [_excel_attachment("first.csv", first), _excel_attachment("second.csv", second)],
        )
        ambiguous = await channel_template_save(ChannelTemplateSaveInput(company_id="comp_1"))
        chosen = await channel_template_save(
            ChannelTemplateSaveInput(file_name="SECOND.CSV", company_id="comp_1")
        )
        return ambiguous, chosen

    with _patched(client):
        ambiguous, chosen = _run(run())
    assert ambiguous["success"] is False
    assert ambiguous["code"] == "TEMPLATE_FILE_MISSING"
    assert "first.csv" in ambiguous["message"] and "second.csv" in ambiguous["message"]
    assert "first.csv" in channel_template_save_tool.format_result(ambiguous)
    assert chosen["success"] is True
    assert len(client.calls) == 1
    assert client.calls[0]["json_body"]["fileName"] == "second.csv"
    assert client.calls[0]["json_body"]["contentBase64"] == base64.b64encode(second).decode("ascii")


def test_pre_extracted_excel_with_data_is_also_captured_without_leaking_bytes():
    client = _RecordingClient(responses=[{"success": True, "data": _TEMPLATE}])
    raw = b"PK\x03\x04private-template-bytes"

    async def run():
        message, remaining = await ingest_audio_and_pdf_attachments(
            "القالب",
            [
                {
                    "type": "excel",
                    "filename": "pre.xlsx",
                    "mime_type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    "extracted_text": "الاسم | السعر\nحذاء | 500",
                    "base64_data": base64.b64encode(raw).decode("ascii"),
                }
            ],
        )
        assert "الاسم | السعر" in message and remaining == []
        assert base64.b64encode(raw).decode("ascii") not in message
        assert raw.decode("latin-1") not in message
        return await channel_template_save(ChannelTemplateSaveInput(company_id="comp_1"))

    with _patched(client):
        result = _run(run())
    assert result["success"] is True
    assert client.calls[0]["json_body"]["fileName"] == "pre.xlsx"
    assert client.calls[0]["json_body"]["contentBase64"] == base64.b64encode(raw).decode("ascii")


def test_read_lists_templates_and_formats_fields_like_category_fields():
    client = _RecordingClient(
        responses=[
            {"success": True, "data": {"templates": [_TEMPLATE]}},
            {
                "success": True,
                "data": {
                    "category": "SHOES",
                    "productTypes": ["SHOES", "SNEAKERS"],
                    "fields": [
                        {
                            "key": "color",
                            "label": "اللون",
                            "type": "select",
                            "required": True,
                            "options": ["أحمر", "أزرق"],
                        },
                        {"key": "material", "label": "الخامة", "type": "text", "required": False},
                    ],
                },
            },
        ]
    )
    with _patched(client):
        templates_result = _run(
            channel_template_read(ChannelTemplateReadInput(country="EGY", company_id="comp_1"))
        )
        fields_result = _run(
            channel_template_read(
                ChannelTemplateReadInput(template_id="tpl/1", company_id="comp_1")
            )
        )
    assert client.calls[0] == {
        "method": "GET",
        "path": "/api/v1/marketplace-hub/listings/templates",
        "params": {"country": "EGY", "companyId": "comp_1"},
        "json_body": None,
    }
    templates_text = channel_template_read_tool.format_result(templates_result)
    assert "tpl_1" in templates_text and "Amazon_Template.xlsx" in templates_text
    assert "SHOES" in templates_text and "24" in templates_text and "9" in templates_text

    assert client.calls[1]["path"] == "/api/v1/marketplace-hub/listings/templates/tpl%2F1/fields"
    assert client.calls[1]["params"] == {"companyId": "comp_1"}
    fields_text = channel_template_read_tool.format_result(fields_result)
    assert "SHOES" in fields_text and "SNEAKERS" in fields_text
    assert "color" in fields_text and "مطلوب" in fields_text
    assert "أحمر" in fields_text and "أزرق" in fields_text
    assert "material" in fields_text and "اختياري" in fields_text
    assert "حقول التصنيف" in fields_text


def test_read_returns_auto_filled_and_names_them_as_filled_automatically():
    auto_filled = [
        {"key": "barcode", "label": "الباركود"},
        {"key": "brand"},
        "not-a-dict",
    ]
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "category": "SHOES",
                    "productTypes": ["SHOES"],
                    "fields": [
                        {"key": "color", "label": "اللون", "type": "select", "required": True}
                    ],
                    "autoFilled": auto_filled,
                },
            }
        ]
    )
    with _patched(client):
        result = _run(
            channel_template_read(
                ChannelTemplateReadInput(template_id="tpl_1", company_id="comp_1")
            )
        )
    assert result["autoFilled"] == auto_filled
    formatted = channel_template_read_tool.format_result(result)
    assert (
        "- مطلوبة وبتتملي تلقائي من بيانات المنتج والمسودة (ما تسألش عنها كحقول): الباركود، brand"
        in formatted
    )
    assert "not-a-dict" not in formatted
    assert formatted.count("مطلوبة وبتتملي تلقائي") == 1


def test_read_without_auto_filled_still_works_for_older_backend():
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "category": "SHOES",
                    "productTypes": ["SHOES"],
                    "fields": [
                        {"key": "color", "label": "اللون", "type": "select", "required": True}
                    ],
                },
            },
            {"success": True, "data": {"category": "SHOES", "fields": []}},
        ]
    )
    with _patched(client):
        result = _run(
            channel_template_read(
                ChannelTemplateReadInput(template_id="tpl_1", company_id="comp_1")
            )
        )
        empty_result = _run(
            channel_template_read(
                ChannelTemplateReadInput(template_id="tpl_1", company_id="comp_1")
            )
        )
    assert result["autoFilled"] == []
    formatted = channel_template_read_tool.format_result(result)
    assert "color" in formatted
    assert "مطلوبة وبتتملي تلقائي" not in formatted
    empty_formatted = channel_template_read_tool.format_result(empty_result)
    assert "مفيش حقول مطلوبة للتصنيف ده." in empty_formatted
    assert "مفيش حقول تانية محتاجة إجابة." not in empty_formatted


def test_read_empty_fields_with_auto_filled_replaces_the_no_fields_line():
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "category": "SHOES",
                    "productTypes": ["SHOES"],
                    "fields": [],
                    "autoFilled": [{"key": "barcode", "label": "الباركود"}],
                },
            }
        ]
    )
    with _patched(client):
        result = _run(
            channel_template_read(
                ChannelTemplateReadInput(template_id="tpl_1", company_id="comp_1")
            )
        )
    formatted = channel_template_read_tool.format_result(result)
    assert "مفيش حقول مطلوبة للتصنيف ده." not in formatted
    assert "- مفيش حقول تانية محتاجة إجابة." in formatted
    assert (
        "- مطلوبة وبتتملي تلقائي من بيانات المنتج والمسودة (ما تسألش عنها كحقول): الباركود"
        in formatted
    )


def test_export_returns_link_skipped_reasons_and_never_claims_published():
    payload = {
        "url": "https://files.maxp.online/templates/tpl_1.xlsx",
        "fileName": "Amazon_Template.xlsx",
        "exported": [
            {
                "listingId": "lst_1",
                "sku": "SKU-1",
                "name": "حذاء رياضي",
                "price": 500,
                "currency": "EGP",
                "stock": 10,
            }
        ],
        "skipped": [
            {
                "listingId": "lst_2",
                "name": "تيشيرت",
                "blockers": [{"field": "barcode", "message": "الباركود ناقص"}],
            }
        ],
        "warnings": [{"field": "price", "message": "السعر أقل من التعادل"}],
    }
    client = _RecordingClient(responses=[{"success": True, "data": payload}])
    with _patched(client):
        result = _run(
            channel_template_export(
                ChannelTemplateExportInput(
                    template_id="tpl/1",
                    listing_ids=["lst_1", "lst_2"],
                    company_id="comp_1",
                )
            )
        )
    assert result["success"] is True
    assert client.calls[0]["method"] == "POST"
    assert client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/templates/tpl%2F1/export"
    assert client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "listingIds": ["lst_1", "lst_2"],
    }
    formatted = channel_template_export_tool.format_result(result)
    for text in (
        "https://files.maxp.online/templates/tpl_1.xlsx",
        "Amazon_Template.xlsx",
        "lst_1",
        "SKU-1",
        "حذاء رياضي",
        "10",
        "lst_2",
        "تيشيرت",
        "barcode",
        "الباركود ناقص",
        "السعر أقل من التعادل",
        "Seller Central",
        "مش منشور",
        "الكمية",
    ):
        assert text in formatted, text
    assert "تم النشر" not in formatted


def test_export_rejects_empty_too_many_and_missing_company_id():
    for listing_ids in ([], [f"lst_{index}" for index in range(101)]):
        try:
            ChannelTemplateExportInput(template_id="tpl_1", listing_ids=listing_ids)
        except ValidationError:
            pass
        else:
            raise AssertionError("listing_ids must be 1-100")

    class _NeverClient:
        async def request_capability(self, *args, **kwargs):
            raise AssertionError("backend must not be called without company_id")

    with _patched(_NeverClient()):
        results = [
            _run(
                channel_template_export(
                    ChannelTemplateExportInput(template_id="tpl_1", listing_ids=["lst_1"])
                )
            ),
            _run(channel_template_read(ChannelTemplateReadInput())),
            _run(channel_template_save(ChannelTemplateSaveInput())),
        ]
    for result in results:
        assert result["success"] is False
        assert result["code"] == "COMPANY_ID_REQUIRED"


def test_errors_keep_code_message_details_and_skipped():
    error = BackendAPIError(
        message="الملف مش معروف",
        status_code=422,
        details={
            "success": False,
            "code": "TEMPLATE_UNRECOGNIZED",
            "message": "الملف مش قالب أمازون معروف",
            "errors": ["شيت مختلف"],
            "skipped": [
                {
                    "listingId": "lst_2",
                    "name": "تيشيرت",
                    "blockers": [{"field": "barcode", "message": "الباركود ناقص"}],
                }
            ],
        },
    )

    async def run():
        await ingest_audio_and_pdf_attachments(
            "", [_excel_attachment("template.csv", b"sku,name\nA1,One\n")]
        )
        return await channel_template_save(ChannelTemplateSaveInput(company_id="comp_1"))

    with _patched(_RecordingClient(error=error)):
        result = _run(run())
    assert result["success"] is False
    assert result["code"] == "TEMPLATE_UNRECOGNIZED"
    assert result["skipped"][0]["listingId"] == "lst_2"
    formatted = channel_template_save_tool.format_result(result)
    assert "TEMPLATE_UNRECOGNIZED" in formatted
    assert "الملف مش قالب أمازون معروف" in formatted
    assert "شيت مختلف" in formatted

    export_text = channel_template_export_tool.format_result(result)
    assert "TEMPLATE_UNRECOGNIZED" in export_text
    assert "lst_2" in export_text and "الباركود ناقص" in export_text


def test_second_turn_cannot_see_the_first_turns_excel_file():
    client = _RecordingClient(responses=[{"success": True, "data": _TEMPLATE}])

    async def run():
        await ingest_audio_and_pdf_attachments(
            "أول ملف", [_excel_attachment("amazon.csv", b"sku,name\nA1,One\n")]
        )
        first = await channel_template_save(ChannelTemplateSaveInput(company_id="comp_1"))
        await ingest_audio_and_pdf_attachments("", [])
        assert excel_attachments.get() == ()
        second = await channel_template_save(ChannelTemplateSaveInput(company_id="comp_1"))
        return first, second

    with _patched(client):
        first, second = _run(run())
    assert first["success"] is True
    assert second["success"] is False
    assert second["code"] == "TEMPLATE_FILE_MISSING"
    assert len(client.calls) == 1


def test_template_tool_classification_and_input_models():
    from src.tools.registry import ADVANCED_TOOL_NAMES, get_tool

    assert "channel_template_read" in ADVANCED_TOOL_NAMES
    for name in ("channel_template_save", "channel_template_read", "channel_template_export"):
        tool = get_tool(name)
        assert tool is not None, name
        assert tool.approval_mode == "never_require", name
        assert "company_id" in tool.input_model.model_fields, name
    assert channel_listing_validate_tool is not None
