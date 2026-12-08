"""Tests for tenant timezone resolution and its fallbacks.

The prompt clock and the booking "today" both depend on this lookup; a failure
must degrade to a sane default, never break the reply.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from src.tools.backend_client import BackendClient
from src.tools.company_timezone import _TZ_CACHE, resolve_company_timezone


class _FakeResult:
    def __init__(self, row):
        self._row = row

    def fetchone(self):
        return self._row


class _FakeSession:
    def __init__(self, row=None, boom: bool = False):
        self._row = row
        self._boom = boom
        self.queries = 0

    async def execute(self, *args, **kwargs):
        self.queries += 1
        if self._boom:
            raise RuntimeError("db down")
        return _FakeResult(self._row)


@pytest.fixture(autouse=True)
def clear_tz_cache():
    _TZ_CACHE.clear()
    BackendClient._company_tz_cache.clear()
    yield
    _TZ_CACHE.clear()
    BackendClient._company_tz_cache.clear()


@pytest.mark.asyncio
async def test_resolve_reads_company_timezone():
    ctx = SimpleNamespace(company_id="cmp_1", session=_FakeSession(("Asia/Riyadh",)))
    assert await resolve_company_timezone(ctx) == "Asia/Riyadh"


@pytest.mark.asyncio
async def test_resolve_falls_back_when_db_fails():
    ctx = SimpleNamespace(company_id="cmp_2", session=_FakeSession(boom=True))
    assert await resolve_company_timezone(ctx) == "Africa/Cairo"


@pytest.mark.asyncio
async def test_resolve_falls_back_without_session():
    ctx = SimpleNamespace(company_id="cmp_3", session=None)
    assert await resolve_company_timezone(ctx) == "Africa/Cairo"


@pytest.mark.asyncio
async def test_resolve_caches_per_company():
    session = _FakeSession(("Africa/Cairo",))
    ctx = SimpleNamespace(company_id="cmp_4", session=session)
    await resolve_company_timezone(ctx)
    await resolve_company_timezone(ctx)
    assert session.queries == 1


@pytest.mark.asyncio
async def test_client_timezone_reads_internal_context(monkeypatch):
    client = BackendClient()
    calls = []

    async def fake_request(method, path, **kwargs):
        calls.append(path)
        return {"success": True, "data": {"timezone": "Asia/Riyadh"}}

    monkeypatch.setattr(client, "_request", fake_request)
    assert await client.get_company_timezone("cmp_9") == "Asia/Riyadh"
    assert calls == ["/api/v1/internal/company/cmp_9/context"]


@pytest.mark.asyncio
async def test_client_timezone_falls_back_and_is_cached(monkeypatch):
    client = BackendClient()
    calls = []

    async def boom(method, path, **kwargs):
        calls.append(path)
        raise RuntimeError("backend down")

    monkeypatch.setattr(client, "_request", boom)
    assert await client.get_company_timezone("cmp_10") == "Africa/Cairo"
    assert await client.get_company_timezone("cmp_10") == "Africa/Cairo"
    assert len(calls) == 1  # cached, including the failure
