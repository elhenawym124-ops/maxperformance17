import pytest
from src.pipeline.context import PipelineContext
from src.pipeline.hooks import AttachmentHook


@pytest.mark.asyncio
async def test_attachment_hook_strips_urls_and_populates_attachments():
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="ممكن اشوف صور الموديل",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="facebook",
        final_reply=(
            "طبعاً يا شادي، دي Luma 👇\n"
            "👠 السعر: 520 جنيه\n"
            "https://mokhtarelhenawy.online/uploads/products/product-123.jpg\n"
            "بالتوفيق!"
        ),
    )
    await hook.before_reply(ctx, [])

    assert "https://mokhtarelhenawy.online" not in ctx.final_reply
    assert "product-123.jpg" not in ctx.final_reply
    assert len(ctx.response_attachments) == 1
    assert ctx.response_attachments[0]["url"] == "https://mokhtarelhenawy.online/uploads/products/product-123.jpg"


@pytest.mark.asyncio
async def test_attachment_hook_populates_from_product_search():
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="ممكن اشوف صور الموديل",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="facebook",
        final_reply="كوتشي Luma متاح بمقاس 39 ولون أزرق جينز وسعره 520 جنيه.",
        tool_evidence=[
            {
                "tool": "product_search",
                "result": {
                    "results": [
                        {
                            "name": "Luma",
                            "images": ["/uploads/products/luma-main.jpg", "/uploads/products/luma-side.jpg"],
                        }
                    ]
                },
            }
        ],
    )
    await hook.before_reply(ctx, [])

    # One image per turn, and it is the LAST gallery image (live thread Sara Eid, 2026-12-09)
    assert len(ctx.response_attachments) == 1
    assert "luma-side.jpg" in ctx.response_attachments[0]["url"]
    assert "uploads" not in ctx.final_reply


@pytest.mark.asyncio
async def test_attachment_hook_deduplicates_across_turns():
    """Turn 2 should NOT re-send product images when customer is just confirming size/color."""
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="عايز مقاس 42 لون اسود",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="facebook",
        final_reply="كوتشي Luma مقاس 42 أسود متوفر وجاهز للشحن.",
        session_state={
            "sent_image_urls": [
                "https://mokhtarelhenawy.online/uploads/products/luma-main.jpg",
                "https://mokhtarelhenawy.online/uploads/products/luma-side.jpg",
            ]
        },
        tool_evidence=[
            {
                "tool": "product_search",
                "result": {
                    "results": [
                        {
                            "name": "Luma",
                            "images": ["/uploads/products/luma-main.jpg", "/uploads/products/luma-side.jpg"],
                        }
                    ]
                },
            }
        ],
    )
    await hook.before_reply(ctx, [])

    # No duplicates should be attached because images were already sent in previous turn
    assert len(ctx.response_attachments) == 0


@pytest.mark.asyncio
async def test_attachment_hook_allows_resending_when_structured_force_resend_set():
    """Structured `force_resend` / `allow_image_resend` allows re-sending without Arabic keyword regexes."""
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="ممكن اشوف صور Luma تاني؟",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="facebook",
        final_reply="اتفضل يا فندم صور كوتشي Luma مرة تانية.",
        session_state={
            "sent_image_urls": [
                "https://mokhtarelhenawy.online/uploads/products/luma-main.jpg",
            ]
        },
        tool_evidence=[
            {
                "tool": "product_search",
                "result": {
                    "force_resend": True,
                    "results": [
                        {
                            "name": "Luma",
                            "images": ["/uploads/products/luma-main.jpg"],
                        }
                    ],
                },
            }
        ],
    )
    await hook.before_reply(ctx, [])

    assert len(ctx.response_attachments) == 1
    assert "luma-main.jpg" in ctx.response_attachments[0]["url"]


@pytest.mark.asyncio
async def test_attachment_hook_explicit_structured_selected_ids():
    """Structured `selected_product_ids` attaches exact IDs regardless of phrasing or language."""
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="show option 2",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="whatsapp",
        final_reply="Here is the item you requested.",
        session_state={},
        tool_evidence=[
            {
                "tool": "product_search",
                "result": {
                    "selected_product_ids": ["p2"],
                    "results": [
                        {"id": "p1", "name": "Alpha", "images": ["/uploads/products/alpha.jpg"]},
                        {"id": "p2", "name": "Beta", "images": ["/uploads/products/beta.jpg"]},
                    ],
                },
            }
        ],
    )
    await hook.before_reply(ctx, [])

    assert len(ctx.response_attachments) == 1
    assert "beta.jpg" in ctx.response_attachments[0]["url"]


