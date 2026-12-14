"""Deprecated post-reply number rewriter (replaced by pre-generation live tool grounding).

Authoritative live tool values are passed directly to the LLM and the
LLM-as-Judge verifier instead of regex-patching Arabic currency strings after
generation.
"""

from __future__ import annotations

from typing import Any


def enforce_single_authoritative_number(
    reply: str, live_values: dict[str, dict[str, Any]]
) -> str:
    """No-op compatibility shim; single-truth grounding happens pre-generation and in Judge."""
    return reply
