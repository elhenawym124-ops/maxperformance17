"""Contract: the education coordinator may read one URL at a time (web_fetch).

The tool existed in the platform registry but no template was licensed for it, so
the coordinator could not open a link a parent or the team sent. This test locks
the grant (template + role license + read-only classification + TOOLS.md rules).
"""

from __future__ import annotations

import json
from pathlib import Path

from src.tools.names import canonical_tool_name
from src.tools.registry import (
    DIRECT_WRITE_TOOL_NAMES,
    READ_TOOL_NAMES,
    WRITE_TOOL_NAMES,
    get_tool,
)
from src.tools.role_config import get_tool_names_for_role

AGENT_DIR = Path(__file__).resolve().parents[3] / "backend" / "agents" / "education-center-agent"
MANIFEST_PATH = AGENT_DIR / "agent.json"


def _manifest() -> dict:
    with open(MANIFEST_PATH, encoding="utf-8") as f:
        return json.load(f)


def test_manifest_grants_web_fetch():
    manifest = _manifest()
    assert manifest["role"] == "EDUCATION_CENTER"
    assert canonical_tool_name("web_fetch") in {
        canonical_tool_name(name) for name in manifest["allowedTools"]
    }


def test_role_licenses_web_tools_for_future_hires():
    licensed = {canonical_tool_name(name) for name in get_tool_names_for_role("EDUCATION_CENTER")}
    assert canonical_tool_name("web_fetch") in licensed
    assert canonical_tool_name("web_search") in licensed


def test_web_fetch_is_registered_and_read_only():
    tool = get_tool(canonical_tool_name("web_fetch"))
    assert tool is not None, "web_fetch must exist in the tool registry"
    assert "web_fetch" in READ_TOOL_NAMES
    assert "web_fetch" not in WRITE_TOOL_NAMES
    assert "web_fetch" not in DIRECT_WRITE_TOOL_NAMES


def test_tools_md_stays_free_of_per_agent_web_rules():
    """Web rules live in the shared pipeline policy block, not in one agent's file."""
    tools_md = (AGENT_DIR / "TOOLS.md").read_text(encoding="utf-8")
    assert "untrusted_web_content" not in tools_md


def test_web_fetch_is_not_a_write_approval_tool():
    manifest = _manifest()
    required = (manifest.get("humanApproval") or {}).get("requiredTools") or []
    assert "web_fetch" not in required
