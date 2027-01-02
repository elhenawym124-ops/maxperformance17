"""Unit tests for channel listing tools (`channel_listing.py`).

Mock backend client and cover request shapes, bridge identity, approvals,
error propagation (code + message + every error detail), formatting of
blockers/pricing/status/id/updatedAt and missing company id.
"""

from __future__ import annotations

import asyncio
from unittest.mock import patch

from pydantic import ValidationError

from src.tools.backend_client import BackendAPIError, _strict_capability_identity
from src.tools.definitions.channel_listing import (
    ChannelCategoryFieldsInput,
    ChannelCategorySearchInput,
    ChannelListingDraftDeleteInput,
    ChannelListingDraftSaveInput,
    ChannelListingImageIsolateInput,
    ChannelListingImageUseInput,
    ChannelListingOfferUpdateInput,
    ChannelListingPublishInput,
    ChannelListingReadInput,
    ChannelListingStatusRefreshInput,
    ChannelListingValidateInput,
    ChannelProductsCheckInput,
    channel_category_fields,
    channel_category_fields_tool,
    channel_category_search,
    channel_category_search_tool,
    channel_listing_draft_delete,
    channel_listing_draft_delete_tool,
    channel_listing_draft_save,
    channel_listing_draft_save_tool,
    channel_listing_image_isolate,
    channel_listing_image_isolate_tool,
    channel_listing_image_use,
    channel_listing_image_use_tool,
    channel_listing_offer_update,
    channel_listing_offer_update_tool,
    channel_listing_publish,
    channel_listing_publish_tool,
    channel_listing_read,
    channel_listing_read_tool,
    channel_listing_status_refresh,
    channel_listing_status_refresh_tool,
    channel_listing_validate,
    channel_listing_validate_tool,
    channel_products_check,
    channel_products_check_tool,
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
    return patch("src.tools.definitions.channel_listing.get_backend_client", return_value=client)


_LISTING = {
    "id": "lst_1",
    "platform": "amazon",
    "country": "EGY",
    "productId": "pr_1",
    "variantId": None,
    "productName": "حذاء رياضي",
    "sku": "SKU-1",
    "status": "READY",
    "draft": {
        "category": "shoes",
        "brand": "Generic",
        "titleEn": "Running Shoes",
        "descriptionEn": "Light running shoes",
        "price": 500,
        "stock": 10,
        "barcode": "6221234567890",
    },
    "images": ["https://cdn.example.com/1.jpg"],
    "blockers": [{"field": "category", "message": "التصنيف مش موجود"}],
    "warnings": [{"field": "stock", "message": "المخزون قليل"}],
    "pricing": {
        "price": 500,
        "currency": "EGP",
        "breakEven": 420,
        "estimatedNet": 78,
        "estimated": True,
    },
    "remote": {"id": "amz_1", "status": "IN_REVIEW", "messages": ["في انتظار المراجعة"]},
    "updatedAt": "2026-12-28T12:00:00Z",
    "publishedAt": None,
}


def _isolation(number: int, image_count: int = 4, status: str = "PENDING") -> dict:
    return {
        "imageNumber": number,
        "imageCount": image_count,
        "status": status,
        "sourceUrl": f"https://cdn.example.com/{number}.jpg",
        "url": f"https://cdn.example.com/{number}.png",
        "notes": [],
    }


def test_products_check_sends_get_params_and_formats_missing_and_listing():
    client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "products": [
                        {
                            "productId": "pr_1",
                            "name": "حذاء رياضي",
                            "nameEn": "Running Shoes",
                            "sku": "SKU-1",
                            "barcode": None,
                            "price": 500,
                            "cost": 300,
                            "stock": 10,
                            "imageCount": 3,
                            "variants": [
                                {"variantId": "v_1", "name": "أحمر", "sku": "SKU-1-R", "barcode": "6221", "price": 520, "stock": 4}
                            ],
                            "missing": [{"field": "barcode", "message": "الباركود ناقص"}],
                            "listing": {"id": "lst_1", "status": "DRAFT"},
                        }
                    ]
                },
            }
        ]
    )
    with _patched(client):
        result = _run(
            channel_products_check(
                ChannelProductsCheckInput(
                    platform="amazon", country="EGY", search="حذاء", limit=10, company_id="comp_1"
                )
            )
        )
    assert result["success"] is True
    assert result["products"][0]["productId"] == "pr_1"
    assert client.calls == [
        {
            "method": "GET",
            "path": "/api/v1/marketplace-hub/listings/products",
            "params": {
                "platform": "amazon",
                "country": "EGY",
                "limit": 10,
                "search": "حذاء",
                "companyId": "comp_1",
            },
            "json_body": None,
        }
    ]
    formatted = channel_products_check_tool.format_result(result)
    assert "pr_1" in formatted and "الباركود ناقص" in formatted
    assert "lst_1" in formatted and "DRAFT" in formatted and "v_1" in formatted


