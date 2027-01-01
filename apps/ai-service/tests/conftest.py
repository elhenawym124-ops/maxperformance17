from __future__ import annotations

import os

os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://test:test@localhost:5432/test")
os.environ.setdefault("MAXP_API_URL", "http://localhost:8000")
os.environ.setdefault("MAXP_SERVICE_TOKEN", "test-service-token")
os.environ.setdefault("ANTHROPIC_API_KEY", "test-anthropic-key")

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from src.config import Settings, get_settings

# Directories/files that require live PostgreSQL or Redis. CI deselection keys
# on these markers (-m "not db and not redis"); locally nothing is skipped —
# the markers only document the dependency.
_DB_BOUND_DIRS = ("tests/db/", "tests/integration/")
_DB_BOUND_FILES = (
    "tests/context/test_context_assembly.py",
    "tests/services/test_queue_lease.py",
    "tests/rag/test_rag_pipeline.py",
)


def pytest_collection_modifyitems(config, items):
    for item in items:
        path = str(item.fspath).replace("\\", "/")
        if any(d in path for d in _DB_BOUND_DIRS) or any(f in path for f in _DB_BOUND_FILES):
            item.add_marker(pytest.mark.db)
        if "redis" in path:
            item.add_marker(pytest.mark.redis)


@pytest.fixture(autouse=True)
def _no_trust_policy_calls(monkeypatch):
    """The approval gate asks the backend about trust policies: no test may reach a real server."""
    from unittest.mock import AsyncMock

    import src.pipeline.trust_policy as trust_policy

    monkeypatch.setattr(trust_policy, "evaluate_trust_policy", AsyncMock(return_value=None))


@pytest.fixture(autouse=True)
def _no_app_lookup_calls(monkeypatch):
    """Every chat turn asks the backend which apps the company has: fail at once instead of retrying for seconds."""
    from unittest.mock import AsyncMock

    from src.tools.backend_client import BackendClient

    monkeypatch.setattr(BackendClient, "list_company_apps", AsyncMock(side_effect=ConnectionError("no backend in tests")))


@pytest.fixture
def settings() -> Settings:
    get_settings.cache_clear()
    return get_settings()


@pytest.fixture
def client() -> Iterator[TestClient]:
    from src.main import app
    with TestClient(app) as test_client:
        yield test_client
