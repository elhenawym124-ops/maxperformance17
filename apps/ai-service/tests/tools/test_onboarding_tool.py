"""Tests for the read-only `onboarding_status` tool (feeds onboarding-guide-agent)."""
import pytest

from src.tools.definitions.onboarding import (
    STEP_ORDER,
    OnboardingStatusInput,
    _format_onboarding_status,
    onboarding_status,
)
from src.tools.registry import READ_TOOL_NAMES, get_tool


class FakeBackend:
    def __init__(self, **kwargs):
        self.calls: list[tuple[str, str]] = []
        self.profile = kwargs.get("profile", {})
        self.products = kwargs.get("products", 0)
        self.carriers = kwargs.get("carriers", [])
        self.storefront = kwargs.get("storefront", {})
        self.pages = kwargs.get("pages", [])
        self.sessions = kwargs.get("sessions", [])
        self.apps = kwargs.get("apps", [])
        self.raise_all = kwargs.get("raise_all", False)

    async def _maybe_raise(self, name: str, company_id: str) -> None:
        self.calls.append((name, company_id))
        if self.raise_all:
            raise RuntimeError("backend down")

    async def get_company_profile(self, company_id):
        await self._maybe_raise("profile", company_id)
        return self.profile

    async def count_store_products(self, company_id):
        await self._maybe_raise("products", company_id)
        return self.products

    async def list_active_shipping_carriers(self, company_id):
        await self._maybe_raise("carriers", company_id)
        return self.carriers

    async def get_storefront_settings(self, company_id):
        await self._maybe_raise("storefront", company_id)
        return self.storefront

    async def list_connected_facebook_pages(self, company_id):
        await self._maybe_raise("pages", company_id)
        return self.pages

    async def list_whatsapp_sessions(self, company_id):
        await self._maybe_raise("sessions", company_id)
        return self.sessions

    async def list_company_apps(self, company_id):
        await self._maybe_raise("apps", company_id)
        return self.apps


def _install(monkeypatch, backend: FakeBackend) -> None:
    monkeypatch.setattr("src.tools.backend_client.get_backend_client", lambda: backend)


def test_registered_as_read_tool():
    assert "onboarding_status" in READ_TOOL_NAMES
    tool = get_tool("onboarding_status")
    assert tool is not None
    assert tool.approval_mode != "always_require"


@pytest.mark.asyncio
async def test_missing_company_id_fails_cleanly():
    result = await onboarding_status(OnboardingStatusInput())
    assert result["success"] is False
    assert "معرف المتجر" in result["error"]


@pytest.mark.asyncio
async def test_progress_counts_and_next_step(monkeypatch):
    backend = FakeBackend(
        profile={"name": "متجر التجربة", "phone": "", "settings": "{}"},
        products=3,
        carriers=[{"name": "بوسطة", "isActive": True}, {"name": "أرامكس", "isActive": False}],
        storefront={"data": {"enabledPaymentMethods": '["cod"]'}},
        pages=[],
        sessions=[{"status": "CONNECTED"}, {"status": "DISCONNECTED"}],
        apps=[{"status": "ACTIVE", "app": {"slug": "crm-basic"}}, {"status": "EXPIRED", "app": {"slug": "old"}}],
    )
    _install(monkeypatch, backend)

    result = await onboarding_status(OnboardingStatusInput(company_id="c1"))

    assert result["success"] is True
    by_key = {item["key"]: item for item in result["checklist"]}
    assert list(by_key) == list(STEP_ORDER)
    # identity needs phone or logo → not done; products/shipping/payments/whatsapp done; facebook not
    assert by_key["store_identity"]["done"] is False
    assert by_key["products"]["done"] is True and "3 منتج" in by_key["products"]["detail"]
    assert by_key["shipping"]["done"] is True and "بوسطة" in by_key["shipping"]["detail"]
    assert by_key["payments"]["done"] is True
    assert by_key["facebook"]["done"] is False
    assert by_key["whatsapp"]["done"] is True
    assert result["progress"] == {"done": 4, "total": 6, "percent": 67, "unknown": 0}
    assert result["next_step"]["key"] == "store_identity"
    assert result["installed_apps"] == ["crm-basic"]
    # every backend read is scoped to the tenant
    assert all(cid == "c1" for _, cid in backend.calls)


@pytest.mark.asyncio
async def test_backend_outage_is_unknown_not_failed(monkeypatch):
    _install(monkeypatch, FakeBackend(raise_all=True))

    result = await onboarding_status(OnboardingStatusInput(company_id="c1"))

    assert result["success"] is True
    assert all(item["done"] is None for item in result["checklist"])
    assert result["progress"]["unknown"] == len(STEP_ORDER)
    assert result["progress"]["done"] == 0
    assert result["installed_apps"] == []


@pytest.mark.asyncio
async def test_complete_setup_has_no_next_step(monkeypatch):
    _install(
        monkeypatch,
        FakeBackend(
            profile={"name": "متجر", "phone": "0100", "settings": {}},
            products=1,
            carriers=[{"name": "بوسطة", "isActive": True}],
            storefront={"data": {"enabledPaymentMethods": '["cod","card"]'}},
            pages=[{"status": "connected"}],
            sessions=[{"status": "CONNECTED"}],
        ),
    )

    result = await onboarding_status(OnboardingStatusInput(company_id="c1"))

    assert result["progress"]["done"] == 6 and result["progress"]["percent"] == 100
    assert result["next_step"] is None
    text = _format_onboarding_status(result)
    assert "اكتمل الإعداد" in text
    assert text.count("| ✅ |") == 6


def test_formatter_error_path():
    assert "تعذر" in _format_onboarding_status({"success": False, "error": "boom"})
