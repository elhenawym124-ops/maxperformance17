"""scripts/deploy-remote.sh: when a deploy restarts the AI service, and how it stops it.

While the service is down nobody answers the customers, and a reply cut in the middle is lost.
"""
from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "deploy-remote.sh"
BASH = shutil.which("bash")
pytestmark = pytest.mark.skipif(not BASH or "system32" in BASH.lower(), reason="needs bash")


def _functions(www: Path) -> str:
    text = SCRIPT.read_text(encoding="utf-8")
    block = text.split("# >>> AI restart", 1)[1].split("# <<< AI restart", 1)[0].split("\n", 1)[1]
    return block.replace("/var/www", www.as_posix())


def _bash(www: Path, script: str, **env: str) -> str:
    done = subprocess.run(
        [BASH, "-c", f"set -e\n{_functions(www)}\n{script}"],
        capture_output=True, encoding="utf-8", timeout=60,
        env={**os.environ, "AI_CHANGED": "false", **env},
    )
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


@pytest.fixture
def server(tmp_path: Path) -> Path:
    """A server where the last deploy started the AI service with everything it has now."""
    ai = tmp_path / "ai-service"
    (ai / ".venv").mkdir(parents=True)
    (ai / ".env").write_text("TOKEN=1\n", encoding="utf-8")
    (ai / ".last_ai_service_hash").write_text("source-1\n", encoding="utf-8")
    agents = tmp_path / "backend2" / "agents" / "sales"
    agents.mkdir(parents=True)
    (agents / "agent.json").write_text("{}", encoding="utf-8")
    pm2 = tmp_path / "pm2"
    pm2.write_text('#!/bin/bash\n[ "$1" = describe ] && echo "args uv run" || echo "maxp-ai-worker ${WORKER:-online}"\n', encoding="utf-8", newline="\n")
    pm2.chmod(0o755)
    started = _bash(tmp_path, "ai_start_hash", AI_HASH="source-1")
    (ai / ".last_ai_start_hash").write_text(started + "\n", encoding="utf-8")
    return tmp_path


def _left_running(www: Path, **env: str) -> bool:
    script = (
        'curl() { [ "${HEALTH:-up}" = up ]; }\n'
        "AI_START_HASH=$(ai_start_hash)\n"
        "if ai_runs_this_already; then echo left; else echo restarted; fi"
    )
    env = {"AI_CMD": "uv run", "AI_HASH": "source-1", "PM2_BIN": (www / "pm2").as_posix(), **env}
    return _bash(www, script, **env) == "left"


def test_a_deploy_that_changes_nothing_for_the_service_leaves_it_running(server):
    assert _left_running(server)


@pytest.mark.parametrize("env", [
    {"AI_HASH": "source-2"},
    {"AI_CMD": "uv run --host 0.0.0.0"},
    {"AI_CHANGED": "true"},
    {"HEALTH": "down"},
    {"WORKER": "errored"},
    {"PM2_BIN": ""},
])
def test_it_restarts_when_the_code_changed_or_it_is_not_well(server, env):
    assert not _left_running(server, **env)


@pytest.mark.parametrize("path, text", [
    ("ai-service/.env", "TOKEN=2\n"),
    ("backend2/agents/sales/agent.json", '{"new": 1}'),
    ("backend2/agents/new.md", "new"),
    ("ai-service/.last_ai_service_hash", ""),  # a step of the last deploy failed
    ("ai-service/.last_ai_start_hash", ""),  # the last one never answered
])
def test_it_restarts_when_a_file_it_reads_at_start_changed(server, path, text):
    (server / path).write_text(text, encoding="utf-8")
    assert not _left_running(server)


@pytest.mark.skipif(sys.platform == "win32", reason="needs real signals")
def test_an_open_reply_is_finished_before_the_service_stops(server):
    (server / "src").mkdir()
    (server / "src" / "__init__.py").touch()  # or the installed service wins over this one
    (server / "src" / "main.py").write_text(
        "import asyncio\n"
        "async def app(scope, receive, send):\n"
        "    if scope['type'] != 'http':\n"
        "        return\n"
        "    await asyncio.sleep(3 if scope['path'] == '/chat' else 0)\n"
        "    await send({'type': 'http.response.start', 'status': 200, 'headers': []})\n"
        "    await send({'type': 'http.response.body', 'body': b'reply'})\n",
        encoding="utf-8",
    )
    uvicorn = server / "ai-service" / ".venv" / "bin" / "uvicorn"
    uvicorn.parent.mkdir()
    uvicorn.write_text("from uvicorn.main import main\nmain()\n", encoding="utf-8")
    with socket.socket() as free:
        free.bind(("127.0.0.1", 0))
        port = free.getsockname()[1]
    service = subprocess.Popen(
        [sys.executable, str(uvicorn), "src.main:app", "--host", "127.0.0.1", "--port", str(port), "--lifespan", "off"],
        cwd=server, env={**os.environ, "PYTHONPATH": str(server)},
    )
    try:
        url = f"http://127.0.0.1:{port}"
        for _ in range(100):
            try:
                urllib.request.urlopen(f"{url}/health", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        replies: list[bytes] = []
        customer = threading.Thread(target=lambda: replies.append(urllib.request.urlopen(f"{url}/chat", timeout=20).read()))
        customer.start()
        time.sleep(0.5)
        threading.Thread(target=service.wait, daemon=True).start()  # reaps it, as PM2 does
        _bash(server, "finish_open_replies")
        customer.join(5)
        assert replies == [b"reply"]
        assert service.poll() is not None
    finally:
        service.kill()


@pytest.mark.skipif(sys.platform == "win32", reason="needs pgrep")
def test_stopping_a_service_that_is_not_running_does_not_stop_the_deploy(server):
    assert _bash(server, "finish_open_replies\necho done").endswith("done")


def test_the_endless_stream_ends_when_the_service_is_told_to_stop(monkeypatch):
    import asyncio
    import signal

    import uvicorn

    from src.api.admin.platform_escalations import stream_platform_escalations
    from src.services.redis_client import redis_client

    class Browser:
        async def is_disconnected(self) -> bool:
            return False

    async def read() -> None:
        stream = (await stream_platform_escalations(Browser())).body_iterator
        assert "ready" in await anext(stream)
        uvicorn_server.handle_exit(signal.SIGTERM, None)
        assert [event async for event in stream] == []

    uvicorn_server = uvicorn.Server(uvicorn.Config("app"))
    monkeypatch.setattr(signal, "getsignal", lambda _sig: uvicorn_server.handle_exit)
    monkeypatch.setattr(redis_client, "_client", None)
    asyncio.run(asyncio.wait_for(read(), 5))
