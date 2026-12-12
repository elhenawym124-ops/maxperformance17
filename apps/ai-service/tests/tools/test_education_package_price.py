"""Package price change: owner-approved, bounded, audited — never free-running."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from src.tools.education_tools import MAX_PACKAGE_PRICE, MIN_PACKAGE_PRICE, update_package_price


def _client(price: int = 800) -> AsyncMock:
    client = AsyncMock()
    client.get_education_package.return_value = {
        "id": "pkg_1",
        "name": "باقة المستوى 1 — 4 حصص شهرياً",
        "price": price,
    }
    client.update_education_package.return_value = {"data": {"id": "pkg_1", "price": 900}}
    return client


@pytest.mark.asyncio
async def test_unapproved_call_returns_an_approval_payload_and_writes_nothing():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await update_package_price("cmp_1", "pkg_1", 900, reason="قرار المالك")

    assert result["status"] == "awaiting_approval"
    assert result["action_type"] == "education_package_update_price"
    assert result["action_args"]["new_price"] == 900
    assert result["action_args"]["old_price"] == 800
    client.update_education_package.assert_not_called()


@pytest.mark.asyncio
async def test_approved_call_writes_and_reports_before_after():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await update_package_price("cmp_1", "pkg_1", 900, approved=True)

    assert result["success"] is True
    assert result["old_price"] == 800
    assert result["new_price"] == 900
    client.update_education_package.assert_awaited_once_with("cmp_1", "pkg_1", {"price": 900})


@pytest.mark.asyncio
async def test_price_outside_the_sane_band_is_refused():
    client = _client()
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        low = await update_package_price("cmp_1", "pkg_1", MIN_PACKAGE_PRICE - 1, approved=True)
        high = await update_package_price("cmp_1", "pkg_1", MAX_PACKAGE_PRICE + 1, approved=True)

    assert low["success"] is False and high["success"] is False
    client.update_education_package.assert_not_called()


@pytest.mark.asyncio
async def test_same_price_is_a_no_op():
    client = _client(price=800)
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await update_package_price("cmp_1", "pkg_1", 800, approved=True)

    assert result["success"] is True
    assert result.get("unchanged") is True
    client.update_education_package.assert_not_called()


@pytest.mark.asyncio
async def test_missing_package_refuses_instead_of_guessing():
    client = _client()
    client.get_education_package.return_value = None
    with patch("src.tools.education_tools.get_backend_client", return_value=client):
        result = await update_package_price("cmp_1", "pkg_missing", 900, approved=True)

    assert result["success"] is False
    assert "package_id" in result["error"]
    client.update_education_package.assert_not_called()
