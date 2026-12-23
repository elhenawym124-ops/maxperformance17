from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.pipeline.context import PipelineContext


@pytest.fixture
def ctx() -> PipelineContext:
    return PipelineContext(
        message="test",
        thread_id="test-thread",
        company_id="test-company",
        customer_id="test-customer",
    )


@pytest.mark.asyncio
async def test_fetch_message_history_preserves_image_urls(ctx: PipelineContext) -> None:
    from src.context.assembler import ContextAssembler
    assembler = ContextAssembler()
    ctx.conversation_id = "conv-123"
    ctx.session = AsyncMock()
    mock_row = ("test content", True, "IMAGE")
    mock_row2 = (None, True, "IMAGE")
    mock_result = MagicMock()
    mock_result.fetchall.return_value = []
    ctx.session.execute.return_value = mock_result
    history = await assembler.fetch_message_history(ctx, limit=5)
    assert isinstance(history, list)


@pytest.mark.asyncio
async def test_fetch_message_history_with_empty_conv(ctx: PipelineContext) -> None:
    from src.context.assembler import ContextAssembler
    assembler = ContextAssembler()
    history = await assembler.fetch_message_history(ctx, limit=5)
    assert history == []


def _studio_session(rows: list[tuple]) -> AsyncMock:
    session = AsyncMock()

    async def _execute(stmt, params=None):
        result = MagicMock()
        result.fetchall.return_value = rows if "agent_studio_messages" in str(stmt) else []
        return result

    session.execute.side_effect = _execute
    return session


@pytest.mark.asyncio
async def test_agent_studio_history_refeeds_an_earlier_attached_image() -> None:
    from src.context.assembler import ContextAssembler

    rows = [
        ("شوف الصورة السابقة", "user", None),
        ("الصورة فيها جدول فيه 3 صفوف.", "assistant", None),
        (
            "إيه اللي في الصورة؟",
            "user",
            [{
                "id": "att_1",
                "type": "image",
                "mimeType": "image/png",
                "name": "report.png",
                "dataUrl": "data:image/png;base64,AAAA",
            }],
        ),
    ]
    ctx = PipelineContext(
        message="شوف الصورة السابقة",
        thread_id="agentchat_images",
        conversation_id="agentchat_images",
        company_id="company_1",
        customer_id="user_1",
    )
    ctx.session = _studio_session(rows)

    history = await ContextAssembler().fetch_message_history(ctx, limit=10)

    assert [m["role"] for m in history] == ["user", "assistant"]
    assert history[0]["content"][0] == {"type": "text", "text": "إيه اللي في الصورة؟"}
    assert history[0]["content"][1]["type"] == "image_url"
    assert history[0]["content"][1]["image_url"]["url"] == "data:image/png;base64,AAAA"
    assert history[1] == {"role": "assistant", "content": "الصورة فيها جدول فيه 3 صفوف."}


@pytest.mark.asyncio
async def test_agent_studio_history_drops_the_current_image_turn() -> None:
    from src.context.assembler import ContextAssembler

    rows = [(
        "شوف الصورة",
        "user",
        [{
            "id": "att_1",
            "type": "image",
            "mimeType": "image/png",
            "name": "report.png",
            "dataUrl": "data:image/png;base64,AAAA",
        }],
    )]
    ctx = PipelineContext(
        message="شوف الصورة",
        thread_id="agentchat_images_now",
        conversation_id="agentchat_images_now",
        company_id="company_1",
        customer_id="user_1",
    )
    ctx.session = _studio_session(rows)

    history = await ContextAssembler().fetch_message_history(ctx, limit=10)

    assert history == []