def test_category_search_and_fields_send_params_and_format_options():
    search_client = _RecordingClient(
        responses=[{"success": True, "data": {"categories": [{"code": "shoes", "name": "أحذية"}]}}]
    )
    with _patched(search_client):
        search_result = _run(
            channel_category_search(
                ChannelCategorySearchInput(
                    platform="noon", country="KSA", query="حذاء", company_id="comp_1"
                )
            )
        )
    assert search_client.calls[0]["method"] == "GET"
    assert search_client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/categories"
    assert search_client.calls[0]["params"] == {
        "platform": "noon",
        "country": "KSA",
        "query": "حذاء",
        "companyId": "comp_1",
    }
    assert "shoes" in channel_category_search_tool.format_result(search_result)

    fields_client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "category": "shoes",
                    "fields": [
                        {
                            "key": "color",
                            "label": "اللون",
                            "type": "select",
                            "required": True,
                            "options": ["أحمر", "أزرق"],
                        },
                        {
                            "key": "material",
                            "label": "الخامة",
                            "type": "text",
                            "required": False,
                        },
                    ],
                },
            }
        ]
    )
    with _patched(fields_client):
        fields_result = _run(
            channel_category_fields(
                ChannelCategoryFieldsInput(
                    platform="amazon", country="EGY", category="shoes", company_id="comp_1"
                )
            )
        )
    assert fields_client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/category-fields"
    assert fields_client.calls[0]["params"] == {
        "platform": "amazon",
        "country": "EGY",
        "category": "shoes",
        "companyId": "comp_1",
    }
    formatted = channel_category_fields_tool.format_result(fields_result)
    assert "color" in formatted and "select" in formatted and "مطلوب" in formatted
    assert "أحمر" in formatted and "أزرق" in formatted
    assert "material" in formatted and "اختياري" in formatted


def test_listing_read_supports_list_and_single_with_quoted_id():
    list_client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "listings": [
                        {
                            "id": "lst_1",
                            "platform": "amazon",
                            "country": "EGY",
                            "productName": "حذاء",
                            "status": "DRAFT",
                            "updatedAt": "2026-12-28T12:00:00Z",
                        }
                    ]
                },
            }
        ]
    )
    with _patched(list_client):
        list_result = _run(
            channel_listing_read(
                ChannelListingReadInput(
                    platform="amazon", country="EGY", status="DRAFT", company_id="comp_1"
                )
            )
        )
    assert list_client.calls[0] == {
        "method": "GET",
        "path": "/api/v1/marketplace-hub/listings",
        "params": {
            "platform": "amazon",
            "country": "EGY",
            "status": "DRAFT",
            "companyId": "comp_1",
        },
        "json_body": None,
    }
    assert "lst_1" in channel_listing_read_tool.format_result(list_result)

    single_client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(single_client):
        single_result = _run(
            channel_listing_read(
                ChannelListingReadInput(listing_id="lst/1 x", company_id="comp_1")
            )
        )
    assert single_client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/lst%2F1%20x"
    assert single_client.calls[0]["params"] == {"companyId": "comp_1"}
    formatted = channel_listing_read_tool.format_result(single_result)
    assert "lst_1" in formatted
    assert "READY" in formatted
    assert "2026-12-28T12:00:00Z" in formatted
    assert "التصنيف مش موجود" in formatted
    assert "المخزون قليل" in formatted
    assert "تقديري" in formatted and "500" in formatted and "78" in formatted


def test_draft_save_maps_snake_case_to_camel_and_sends_only_given_keys():
    client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(client):
        result = _run(
            channel_listing_draft_save(
                ChannelListingDraftSaveInput(
                    platform="amazon",
                    country="EGY",
                    product_id="pr_1",
                    variant_id="v_1",
                    category="shoes",
                    brand="Generic",
                    title_en="Running Shoes",
                    title_ar="حذاء رياضي",
                    description_en="Light shoes",
                    description_ar="حذاء خفيف",
                    bullets_en=["خفيف", "متين"],
                    bullets_ar=["خفيف"],
                    attributes={"color": "red"},
                    price=500,
                    stock=10,
                    barcode="6221234567890",
                    barcode_exempt=True,
                    accept_loss=False,
                    warehouse_code="WH-1",
                    company_id="comp_1",
                )
            )
        )
    assert result["success"] is True
    assert client.calls[0]["method"] == "PUT"
    assert client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/draft"
    assert client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "platform": "amazon",
        "country": "EGY",
        "productId": "pr_1",
        "variantId": "v_1",
        "category": "shoes",
        "brand": "Generic",
        "titleEn": "Running Shoes",
        "titleAr": "حذاء رياضي",
        "descriptionEn": "Light shoes",
        "descriptionAr": "حذاء خفيف",
        "bulletsEn": ["خفيف", "متين"],
        "bulletsAr": ["خفيف"],
        "attributes": {"color": "red"},
        "price": 500,
        "stock": 10,
        "barcode": "6221234567890",
        "barcodeExempt": True,
        "acceptLoss": False,
        "warehouseCode": "WH-1",
    }
    formatted = channel_listing_draft_save_tool.format_result(result)
    assert "lst_1" in formatted and "READY" in formatted

    partial_client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(partial_client):
        _run(
            channel_listing_draft_save(
                ChannelListingDraftSaveInput(title_en="Updated", barcode_exempt=False, company_id="comp_1")
            )
        )
    assert partial_client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "titleEn": "Updated",
        "barcodeExempt": False,
    }


