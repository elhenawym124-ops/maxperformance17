"""Unified template contract validator and eval schema normalizer for CI.

Normalizes all 4 evals.json schemas found across ``apps/backend/agents/*/evals.json``:
  1. Top-level JSON list (e.g. ``browser-copilot-agent``)
  2. ``{"scenarios": [...]}`` (standard format)
  3. ``{"evalScenarios": [...]}`` (e.g. ``executive-assistant-agent``)
  4. ``{"test_cases": [...]}`` (e.g. ``stock-target-monitor-agent``)

Also validates every agent template directory (``agent.json`` + ``evals.json``)
for UTF-8 BOM regressions, invalid JSON, typo keys, and required metadata.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

UTF8_BOM = b"\xef\xbb\xbf"


@dataclass
class NormalizedEvalCase:
    agent_slug: str
    case_id: str
    name: str
    prompt: str
    description: str = ""
    channel: str = ""
    carriers: list[str] = field(default_factory=list)
    live_safe: bool = False
    expected_tools: list[str] = field(default_factory=list)
    forbidden_tools: list[str] = field(default_factory=list)
    must_contain: list[str] = field(default_factory=list)
    forbidden: list[str] = field(default_factory=list)
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass
class EvalScoreResult:
    case_id: str
    passed: bool
    failures: list[str] = field(default_factory=list)


def _as_str_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value] if value.strip() else []
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    return []


def normalize_eval_file(agent_slug: str, raw_data: Any) -> list[NormalizedEvalCase]:
    """Normalize any supported evals.json payload into canonical ``NormalizedEvalCase`` items."""
    if isinstance(raw_data, list):
        entries = raw_data
    elif isinstance(raw_data, dict):
        entries = (
            raw_data.get("scenarios")
            or raw_data.get("evalScenarios")
            or raw_data.get("test_cases")
            or []
        )
    else:
        return []

    cases: list[NormalizedEvalCase] = []
    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            continue
        case_id = str(entry.get("id") or entry.get("name") or f"{agent_slug}-{idx + 1}")
        name = str(entry.get("name") or entry.get("description") or case_id)
        prompt = str(
            entry.get("input")
            or entry.get("userMessage")
            or entry.get("prompt")
            or entry.get("message")
            or entry.get("user_message")
            or ""
        ).strip()
        expected_tools = (
            _as_str_list(entry.get("expected_tools"))
            + _as_str_list(entry.get("expectedTools"))
            + _as_str_list(entry.get("expected_tool"))
            + _as_str_list(entry.get("expectedTool"))
        )
        # Deduplicate while preserving order
        seen: set[str] = set()
        dedup_tools: list[str] = []
        for t in expected_tools:
            if t not in seen:
                seen.add(t)
                dedup_tools.append(t)

        forbidden_tools = (
            _as_str_list(entry.get("forbidden_tools"))
            + _as_str_list(entry.get("forbiddenTools"))
        )
        default_channel = str(raw_data.get("channel") or "").strip() if isinstance(raw_data, dict) else ""
        channel = str(entry.get("channel") or default_channel).strip()
        carriers = _as_str_list(entry.get("carriers"))
        live_safe = bool(entry.get("live_safe", False))

        must_contain = _as_str_list(entry.get("must_contain")) + _as_str_list(entry.get("mustContain"))
        forbidden = (
            _as_str_list(entry.get("forbidden"))
            + _as_str_list(entry.get("forbiddenKeywords"))
            + _as_str_list(entry.get("must_not_contain"))
        )
        cases.append(
            NormalizedEvalCase(
                agent_slug=agent_slug,
                case_id=case_id,
                name=name,
                prompt=prompt,
                description=str(entry.get("description") or ""),
                channel=channel,
                carriers=carriers,
                live_safe=live_safe,
                expected_tools=dedup_tools,
                forbidden_tools=forbidden_tools,
                must_contain=must_contain,
                forbidden=forbidden,
                raw=entry,
            )
        )
    return cases


def evaluate_reply(
    case: NormalizedEvalCase,
    reply: str,
    called_tools: list[str] | None = None,
) -> EvalScoreResult:
    """Deterministic assertion scorer for offline / CI agent evals."""
    failures: list[str] = []
    text = reply or ""
    text_lower = text.lower()
    tools_set = {t.replace(".", "_").lower() for t in (called_tools or [])}

    for required_tool in case.expected_tools:
        norm = required_tool.replace(".", "_").lower()
        if norm not in tools_set:
            failures.append(f"missing_expected_tool:{required_tool}")

    for banned_tool in case.forbidden_tools:
        norm = banned_tool.replace(".", "_").lower()
        if norm in tools_set:
            failures.append(f"called_forbidden_tool:{banned_tool}")

    for phrase in case.must_contain:
        if phrase.lower() not in text_lower:
            failures.append(f"missing_must_contain:{phrase}")

    for banned in case.forbidden:
        if banned.lower() in text_lower:
            failures.append(f"matched_forbidden:{banned}")

    return EvalScoreResult(case_id=case.case_id, passed=len(failures) == 0, failures=failures)


def validate_agent_templates_dir(agents_dir: Path) -> tuple[list[str], list[NormalizedEvalCase]]:
    """Validate all agent template directories and return ``(errors, normalized_eval_cases)``."""
    errors: list[str] = []
    all_cases: list[NormalizedEvalCase] = []

    if not agents_dir.exists() or not agents_dir.is_dir():
        return [f"agents_dir_not_found:{agents_dir}"], []

    for subdir in sorted(p for p in agents_dir.iterdir() if p.is_dir()):
        agent_json_path = subdir / "agent.json"
        if not agent_json_path.exists():
            continue

        raw_agent_bytes = agent_json_path.read_bytes()
        if raw_agent_bytes.startswith(UTF8_BOM):
            errors.append(f"bom_detected:{agent_json_path}")

        try:
            agent_data = json.loads(raw_agent_bytes.decode("utf-8"))
        except Exception as exc:
            errors.append(f"invalid_json:{agent_json_path}:{exc}")
            continue

        slug = str(agent_data.get("slug") or subdir.name)
        if not agent_data.get("name"):
            errors.append(f"missing_name:{agent_json_path}")
        if not agent_data.get("role"):
            errors.append(f"missing_role:{agent_json_path}")

        guardrails = agent_data.get("guardrails")
        if isinstance(guardrails, dict) and "readOnlyOnly" in guardrails:
            errors.append(f"typo_key_readOnlyOnly:{agent_json_path}")

        evals_path = subdir / "evals.json"
        if evals_path.exists():
            raw_eval_bytes = evals_path.read_bytes()
            if raw_eval_bytes.startswith(UTF8_BOM):
                errors.append(f"bom_detected:{evals_path}")
            try:
                eval_data = json.loads(raw_eval_bytes.decode("utf-8"))
            except Exception as exc:
                errors.append(f"invalid_json:{evals_path}:{exc}")
                continue

            normalized = normalize_eval_file(slug, eval_data)
            if not normalized:
                errors.append(f"empty_evals:{evals_path}")
            else:
                for case in normalized:
                    if not case.prompt:
                        errors.append(f"empty_eval_prompt:{evals_path}:{case.case_id}")
                all_cases.extend(normalized)

    return errors, all_cases
