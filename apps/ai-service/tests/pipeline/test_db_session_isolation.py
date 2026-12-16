"""Regression tests for PgBouncer/SQLAlchemy 8s2b session isolation and worker startup."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.pipeline.checkpointer import PipelineCheckpointer
from src.pipeline.context import PipelineContext
from src.pipeline.hooks import AttachmentHook
from src.services.run_state_manager import RunStateManager


@pytest.mark.asyncio
async def test_pipeline_checkpointer_uses_fresh_session_not_stale_request_session():
    stale_session = AsyncMock()
    stale_session.merge.side_effect = AssertionError("stale request session must not be used")
    fresh_db = AsyncMock()

    @asynccontextmanager
    async def _fake_fresh(fallback=None):
        yield fresh_db

    cp = PipelineCheckpointer(stale_session)
    ctx = PipelineContext(message="hi", thread_id="t-1", company_id="c-1", customer_id="u-1")

    with patch("src.pipeline.checkpointer.fresh_session", _fake_fresh):
        cid = await cp.save_checkpoint(ctx, "process_with_skills", status="running")

    assert cid.startswith("pipeline:t-1:process_with_skills:")
    fresh_db.merge.assert_awaited_once()
    fresh_db.commit.assert_awaited_once()
    stale_session.merge.assert_not_awaited()


@pytest.mark.asyncio
async def test_pipeline_checkpointer_swallows_db_error_without_dropping_reply():
    broken_db = AsyncMock()
    broken_db.merge.side_effect = RuntimeError("8s2b simulated error")

    @asynccontextmanager
    async def _fake_fresh(fallback=None):
        yield broken_db

    cp = PipelineCheckpointer(AsyncMock())
    ctx = PipelineContext(message="hi", thread_id="t-2", company_id="c-1", customer_id="u-1")

    with patch("src.pipeline.checkpointer.fresh_session", _fake_fresh):
        cid = await cp.save_checkpoint(ctx, "pipeline_done", status="completed")

    assert cid.startswith("pipeline:t-2:pipeline_done:")


@pytest.mark.asyncio
async def test_run_state_manager_uses_fresh_session():
    stale_session = AsyncMock()
    stale_session.merge.side_effect = AssertionError("stale request session must not be used")
    fresh_db = AsyncMock()

    @asynccontextmanager
    async def _fake_fresh(fallback=None):
        yield fresh_db

    mgr = RunStateManager(stale_session)
    with patch("src.services.run_state_manager.fresh_session", _fake_fresh):
        sid = await mgr.save_state("t-3", "state_1", {"status": "completed"})

    assert sid == "state_1"
    fresh_db.merge.assert_awaited_once()
    fresh_db.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_attachment_hook_queries_with_fresh_session():
    stale_session = AsyncMock()
    stale_session.execute.side_effect = AssertionError("stale ctx.session must not be queried")
    fresh_db = AsyncMock()
    res = MagicMock()
    res.fetchall.return_value = [([{"url": "https://cdn.example.com/a.jpg"}], None)]
    fresh_db.execute.return_value = res

    @asynccontextmanager
    async def _fake_fresh(fallback=None):
        yield fresh_db

    ctx = PipelineContext(
        message="صورة",
        thread_id="t-4",
        company_id="c-1",
        customer_id="u-1",
        session=stale_session,
        conversation_id="conv-1",
    )
    hook = AttachmentHook()

    with patch("src.db.session.fresh_session", _fake_fresh):
        urls = await hook._get_already_sent_image_urls(ctx)

    assert "https://cdn.example.com/a.jpg" in urls
    fresh_db.execute.assert_awaited_once()
    stale_session.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_safe_telegram_worker_does_not_crash_worker_process():
    from src.workers import main as workers_main

    with patch.object(
        workers_main,
        "run_telegram_worker",
        AsyncMock(side_effect=RuntimeError("no telegram table")),
    ):
        # Must swallow non-cancellation errors so sibling workers keep running.
        await workers_main._safe_telegram_worker()


def test_deploy_remote_starts_workers_main_not_agent_worker():
    repo_root = Path(__file__).resolve().parents[4]
    deploy_sh = (repo_root / "scripts" / "deploy-remote.sh").read_text(encoding="utf-8")
    assert "python -m src.workers.main" in deploy_sh
    assert "python -m src.workers.agent_worker" not in deploy_sh