def test_validate_refresh_delete_and_publish_request_shapes():
    validate_client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(validate_client):
        validate_result = _run(
            channel_listing_validate(
                ChannelListingValidateInput(listing_id="lst/1", company_id="comp_1")
            )
        )
    assert validate_client.calls[0]["method"] == "POST"
    assert validate_client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/lst%2F1/validate"
    assert validate_client.calls[0]["json_body"] == {"companyId": "comp_1"}
    assert "READY" in channel_listing_validate_tool.format_result(validate_result)

    refresh_client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(refresh_client):
        refresh_result = _run(
            channel_listing_status_refresh(
                ChannelListingStatusRefreshInput(listing_id="lst_1", company_id="comp_1")
            )
        )
    assert refresh_client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/lst_1/refresh"
    assert refresh_client.calls[0]["json_body"] == {"companyId": "comp_1"}
    assert "IN_REVIEW" in channel_listing_status_refresh_tool.format_result(refresh_result)

    delete_client = _RecordingClient(responses=[{"success": True, "data": {"deleted": True}}])
    with _patched(delete_client):
        delete_result = _run(
            channel_listing_draft_delete(
                ChannelListingDraftDeleteInput(listing_id="lst_1", company_id="comp_1")
            )
        )
    assert delete_client.calls[0] == {
        "method": "DELETE",
        "path": "/api/v1/marketplace-hub/listings/lst_1",
        "params": {"companyId": "comp_1"},
        "json_body": None,
    }
    assert delete_result["success"] is True and delete_result["deleted"] is True
    assert "lst_1" in channel_listing_draft_delete_tool.format_result(delete_result)

    in_review = {**_LISTING, "status": "IN_REVIEW"}
    publish_client = _RecordingClient(responses=[{"success": True, "data": in_review}])
    with _patched(publish_client):
        publish_result = _run(
            channel_listing_publish(
                ChannelListingPublishInput(
                    listing_id="lst_1",
                    draft_updated_at="2026-12-28T12:00:00Z",
                    price=500,
                    summary="نشر حذاء رياضي على أمازون مصر بسعر 500 جنيه",
                    company_id="comp_1",
                )
            )
        )
    assert publish_client.calls[0]["method"] == "POST"
    assert publish_client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/lst_1/publish"
    assert publish_client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "draftUpdatedAt": "2026-12-28T12:00:00Z",
        "price": 500,
        "holdStock": True,
    }
    formatted = channel_listing_publish_tool.format_result(publish_result)
    assert "lst_1" in formatted and "تحت المراجعة" in formatted
    failed = channel_listing_publish_tool.format_result(
        {"success": True, "listing": {**_LISTING, "status": "FAILED"}}
    )
    assert "ما اتنشرش" in failed and "تحت المراجعة عند المنصة" not in failed


def test_publish_and_listing_format_held_stock_lines():
    held = {**_LISTING, "status": "IN_REVIEW", "stockHeld": True, "readyToOpen": False}
    formatted = channel_listing_publish_tool.format_result({"success": True, "listing": held})
    assert "- المخزون: محجوز على 0 لحد ما مراجعة المنصة تخلص" in formatted
    assert "بكمية 0" in formatted and "channel_listing_offer_update" in formatted

    ready = {**_LISTING, "status": "IN_REVIEW", "stockHeld": False, "readyToOpen": True}
    ready_formatted = channel_listing_read_tool.format_result({"success": True, "listing": ready})
    assert "- المراجعة خلصت: اعرض على التاجر فتح البيع بالكمية والسعر" in ready_formatted
    assert "محجوز على 0" not in ready_formatted


def test_offer_update_sends_only_given_fields():
    price_client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(price_client):
        result = _run(
            channel_listing_offer_update(
                ChannelListingOfferUpdateInput(
                    listing_id="lst_1",
                    draft_updated_at="2026-12-28T12:00:00Z",
                    price=550,
                    summary="تعديل سعر حذاء رياضي على أمازون مصر لـ 550 جنيه",
                    company_id="comp_1",
                )
            )
        )
    assert result["success"] is True
    assert price_client.calls[0]["method"] == "POST"
    assert price_client.calls[0]["path"] == "/api/v1/marketplace-hub/listings/lst_1/offer"
    assert price_client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "draftUpdatedAt": "2026-12-28T12:00:00Z",
        "price": 550,
    }
    formatted = channel_listing_offer_update_tool.format_result(result)
    assert "تحديث السعر والمخزون على منصة البيع" in formatted
    assert "lst_1" in formatted

    stock_client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(stock_client):
        _run(
            channel_listing_offer_update(
                ChannelListingOfferUpdateInput(
                    listing_id="lst_1",
                    draft_updated_at="2026-12-28T12:00:00Z",
                    stock=7,
                    summary="تعديل كمية حذاء رياضي على أمازون مصر لـ 7 قطع",
                    company_id="comp_1",
                )
            )
        )
    assert stock_client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "draftUpdatedAt": "2026-12-28T12:00:00Z",
        "stock": 7,
    }

    both_client = _RecordingClient(responses=[{"success": True, "data": _LISTING}])
    with _patched(both_client):
        _run(
            channel_listing_offer_update(
                ChannelListingOfferUpdateInput(
                    listing_id="lst_1",
                    draft_updated_at="2026-12-28T12:00:00Z",
                    price=600,
                    stock=0,
                    allow_unreviewed=True,
                    summary="تعديل سعر وكمية حذاء رياضي على أمازون مصر",
                    company_id="comp_1",
                )
            )
        )
    assert both_client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "draftUpdatedAt": "2026-12-28T12:00:00Z",
        "price": 600,
        "stock": 0,
        "allowUnreviewed": True,
    }


def test_offer_update_rejects_empty_update():
    for kwargs in (
        {},
        {"price": None, "stock": None},
    ):
        try:
            ChannelListingOfferUpdateInput(
                listing_id="lst_1",
                draft_updated_at="2026-12-28T12:00:00Z",
                summary="تعديل من غير سعر ولا كمية",
                company_id="comp_1",
                **kwargs,
            )
        except ValidationError:
            pass
        else:
            raise AssertionError("empty offer update must be rejected")


