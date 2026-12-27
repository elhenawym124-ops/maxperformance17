"""Agents make images under the same plan and daily limit as the image page."""
from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.definitions import image_generation
from src.tools.definitions.image_generation import GenerateSocialImageInput, generate_social_image


@pytest.fixture
def backend(monkeypatch):
    mock = AsyncMock(return_value={"success": True, "data": {"imageUrl": "/uploads/ai-images/c1/a.png", "model": "m"}})
    monkeypatch.setattr(image_generation, "get_backend_client", lambda: SimpleNamespace(generate_image=mock))
    monkeypatch.setattr(image_generation, "get_settings", lambda: SimpleNamespace(maxp_api_url="https://shop.test/"))
    return mock


async def test_the_company_plan_picks_the_model_and_the_image_is_attached(backend):
    result = await generate_social_image(GenerateSocialImageInput(prompt="جزمة سودا", company_id="c1"))
    assert backend.await_args.args == ("c1",)
    assert backend.await_args.kwargs["model"] is None
    assert result["attachments"] == [{"type": "image", "url": "https://shop.test/uploads/ai-images/c1/a.png"}]


async def test_the_daily_limit_reaches_the_agent_in_words(backend):
    backend.side_effect = BackendAPIError("لقد تجاوزت الحد اليومي المسموح (50 صورة)", status_code=429)
    result = await generate_social_image(GenerateSocialImageInput(prompt="x", company_id="c1"))
    assert result["status"] == "error"
    assert "50" in result["message"]


async def test_an_answer_without_an_image_is_not_a_success(backend):
    backend.return_value = {"success": True, "data": {"imageUrl": ""}}
    assert (await generate_social_image(GenerateSocialImageInput(prompt="x", company_id="c1")))["status"] == "error"


async def test_no_company_no_image(backend):
    assert (await generate_social_image(GenerateSocialImageInput(prompt="x")))["status"] == "error"
    backend.assert_not_awaited()