@pytest.mark.asyncio
async def test_attachment_hook_strict_matching_prevents_unrequested_models():
    """Generic words like 'كوتشي' or 'مريح' must not attach unrelated models from search results."""
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="عايز كوتشي اسكوتش",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="facebook",
        final_reply="كوتشي اسكوتش متاح يا فندم بسعر 450 جنيه.",
        session_state={},
        tool_evidence=[
            {
                "tool": "product_search",
                "result": {
                    "results": [
                        {
                            "name": "كوتشي اسكوتش طبي كاجوال",
                            "images": ["/uploads/products/scotch-1.jpg"],
                        },
                        {
                            "name": "كوتشي جلد فلات طبي مريح",
                            "images": ["/uploads/products/unrelated-flat.jpg"],
                        },
                    ]
                },
            }
        ],
    )
    await hook.before_reply(ctx, [])

    # Only scotch-1 should be attached, unrelated-flat must NOT be attached!
    assert len(ctx.response_attachments) == 1
    assert "scotch-1.jpg" in ctx.response_attachments[0]["url"]
    assert not any("unrelated-flat.jpg" in a["url"] for a in ctx.response_attachments)
    # Also verify session_state was updated with the sent URL
    assert any("scotch-1.jpg" in u for u in ctx.session_state.get("sent_image_urls", []))


@pytest.mark.asyncio
async def test_attachment_hook_no_attachments_when_reply_does_not_mention_product():
    """If search returns products but agent reply is a general greeting, do not attach images."""
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="السلام عليكم",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="facebook",
        final_reply="وعليكم السلام يا فندم! أهلاً بحضرتك في متجرنا، إزاي أقدر أساعدك؟",
        session_state={},
        tool_evidence=[
            {
                "tool": "product_search",
                "result": {
                    "results": [
                        {
                            "name": "كوتشي سبيدر رياضي",
                            "images": ["/uploads/products/spider.jpg"],
                        }
                    ]
                },
            }
        ],
    )
    await hook.before_reply(ctx, [])

    # Agent reply didn't mention spider, so nothing should be attached
    assert len(ctx.response_attachments) == 0


@pytest.mark.asyncio
async def test_attachment_hook_supports_alternatives_and_multi_photo_resend():
    """Explicit force_resend=True attaches up to 2 product gallery images and supports `alternatives` key."""
    hook = AttachmentHook()
    ctx = PipelineContext(
        message="ممكن صور Swan Boot؟",
        thread_id="t1",
        company_id="c1",
        customer_id="cust1",
        channel="whatsapp",
        final_reply="اتفضلي يا فندم صور Swan Boot المتاح بـ 475 جنيه.",
        session_state={"sent_image_urls": ["https://maxp.online/uploads/products/boot-1.jpg"]},
        tool_evidence=[
            {
                "tool": "product_find_alternatives",
                "result": {
                    "force_resend": True,
                    "alternatives": [
                        {
                            "name": "Swan Boot",
                            "images": [
                                "/uploads/products/boot-1.jpg",
                                "/uploads/products/boot-2.jpg",
                                "/uploads/products/boot-3.jpg",
                            ],
                        }
                    ],
                },
            }
        ],
    )
    await hook.before_reply(ctx, [])

    assert len(ctx.response_attachments) == 2
    urls = [a["url"] for a in ctx.response_attachments]
    assert any("boot-3.jpg" in u for u in urls)
    assert any("boot-2.jpg" in u for u in urls)


@pytest.mark.asyncio
async def test_dashboard_reply_keeps_its_pictures():
    reply = "قبل:\n![قبل](https://maxp.online/uploads/products/a.jpg)\nبعد:\n![بعد](https://maxp.online/uploads/products/b.jpg)"
    ctx = PipelineContext(
        message="اعزل الخلفية",
        thread_id="t1",
        company_id="c1",
        customer_id="",
        channel="dashboard",
        final_reply=reply,
    )
    await AttachmentHook().before_reply(ctx, [])

    assert ctx.final_reply == reply
    assert ctx.response_attachments == []