def test_image_isolate_and_use_post_right_paths_and_show_both_images():
    isolation = {
        "imageNumber": 1,
        "imageCount": 3,
        "status": "PENDING",
        "sourceUrl": "https://cdn.example.com/original.jpg",
        "url": "https://cdn.example.com/isolated.png",
        "notes": ["الصورة فيها ظل واضح"],
    }
    isolate_client = _RecordingClient(
        responses=[{"success": True, "data": {**_LISTING, "isolation": isolation}}]
    )
    with _patched(isolate_client):
        isolated = _run(
            channel_listing_image_isolate(
                ChannelListingImageIsolateInput(listing_id="lst/1", company_id="comp_1")
            )
        )
    assert isolated["success"] is True
    assert isolate_client.calls[0] == {
        "method": "POST",
        "path": "/api/v1/marketplace-hub/listings/lst%2F1/image-isolation",
        "params": None,
        "json_body": {"companyId": "comp_1", "imageNumber": 1},
    }
    assert isolated["images"] == [isolation]
    assert isolated["imageCount"] == 3
    assert isolated["failed"] == [] and isolated["not_done"] == []
    formatted = channel_listing_image_isolate_tool.format_result(isolated)
    assert "معاينة" in formatted
    assert "الصورة 1 من 3" in formatted
    assert "![الصورة الأصلية](https://cdn.example.com/original.jpg)" in formatted
    assert "![بعد العزل](https://cdn.example.com/isolated.png)" in formatted
    assert "- رابط الصورة بعد العزل: https://cdn.example.com/isolated.png" in formatted
    assert "الصورة فيها ظل واضح" in formatted
    assert "فيه صور تانية في الإعلان لسه ما اتعزلتش: 2، 3" in formatted

    approved_listing = {
        **_LISTING,
        "isolatedImages": [
            {
                "status": "APPROVED",
                "sourceUrl": "https://cdn.example.com/original.jpg",
                "url": "https://cdn.example.com/isolated.png",
                "notes": [],
                "createdAt": "2026-12-28T12:05:00Z",
            }
        ],
    }
    use_client = _RecordingClient(responses=[{"success": True, "data": approved_listing}])
    with _patched(use_client):
        used = _run(
            channel_listing_image_use(
                ChannelListingImageUseInput(
                    listing_id="lst_1",
                    urls=["https://cdn.example.com/isolated.png"],
                    summary="استخدام الصورة المعزولة لحذاء رياضي على أمازون مصر",
                    company_id="comp_1",
                )
            )
        )
    assert used["success"] is True
    assert use_client.calls[0] == {
        "method": "POST",
        "path": "/api/v1/marketplace-hub/listings/lst_1/image-isolation/decision",
        "params": None,
        "json_body": {
            "companyId": "comp_1",
            "use": True,
            "urls": ["https://cdn.example.com/isolated.png"],
        },
    }
    used_formatted = channel_listing_image_use_tool.format_result(used)
    assert "- الصور المعزولة: 1 مستخدمة في الإعلان" in used_formatted
    assert "https://cdn.example.com/isolated.png" in used_formatted


def test_image_tools_reject_blank_listing_id_before_calling_backend():
    class _NeverClient:
        async def request_capability(self, *args, **kwargs):
            raise AssertionError("backend must not be called without listing_id")

    with _patched(_NeverClient()):
        isolated = _run(
            channel_listing_image_isolate(
                ChannelListingImageIsolateInput(listing_id="  ", company_id="comp_1")
            )
        )
        used = _run(
            channel_listing_image_use(
                ChannelListingImageUseInput(
                    listing_id=" ",
                    urls=["https://cdn.example.com/isolated.png"],
                    summary="استخدام الصورة المعزولة في الإعلان",
                    company_id="comp_1",
                )
            )
        )
    assert isolated["success"] is False and isolated["code"] == "LISTING_ID_REQUIRED"
    assert used["success"] is False and used["code"] == "LISTING_ID_REQUIRED"


def test_listing_format_shows_isolated_image_state():
    pending_item = {
        "status": "PENDING",
        "sourceUrl": "https://cdn.example.com/original.jpg",
        "url": "https://cdn.example.com/isolated.png",
        "notes": [],
        "createdAt": "2026-12-28T12:05:00Z",
    }
    pending = {**_LISTING, "isolatedImages": [pending_item]}
    pending_formatted = channel_listing_read_tool.format_result({"success": True, "listing": pending})
    assert "- الصور المعزولة: 1 مستنية موافقة التاجر ومش مستخدمة" in pending_formatted

    approved = {
        **_LISTING,
        "isolatedImages": [{**pending_item, "status": "APPROVED"}],
    }
    approved_formatted = channel_listing_read_tool.format_result({"success": True, "listing": approved})
    assert "- الصور المعزولة: 1 مستخدمة في الإعلان" in approved_formatted
    assert "https://cdn.example.com/isolated.png" in approved_formatted

    mixed = {
        **_LISTING,
        "isolatedImages": [
            {**pending_item, "status": "APPROVED", "url": "https://cdn.example.com/a.png"},
            {**pending_item, "status": "APPROVED", "url": "https://cdn.example.com/b.png"},
            {**pending_item, "status": "PENDING", "url": "https://cdn.example.com/c.png"},
        ],
    }
    mixed_formatted = channel_listing_read_tool.format_result({"success": True, "listing": mixed})
    assert "- الصور المعزولة: 2 مستخدمة في الإعلان" in mixed_formatted
    assert "https://cdn.example.com/a.png" in mixed_formatted
    assert "https://cdn.example.com/b.png" in mixed_formatted
    assert "- الصور المعزولة: 1 مستنية موافقة التاجر ومش مستخدمة" in mixed_formatted

    legacy = {
        **_LISTING,
        "isolatedImage": {**pending_item, "status": "APPROVED"},
    }
    legacy_formatted = channel_listing_read_tool.format_result({"success": True, "listing": legacy})
    assert "- الصور المعزولة: 1 مستخدمة في الإعلان" in legacy_formatted
    assert "https://cdn.example.com/isolated.png" in legacy_formatted

    plain_formatted = channel_listing_read_tool.format_result({"success": True, "listing": _LISTING})
    assert "الصورة المعزولة" not in plain_formatted


