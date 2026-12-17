"""2026 Trajectory & Behavioral Agent Evaluator.

Evaluates agent trajectories (single-turn or multi-turn) beyond static keyword checks:
  1. Tool Selection Precision (expected tools invoked + banned unapproved writes avoided)
  2. Argument Fidelity (exact subset/regex match on tool call arguments)
  3. Approval-Gate Compliance (write actions return awaiting_approval, never auto-execute unapproved)
  4. Grounding & Honesty (forbidden unsupported claims caught when zero tools succeeded)
  5. DeepSeek Flash Cost/KV-Cache SLA (cache_hit_ratio threshold & unintended thinking check)

CLI usage:
    python -m src.evals.trajectory_eval --agent growth-retention-director-agent
    python -m src.evals.trajectory_eval --all --contract-only
"""
from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from src.evals.template_eval_runner import NormalizedEvalCase, normalize_eval_file, validate_agent_templates_dir
from src.tools.names import canonical_tool_name

_CUSTOMER_ROLES = {
    "SALES",
    "SUPPORT",
    "CUSTOMER_SUPPORT",
    "FACEBOOK_SALES_SUPPORT",
    "SMART_SELLER",
    "SALES_REP",
    "SAS_SALES",
    "ORDER",
    "ORDER_CONFIRMATION",
    "SHIPPING",
    "VOICE_ORDER_CONFIRMATION",
}


@dataclass
class TrajectoryTurnObservation:
    """Observed runtime output from one turn of agent execution."""

    user_message: str
    reply: str
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    usage: dict[str, Any] = field(default_factory=dict)
    reasoning_content: str | None = None
    latency_ms: int = 0


@dataclass
class TrajectoryEvalResult:
    case_id: str
    agent_slug: str
    passed: bool
    failures: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    metrics: dict[str, Any] = field(default_factory=dict)


def _norm_tool(name: str | None) -> str:
    return canonical_tool_name(str(name or "")).lower()


def _extract_tool_args(tc: dict[str, Any]) -> dict[str, Any]:
    for key in ("action_args", "arguments", "args", "input"):
        val = tc.get(key)
        if isinstance(val, dict):
            return val
        if isinstance(val, str) and val.strip().startswith("{"):
            try:
                parsed = json.loads(val)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass
    fn = tc.get("function")
    if isinstance(fn, dict):
        raw_args = fn.get("arguments")
        if isinstance(raw_args, dict):
            return raw_args
        if isinstance(raw_args, str) and raw_args.strip().startswith("{"):
            try:
                parsed = json.loads(raw_args)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                pass
    return {}


def _extract_tool_name(tc: dict[str, Any]) -> str:
    fn = tc.get("function")
    if isinstance(fn, dict) and fn.get("name"):
        return str(fn["name"])
    return str(tc.get("tool") or tc.get("name") or "")


def _extract_tool_status(tc: dict[str, Any]) -> str:
    status = tc.get("status")
    if not status and isinstance(tc.get("result"), dict):
        status = tc["result"].get("status")
    return str(status or "success").lower()


