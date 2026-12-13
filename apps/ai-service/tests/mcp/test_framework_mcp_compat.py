"""The pinned framework must actually work with the pinned mcp SDK.

agent-framework-core 1.24+ imports mcp 2.x-only names (``from mcp import
Client``); MaxP keeps mcp 1.x until ``src/mcp_integration/`` migrates. A
dependency bump past that line used to pass import-time CI and break MCP in
production — this test makes the incompatibility a blocking failure with the
reason spelled out.
"""
from __future__ import annotations

from importlib.metadata import requires, version

from packaging.requirements import Requirement


def test_framework_declared_mcp_range_includes_pinned_sdk() -> None:
    declared = [
        Requirement(line)
        for line in (requires("agent-framework-core") or [])
        if line.strip().startswith("mcp")
    ]
    assert declared, "agent-framework-core declares no mcp requirement — re-check this guard"

    installed = version("mcp")
    core = version("agent-framework-core")
    for requirement in declared:
        assert requirement.specifier.contains(installed, prereleases=True), (
            f"agent-framework-core {core} needs mcp {requirement.specifier} but mcp {installed} is pinned. "
            "1.24+ requires the mcp 2.x migration of src/mcp_integration/ — do not bump without it."
        )