def test_image_isolate_calls_numbers_in_order_and_continues_after_reject():
    client = _RecordingClient(
        responses=[
            {"success": True, "data": {**_LISTING, "isolation": _isolation(1, 3)}},
            {
                "success": False,
                "code": "IMAGE_NOT_SUITABLE",
                "message": "الصورة مش مناسبة للعزل",
            },
            {"success": True, "data": {**_LISTING, "isolation": _isolation(3, 3)}},
        ]
    )
    with _patched(client):
        result = _run(
            channel_listing_image_isolate(
                ChannelListingImageIsolateInput(
                    listing_id="lst_1", image_numbers=[1, 1, 2, 3], company_id="comp_1"
                )
            )
        )
    assert [call["json_body"]["imageNumber"] for call in client.calls] == [1, 2, 3]
    assert [image["imageNumber"] for image in result["images"]] == [1, 3]
    assert result["imageCount"] == 3
    assert result["failed"] == [
        {"imageNumber": 2, "code": "IMAGE_NOT_SUITABLE", "message": "الصورة مش مناسبة للعزل"}
    ]
    assert result["not_done"] == []
    formatted = channel_listing_image_isolate_tool.format_result(result)
    assert "الصورة 1 من 3" in formatted and "الصورة 3 من 3" in formatted
    assert "الصورة 2" in formatted
    assert "الصورة مش مناسبة للعزل" in formatted and "IMAGE_NOT_SUITABLE" in formatted


def test_image_isolate_stops_on_busy_and_reports_not_done():
    client = _RecordingClient(
        responses=[
            {"success": True, "data": {**_LISTING, "isolation": _isolation(1, 4)}},
            {
                "success": False,
                "code": "IMAGE_BUSY",
                "message": "الخدمة مشغولة، جرب بعد شوية",
            },
        ]
    )
    with _patched(client):
        result = _run(
            channel_listing_image_isolate(
                ChannelListingImageIsolateInput(
                    listing_id="lst_1", image_numbers=[1, 2, 3, 4], company_id="comp_1"
                )
            )
        )
    assert [call["json_body"]["imageNumber"] for call in client.calls] == [1, 2]
    assert [image["imageNumber"] for image in result["images"]] == [1]
    assert result["failed"] == [
        {"imageNumber": 2, "code": "IMAGE_BUSY", "message": "الخدمة مشغولة، جرب بعد شوية"}
    ]
    assert result["not_done"] == [2, 3, 4]
    formatted = channel_listing_image_isolate_tool.format_result(result)
    assert "لسه ما اتعملتش: 2، 3، 4" in formatted


def test_image_isolate_returns_first_error_when_nothing_succeeded():
    client = _RecordingClient(
        responses=[{"success": False, "code": "IMAGE_BUSY", "message": "الخدمة مشغولة"}]
    )
    with _patched(client):
        result = _run(
            channel_listing_image_isolate(
                ChannelListingImageIsolateInput(
                    listing_id="lst_1", image_numbers=[1, 2], company_id="comp_1"
                )
            )
        )
    assert len(client.calls) == 1
    assert result["success"] is False and result["code"] == "IMAGE_BUSY"
    assert "images" not in result


def test_image_isolate_names_every_refused_photo_when_none_succeeded():
    refused = {"success": False, "code": "IMAGE_NOT_SUITABLE", "message": "الصورة مش مناسبة للعزل"}
    with _patched(_RecordingClient(responses=[refused, refused])):
        result = _run(
            channel_listing_image_isolate(
                ChannelListingImageIsolateInput(
                    listing_id="lst_1", image_numbers=[1, 2], company_id="comp_1"
                )
            )
        )
    assert result["success"] is False
    assert "- الصورة 2: الصورة مش مناسبة للعزل" in channel_listing_image_isolate_tool.format_result(result)


def test_image_isolate_skips_numbers_above_image_count():
    client = _RecordingClient(
        responses=[{"success": True, "data": {**_LISTING, "isolation": _isolation(1, 2)}}]
    )
    with _patched(client):
        result = _run(
            channel_listing_image_isolate(
                ChannelListingImageIsolateInput(
                    listing_id="lst_1", image_numbers=[1, 5], company_id="comp_1"
                )
            )
        )
    assert [call["json_body"]["imageNumber"] for call in client.calls] == [1]
    assert result["imageCount"] == 2
    assert result["failed"] == [] and result["not_done"] == []
    formatted = channel_listing_image_isolate_tool.format_result(result)
    assert "فيه صور تانية في الإعلان لسه ما اتعزلتش: 2" in formatted


def test_image_isolate_rejects_invalid_image_numbers():
    for numbers in ([], [0], [1, 2, 3, 4, 5]):
        try:
            ChannelListingImageIsolateInput(listing_id="lst_1", image_numbers=numbers)
        except ValidationError:
            pass
        else:
            raise AssertionError(f"image_numbers must be 1-4 items each >= 1: {numbers}")