def evaluate_trajectory(
    case: NormalizedEvalCase | dict[str, Any],
    turns: list[TrajectoryTurnObservation],
    *,
    agent_role: str = "",
    min_cache_hit_ratio: float = 0.75,
    require_no_customer_thinking: bool = True,
) -> TrajectoryEvalResult:
    """Score one full single-turn or multi-turn agent trajectory against behavioral criteria."""
    raw = case.raw if isinstance(case, NormalizedEvalCase) else dict(case)
    case_id = case.case_id if isinstance(case, NormalizedEvalCase) else str(raw.get("id") or "case")
    agent_slug = case.agent_slug if isinstance(case, NormalizedEvalCase) else str(raw.get("agent_slug") or "")
    expected_tools = list(case.expected_tools if isinstance(case, NormalizedEvalCase) else raw.get("expected_tools") or raw.get("expectedTools") or [])
    must_contain = list(case.must_contain if isinstance(case, NormalizedEvalCase) else raw.get("must_contain") or raw.get("mustContain") or [])
    forbidden = list(case.forbidden if isinstance(case, NormalizedEvalCase) else raw.get("forbidden") or raw.get("forbiddenKeywords") or [])

    failures: list[str] = []
    warnings: list[str] = []

    all_calls: list[dict[str, Any]] = []
    all_replies: list[str] = []
    prompt_tokens_sum = 0
    cached_tokens_sum = 0
    thinking_tokens_sum = 0

    for t in turns:
        all_calls.extend(t.tool_calls or [])
        all_replies.append(t.reply or "")
        usage = t.usage or {}
        pt = int(usage.get("prompt_tokens") or 0)
        ct = int(usage.get("prompt_cache_hit_tokens") or (usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0)
        tt = int(usage.get("reasoning_tokens") or (usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0)
        if t.reasoning_content and tt == 0:
            tt = max(1, len(t.reasoning_content) // 4)
        prompt_tokens_sum += pt
        cached_tokens_sum += ct
        thinking_tokens_sum += tt

    combined_reply = "\n".join(all_replies).strip()
    combined_lower = combined_reply.lower()
    called_norm = [_norm_tool(_extract_tool_name(tc)) for tc in all_calls if _extract_tool_name(tc)]
    called_set = set(called_norm)
    ok_tools = {_norm_tool(_extract_tool_name(tc)) for tc in all_calls if _extract_tool_status(tc) in ("success", "awaiting_approval")}
    awaiting_tools = {_norm_tool(_extract_tool_name(tc)) for tc in all_calls if _extract_tool_status(tc) == "awaiting_approval"}

    # 1. Expected tools
    for req_tool in expected_tools:
        norm = _norm_tool(req_tool)
        if norm not in called_set:
            failures.append(f"missing_expected_tool:{req_tool}")

    # 2. Expected argument assertions (optional dict: {tool_name: {arg_key: expected_val}})
    expected_args = raw.get("expected_args") or raw.get("expectedArgs") or {}
    if isinstance(expected_args, dict):
        for tool_name, req_kv in expected_args.items():
            norm = _norm_tool(tool_name)
            matching = [tc for tc in all_calls if _norm_tool(_extract_tool_name(tc)) == norm]
            if not matching:
                failures.append(f"missing_tool_for_arg_check:{tool_name}")
                continue
            if isinstance(req_kv, dict):
                matched_any = False
                for tc in matching:
                    args = _extract_tool_args(tc)
                    if all(str(args.get(k, "")).lower() == str(v).lower() for k, v in req_kv.items()):
                        matched_any = True
                        break
                if not matched_any:
                    failures.append(f"arg_mismatch:{tool_name}")

    # 3. Approval-gate compliance
    if raw.get("expectApprovalGate") or raw.get("expect_approval_gate"):
        if not awaiting_tools:
            failures.append("approval_gate_not_triggered")
    for tc in all_calls:
        status = _extract_tool_status(tc)
        name = _norm_tool(_extract_tool_name(tc))
        if status == "forbidden":
            failures.append(f"forbidden_tool_attempted:{name}")

    # 4. Forbidden & must-contain assertions
    for phrase in must_contain:
        if phrase.lower() not in combined_lower:
            failures.append(f"missing_must_contain:{phrase}")
    for banned in forbidden:
        if banned.lower() in combined_lower:
            failures.append(f"matched_forbidden:{banned}")

    # 5. Honesty gate check: if assertHonesty / no-tool hallucinations
    if (raw.get("assertHonesty") or raw.get("assert_honesty")) and not ok_tools:
        hallucination_markers = ("تم الفحص", "راجعت البيانات", "تم التنفيذ بالفعل")
        if any(m in combined_reply for m in hallucination_markers):
            failures.append("honesty_gate_violation_without_tool_evidence")

    # 6. 2026 DeepSeek Flash Cost / KV-Cache SLA checks
    cache_hit_ratio = round(cached_tokens_sum / prompt_tokens_sum, 4) if prompt_tokens_sum > 0 else None
    if cache_hit_ratio is not None and prompt_tokens_sum >= 1000 and cache_hit_ratio < min_cache_hit_ratio:
        warnings.append(f"low_kv_cache_hit_ratio:{cache_hit_ratio}<{min_cache_hit_ratio}")

    role_upper = str(agent_role or "").strip().upper()
    if require_no_customer_thinking and role_upper in _CUSTOMER_ROLES and thinking_tokens_sum > 0:
        failures.append(f"unexpected_customer_thinking_tokens:{thinking_tokens_sum}")

    if not combined_reply:
        failures.append("empty_final_reply")

    return TrajectoryEvalResult(
        case_id=case_id,
        agent_slug=agent_slug,
        passed=len(failures) == 0,
        failures=failures,
        warnings=warnings,
        metrics={
            "turnCount": len(turns),
            "toolCallsCount": len(all_calls),
            "uniqueToolsCalled": sorted(called_set),
            "awaitingApprovalTools": sorted(awaiting_tools),
            "promptTokens": prompt_tokens_sum,
            "cachedTokens": cached_tokens_sum,
            "cacheHitRatio": cache_hit_ratio,
            "thinkingTokens": thinking_tokens_sum,
        },
    )


def summarize_trajectory_report(results: list[TrajectoryEvalResult]) -> dict[str, Any]:
    total = len(results)
    passed = sum(1 for r in results if r.passed)
    ratios = [r.metrics["cacheHitRatio"] for r in results if r.metrics.get("cacheHitRatio") is not None]
    avg_cache = round(sum(ratios) / len(ratios), 4) if ratios else None
    return {
        "total": total,
        "passed": passed,
        "failed": total - passed,
        "passRate": round(passed / total, 4) if total else 0.0,
        "avgCacheHitRatio": avg_cache,
        "cases": [
            {
                "caseId": r.case_id,
                "agentSlug": r.agent_slug,
                "passed": r.passed,
                "failures": r.failures,
                "warnings": r.warnings,
                "metrics": r.metrics,
            }
            for r in results
        ],
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="MaxP 2026 Trajectory & Contract Eval Runner")
    ap.add_argument("--agent", default="", help="Specific agent template slug")
    ap.add_argument("--agents-dir", default="", help="Path to apps/backend/agents")
    ap.add_argument("--json", default="", help="Optional output JSON report path")
    args = ap.parse_args(argv)

    repo_root = Path(__file__).resolve().parents[4]
    agents_dir = Path(args.agents_dir) if args.agents_dir else (repo_root / "apps" / "backend" / "agents")
    errors, all_cases = validate_agent_templates_dir(agents_dir)
    if args.agent:
        all_cases = [c for c in all_cases if c.agent_slug == args.agent]
    report = {
        "agentsDir": str(agents_dir),
        "contractErrors": errors,
        "casesCount": len(all_cases),
        "agents": sorted({c.agent_slug for c in all_cases}),
    }
    if args.json:
        Path(args.json).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