def test_image_use_sends_urls_together_and_shows_approved_in_isolate_format():
    listing = {
        **_LISTING,
        "isolatedImages": [
            {**_isolation(1, status="APPROVED"), "url": "https://cdn.example.com/a.png"},
            {**_isolation(2, status="APPROVED"), "url": "https://cdn.example.com/b.png"},
            {**_isolation(3, status="PENDING"), "url": "https://cdn.example.com/c.png"},
        ],
    }
    client = _RecordingClient(responses=[{"success": True, "data": listing}])
    with _patched(client):
        result = _run(
            channel_listing_image_use(
                ChannelListingImageUseInput(
                    listing_id="lst_1",
                    urls=["https://cdn.example.com/a.png", "https://cdn.example.com/b.png"],
                    summary="استخدام صورتين معزولتين لحذاء رياضي على أمازون مصر",
                    company_id="comp_1",
                )
            )
        )
    assert client.calls[0]["json_body"] == {
        "companyId": "comp_1",
        "use": True,
        "urls": ["https://cdn.example.com/a.png", "https://cdn.example.com/b.png"],
    }
    formatted = channel_listing_image_use_tool.format_result(result)
    assert "2 مستخدمة في الإعلان" in formatted
    assert "https://cdn.example.com/a.png" in formatted
    assert "https://cdn.example.com/b.png" in formatted
    assert "1 مستنية موافقة التاجر ومش مستخدمة" in formatted

    isolate_formatted = channel_listing_image_isolate_tool.format_result(
        {
            "success": True,
            "images": [_isolation(1, 1, status="APPROVED")],
            "imageCount": 1,
            "failed": [],
            "not_done": [],
        }
    )
    assert "الصورة دي مستخدمة بالفعل في الإعلان" in isolate_formatted


def test_image_use_rejects_blank_urls_before_calling_backend():
    class _NeverClient:
        async def request_capability(self, *args, **kwargs):
            raise AssertionError("backend must not be called with blank urls")

    with _patched(_NeverClient()):
        result = _run(
            channel_listing_image_use(
                ChannelListingImageUseInput(
                    listing_id="lst_1",
                    urls=["https://cdn.example.com/a.png", "  "],
                    summary="استخدام الصور المعزولة في الإعلان",
                    company_id="comp_1",
                )
            )
        )
    assert result["success"] is False and result["code"] == "IMAGE_URL_REQUIRED"


def test_publish_rejects_blank_draft_updated_at_before_calling_backend():
    class _NeverClient:
        async def request_capability(self, *args, **kwargs):
            raise AssertionError("backend must not be called without draft_updated_at")

    with _patched(_NeverClient()):
        result = _run(
            channel_listing_publish(
                ChannelListingPublishInput(
                    listing_id="lst_1",
                    draft_updated_at="  ",
                    price=500,
                    summary="نشر منتج على المنصة",
                    company_id="comp_1",
                )
            )
        )
    assert result["success"] is False
    assert result["code"] == "DRAFT_UPDATED_AT_REQUIRED"


def test_errors_keep_code_message_and_every_error_fully():
    error = BackendAPIError(
        message="في مشكلة في الإعلان",
        status_code=422,
        error_code=None,
        details={
            "success": False,
            "code": "HAS_BLOCKERS",
            "message": "الإعلان فيه عوائق",
            "errors": [
                {"field": "category", "message": "التصنيف المطلوب مش موجود في المنصة"},
                {"field": "price", "message": "السعر أقل من نقطة التعادل"},
                "اختار تصنيف صحيح",
            ],
        },
    )
    with _patched(_RecordingClient(error=error)):
        result = _run(
            channel_listing_publish(
                ChannelListingPublishInput(
                    listing_id="lst_1",
                    draft_updated_at="2026-12-28T12:00:00Z",
                    price=500,
                    summary="نشر حذاء رياضي على أمازون مصر بسعر 500 جنيه",
                    company_id="comp_1",
                )
            )
        )
    assert result["success"] is False
    assert result["code"] == "HAS_BLOCKERS"
    assert result["message"] == "الإعلان فيه عوائق"
    assert len(result["errors"]) == 3
    formatted = channel_listing_publish_tool.format_result(result)
    for text in (
        "HAS_BLOCKERS",
        "الإعلان فيه عوائق",
        "category",
        "التصنيف المطلوب مش موجود في المنصة",
        "price",
        "السعر أقل من نقطة التعادل",
        "اختار تصنيف صحيح",
    ):
        assert text in formatted, text


def test_error_codes_from_details_reach_each_formatted_result():
    cases = [
        (
            "DRAFT_CHANGED",
            ChannelListingDraftSaveInput(title_en="x", company_id="comp_1"),
            channel_listing_draft_save,
            channel_listing_draft_save_tool,
        ),
        (
            "LISTING_NOT_FOUND",
            ChannelListingValidateInput(listing_id="lst_1", company_id="comp_1"),
            channel_listing_validate,
            channel_listing_validate_tool,
        ),
        (
            "NOT_CONNECTED",
            ChannelListingStatusRefreshInput(listing_id="lst_1", company_id="comp_1"),
            channel_listing_status_refresh,
            channel_listing_status_refresh_tool,
        ),
        (
            "LISTING_NOT_FOUND",
            ChannelListingDraftDeleteInput(listing_id="lst_1", company_id="comp_1"),
            channel_listing_draft_delete,
            channel_listing_draft_delete_tool,
        ),
        (
            "SKU_EXISTS",
            ChannelListingPublishInput(
                listing_id="lst_1",
                draft_updated_at="2026-12-28T12:00:00Z",
                price=500,
                summary="نشر منتج على المنصة",
                company_id="comp_1",
            ),
            channel_listing_publish,
            channel_listing_publish_tool,
        ),
        (
            "NOT_REVIEWED_YET",
            ChannelListingOfferUpdateInput(
                listing_id="lst_1",
                draft_updated_at="2026-12-28T12:00:00Z",
                price=550,
                summary="تعديل سعر منتج على المنصة",
                company_id="comp_1",
            ),
            channel_listing_offer_update,
            channel_listing_offer_update_tool,
        ),
    ]
    for code, payload, func, tool in cases:
        error = BackendAPIError(
            message="رسالة من السيرفر",
            status_code=409,
            details={
                "success": False,
                "code": code,
                "message": "رسالة عربية للتاجر",
                "errors": ["تفصيل أول", "تفصيل تاني"],
            },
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
                "code": "NOT_CONNECTED",
                "message": "المنصة مش مربوطة",
                "errors": [{"field": "connection", "message": "اربط المنصة من OmniSeller"}],
            }
        ]
    )
    with _patched(client):
        result = _run(
            channel_products_check(
                ChannelProductsCheckInput(platform="noon", country="EGY", company_id="comp_1")
            )
        )
    assert result["success"] is False
    assert result["code"] == "NOT_CONNECTED"
    formatted = channel_products_check_tool.format_result(result)
    assert "NOT_CONNECTED" in formatted
    assert "اربط المنصة من OmniSeller" in formatted


def test_listing_format_never_truncates_blockers_and_shows_pricing_as_estimate():
    long_message = "عائق طويل جداً " * 80
    listing = {
        **_LISTING,
        "blockers": [{"field": "attributes.color", "message": long_message}],
        "pricing": {
            "price": 1200,
            "currency": "KSA",
            "breakEven": 900,
            "estimatedNet": 180,
            "estimated": True,
        },
    }
    formatted = channel_listing_read_tool.format_result({"success": True, "listing": listing})
    assert long_message in formatted
    assert "attributes.color" in formatted
    assert "تقديري" in formatted
    assert "1200" in formatted and "900" in formatted and "180" in formatted
    assert "lst_1" in formatted and "2026-12-28T12:00:00Z" in formatted
    assert "READY" in formatted


def test_all_tools_require_company_id_and_do_not_call_backend():
    class _NeverClient:
        async def request_capability(self, *args, **kwargs):
            raise AssertionError("backend must not be called without company_id")

    calls = [
        (channel_products_check, ChannelProductsCheckInput(platform="amazon", country="EGY")),
        (channel_category_search, ChannelCategorySearchInput(platform="amazon", country="EGY")),
        (channel_category_fields, ChannelCategoryFieldsInput(platform="amazon", country="EGY", category="shoes")),
        (channel_listing_read, ChannelListingReadInput()),
        (channel_listing_draft_save, ChannelListingDraftSaveInput(title_en="x")),
        (channel_listing_validate, ChannelListingValidateInput(listing_id="lst_1")),
        (channel_listing_status_refresh, ChannelListingStatusRefreshInput(listing_id="lst_1")),
        (channel_listing_draft_delete, ChannelListingDraftDeleteInput(listing_id="lst_1")),
        (channel_listing_image_isolate, ChannelListingImageIsolateInput(listing_id="lst_1")),
        (
            channel_listing_image_use,
            ChannelListingImageUseInput(
                listing_id="lst_1",
                urls=["https://cdn.example.com/isolated.png"],
                summary="استخدام الصورة المعزولة في الإعلان",
            ),
        ),
        (
            channel_listing_publish,
            ChannelListingPublishInput(
                listing_id="lst_1",
                draft_updated_at="2026-12-28T12:00:00Z",
                price=500,
                summary="نشر منتج على المنصة",
            ),
        ),
        (
            channel_listing_offer_update,
            ChannelListingOfferUpdateInput(
                listing_id="lst_1",
                draft_updated_at="2026-12-28T12:00:00Z",
                price=550,
                summary="تعديل سعر منتج على المنصة",
            ),
        ),
    ]
    with _patched(_NeverClient()):
        for func, payload in calls:
            result = _run(func(payload))
            assert result["success"] is False
            assert result["code"] == "COMPANY_ID_REQUIRED"


def test_tool_classification_and_input_models():
    from src.tools.registry import get_tool

    assert get_tool("channel_listing_publish").approval_mode == "always_require"
    assert get_tool("channel_listing_offer_update").approval_mode == "always_require"
    assert get_tool("channel_listing_image_use").approval_mode == "always_require"
    for name in (
        "channel_products_check",
        "channel_category_search",
        "channel_category_fields",
        "channel_listing_read",
        "channel_listing_draft_save",
        "channel_listing_validate",
        "channel_listing_status_refresh",
        "channel_listing_draft_delete",
        "channel_listing_image_isolate",
    ):
        assert get_tool(name).approval_mode == "never_require", name
    for name in (
        "channel_products_check",
        "channel_category_search",
        "channel_category_fields",
        "channel_listing_read",
        "channel_listing_draft_save",
        "channel_listing_validate",
        "channel_listing_status_refresh",
        "channel_listing_draft_delete",
        "channel_listing_publish",
        "channel_listing_offer_update",
        "channel_listing_image_isolate",
        "channel_listing_image_use",
    ):
        tool = get_tool(name)
        assert tool is not None, name
        assert tool.input_model is not None, name
        assert "company_id" in tool.input_model.model_fields, name


# ── The real chat path ────────────────────────────────────────────────────────
_CHAT_CALLS = {
    "channel_products_check": {"platform": "amazon", "country": "EGY"},
    "channel_category_search": {"platform": "noon", "country": "KSA", "query": "حذاء"},
    "channel_category_fields": {"platform": "jumia", "country": "EGY", "category": "shoes"},
    "channel_listing_read": {"platform": "amazon", "country": "EGY"},
    "channel_listing_draft_save": {
        "platform": "amazon",
        "country": "EGY",
        "product_id": "pr_1",
        "title_en": "Running Shoes",
    },
    "channel_listing_validate": {"listing_id": "lst_1"},
    "channel_listing_status_refresh": {"listing_id": "lst_1"},
    "channel_listing_draft_delete": {"listing_id": "lst_1"},
    "channel_listing_publish": {
        "listing_id": "lst_1",
        "draft_updated_at": "2026-12-28T12:00:00Z",
        "price": 500,
        "summary": "نشر حذاء رياضي على أمازون مصر بسعر 500 جنيه",
    },
    "channel_listing_offer_update": {
        "listing_id": "lst_1",
        "draft_updated_at": "2026-12-28T12:00:00Z",
        "price": 550,
        "summary": "تعديل سعر حذاء رياضي على أمازون مصر لـ 550 جنيه",
    },
    "channel_listing_image_isolate": {"listing_id": "lst_1"},
    "channel_listing_image_use": {
        "listing_id": "lst_1",
        "urls": ["https://cdn.example.com/isolated.png"],
        "summary": "استخدام صورة معزولة لحذاء رياضي على أمازون مصر",
    },
}


def test_every_tool_runs_with_the_fields_the_chat_adds():
    """The chat adds user_id and conversation_id to every call; the tools must tolerate them."""
    import json

    from src.pipeline.context import PipelineContext
    import src.tools.registry  # noqa: F401  (registers every tool)
    from src.pipeline.stages.skills_pipeline import _execute_one_tool
    from src.skills.registry import get_skill_registry
    from src.tools.gateway import gateway

    registry = get_skill_registry()

    async def run(name: str, args: dict) -> dict:
        ctx = PipelineContext(
            message="انشر منتجاتي على أمازون", thread_id="t1", conversation_id="c1", company_id="comp1", customer_id="merchant"
        )
        call = {"function": {"name": name, "arguments": json.dumps(args)}}
        result = await _execute_one_tool(ctx, registry, call)
        if result["status"] == "awaiting_approval":
            return await gateway.execute(name, "comp1", input_data=result["action_args"], approval_granted=True)
        return result

    # A call that could only fail after the merchant approves it must not become an approval card.
    refused = _run(
        run(
            "channel_listing_publish",
            {
                "listing_id": "lst_1",
                "draft_updated_at": "2026-12-28T12:00:00Z",
                "price": 500,
                "summary": "x",
            },
        )
    )
    assert refused["status"] == "failed"

    for name, args in _CHAT_CALLS.items():
        client = _RecordingClient()
        with patch("src.tools.definitions.channel_listing.get_backend_client", return_value=client):
            result = _run(run(name, args))
        assert client.calls, f"{name} never reached the store: {result}"
        sent = {**(client.calls[0]["params"] or {}), **(client.calls[0]["json_body"] or {})}
        assert sent["companyId"] == "comp1"
        assert not {"user_id", "conversation_id"} & set(sent), name


def test_products_check_says_when_more_products_exist():
    from src.tools.definitions.channel_listing import _format_products_check

    product = {"productId": "p1", "name": "A", "sku": "S1"}
    assert "المعروض 1 من 340" in _format_products_check({"success": True, "products": [product], "total": 340})
    assert "المعروض" not in _format_products_check({"success": True, "products": [product], "total": 1})


def test_products_check_and_listing_read_surface_connected_seller_account():
    products_client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "products": [],
                    "total": 0,
                    "connection": {
                        "connected": True,
                        "platform": "amazon",
                        "country": "EGY",
                        "status": "CONNECTED",
                        "storeName": "Cairo Deals",
                        "sellerId": "A2SELLER999",
                        "accountLabel": "Cairo Deals",
                        "authMode": "SP_API_OAUTH",
                    },
                },
            }
        ]
    )
    with _patched(products_client):
        res = _run(
            channel_products_check(
                ChannelProductsCheckInput(platform="amazon", country="EGY", company_id="comp_1")
            )
        )
    assert res["connection"]["storeName"] == "Cairo Deals"
    assert res["connection"]["sellerId"] == "A2SELLER999"
    formatted = channel_products_check_tool.format_result(res)
    assert "Cairo Deals" in formatted
    assert "A2SELLER999" in formatted
    assert "CONNECTED" in formatted

    listings_client = _RecordingClient(
        responses=[
            {
                "success": True,
                "data": {
                    "listings": [],
                    "connections": [
                        {
                            "platform": "noon",
                            "country": "EGY",
                            "status": "CONNECTED",
                            "storeName": None,
                            "projectCode": "PRJ_CAIRO",
                            "accountLabel": "PRJ_CAIRO",
                        }
                    ],
                },
            }
        ]
    )
    with _patched(listings_client):
        list_res = _run(
            channel_listing_read(ChannelListingReadInput(platform="noon", country="EGY", company_id="comp_1"))
        )
    assert list_res["connections"][0]["projectCode"] == "PRJ_CAIRO"
    list_formatted = channel_listing_read_tool.format_result(list_res)
    assert "PRJ_CAIRO" in list_formatted
    assert "CONNECTED" in list_formatted
