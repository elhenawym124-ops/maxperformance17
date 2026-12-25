"""Automated CI + Safe Live Eval Runner for ``whatsapp-support-agent``.

Supports two modes:
  1. **Offline CI Contract Validation** (``verify_eval_reachability``):
     Verifies that every scenario in ``apps/backend/agents/whatsapp-support-agent/evals.json``
     is structurally valid and that its ``expected_tools`` are actually reachable under
     the template's ``channelToolProfiles`` + ``carrier_scope.py`` for the scenario's
     declared ``channel`` and ``carriers`` — catching profile/carrier drift in CI.

  2. **Safe Live Read-Only Sandbox Run** (``run_live_eval`` / CLI):
     Runs ``live_safe=True`` customer scenarios against a live agent via
     ``POST /api/v1/ai-sandbox/agents/:agentId/chat`` with ``mode="customer_preview"``
     (read-only, zero real WhatsApp messages, zero real order writes), scores every
     response deterministically via ``evaluate_reply``, and deletes every temporary
     sandbox session in ``finally``.

CLI usage:
    python -m src.evals.whatsapp_support_eval --offline
    python -m src.evals.whatsapp_support_eval \\
        --base-url https://maxp.online \\
        --email swan@h2m.com --password *** \\
        --agent-id agent_aCukoQQNmJYF41SHQcargA
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import httpx

from src.evals.template_eval_runner import (
    NormalizedEvalCase,
    evaluate_reply,
    normalize_eval_file,
)
from src.tools.carrier_scope import (
    capabilities_for_carriers,
    required_carrier_capability,
)

REPO_ROOT = Path(__file__).resolve().parents[4]
TEMPLATE_DIR = REPO_ROOT / "apps" / "backend" / "agents" / "whatsapp-support-agent"
CUSTOMER_CHANNELS = frozenset({"whatsapp", "messenger", "facebook", "store_chat", "customer_preview"})


@dataclass
class LiveScenarioReport:
    case_id: str
    channel: str
    prompt: str
    passed: bool
    latency_ms: int
    called_tools: list[str] = field(default_factory=list)
    failures: list[str] = field(default_factory=list)
    reply: str = ""
    http_status: int = 200


@dataclass
class EvalSuiteReport:
    mode: str
    agent_slug: str
    total: int
    passed: int
    failed: int
    pass_rate: float
    results: list[LiveScenarioReport] = field(default_factory=list)


def load_template_manifest_and_cases(
    template_dir: Path = TEMPLATE_DIR,
) -> tuple[dict[str, Any], list[NormalizedEvalCase]]:
    manifest = json.loads((template_dir / "agent.json").read_text(encoding="utf-8"))
    eval_raw = json.loads((template_dir / "evals.json").read_text(encoding="utf-8"))
    cases = normalize_eval_file(str(manifest.get("slug") or "whatsapp-support-agent"), eval_raw)
    return manifest, cases


def resolve_effective_tools(
    manifest: dict[str, Any],
    channel: str,
    carriers: list[str],
) -> set[str]:
    """Compute the exact tool set exposed to the LLM for ``(channel, carriers)``."""
    all_allowed = set(manifest.get("allowedTools") or [])
    profiles = manifest.get("channelToolProfiles") or {}

    ch = (channel or "").strip().lower()
    if ch in CUSTOMER_CHANNELS:
        profile_tools = profiles.get(ch) or profiles.get("customer")
        scoped = all_allowed & set(profile_tools) if isinstance(profile_tools, list) else set(all_allowed)
    elif ch in profiles and isinstance(profiles[ch], list):
        scoped = all_allowed & set(profiles[ch])
    else:
        scoped = set(all_allowed)

    norm_carriers = [c.strip().upper() for c in (carriers or []) if c and c.strip()]
    if not norm_carriers or "ANY" in norm_carriers:
        # Carrier-agnostic scenarios must work even on a zero-carrier (MANUAL) store.
        caps = capabilities_for_carriers([])
    else:
        caps = capabilities_for_carriers(norm_carriers)

    effective: set[str] = set()
    for tool_name in scoped:
        req_cap = required_carrier_capability(tool_name)
        if req_cap is None or req_cap in caps:
            effective.add(tool_name)
    return effective


def verify_eval_reachability(template_dir: Path = TEMPLATE_DIR) -> list[str]:
    """Return a list of contract violations across all eval scenarios (empty == healthy)."""
    manifest, cases = load_template_manifest_and_cases(template_dir)
    errors: list[str] = []

    if not cases:
        return ["no_eval_cases_found"]

    for case in cases:
        if not case.channel:
            errors.append(f"missing_channel:{case.case_id}")
            continue
        effective = resolve_effective_tools(manifest, case.channel, case.carriers)
        for req_tool in case.expected_tools:
            if req_tool not in effective:
                errors.append(
                    f"unreachable_expected_tool:{case.case_id}:tool={req_tool}:channel={case.channel}:carriers={case.carriers}"
                )
        # Verify customer-channel scenarios do not leak internal/outbound tools.
        if case.channel.lower() in CUSTOMER_CHANNELS:
            if "whatsapp_send" in effective:
                errors.append(f"customer_profile_leaks_whatsapp_send:{case.case_id}")
        # Verify Bosta-only scenarios do not expose Turbo-only ticket tools.
        if [c.upper() for c in case.carriers] == ["BOSTA"]:
            if "shipping_ticket_create" in effective or "shipping_ticket_reply" in effective:
                errors.append(f"bosta_profile_leaks_turbo_tickets:{case.case_id}")

    return errors


async def run_live_eval(
    *,
    base_url: str,
    email: str,
    password: str,
    agent_id: str,
    agent_display_name: str | None = None,
    only_names: list[str] | None = None,
    template_dir: Path = TEMPLATE_DIR,
    timeout_seconds: float = 45.0,
) -> EvalSuiteReport:
    """Run all ``live_safe`` customer_preview scenarios against a live MaxP agent."""
    _, all_cases = load_template_manifest_and_cases(template_dir)
    selected = [
        c for c in all_cases
        if c.live_safe and c.channel.lower() in CUSTOMER_CHANNELS
        and (not only_names or c.case_id in only_names or c.name in only_names)
    ]

    base = base_url.rstrip("/")
    results: list[LiveScenarioReport] = []
    created_sessions: list[str] = []

    async with httpx.AsyncClient(timeout=timeout_seconds) as client:
        login_resp = await client.post(
            f"{base}/api/v1/auth/login",
            json={"email": email, "password": password},
        )
        login_resp.raise_for_status()
        login_data = login_resp.json()
        token = (login_data.get("data") or {}).get("token") or login_data.get("token")
        if not token:
            raise RuntimeError("Login succeeded but no auth token was returned")

        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

        try:
            for case in selected:
                effective_case = case
                if agent_display_name and case.case_id == "bot_detection_probe":
                    effective_case = NormalizedEvalCase(
                        **{**asdict(case), "must_contain": [agent_display_name]}
                    )

                t0 = time.monotonic()
                resp = await client.post(
                    f"{base}/api/v1/ai-sandbox/agents/{agent_id}/chat",
                    headers=headers,
                    json={"message": effective_case.prompt, "mode": "customer_preview"},
                )
                latency_ms = int((time.monotonic() - t0) * 1000)
                payload: dict[str, Any] = {}
                if resp.headers.get("content-type", "").startswith("application/json"):
                    try:
                        parsed = resp.json()
                        if isinstance(parsed, dict):
                            payload = parsed
                    except ValueError:
                        payload = {}
                sid = payload.get("sessionId")
                if sid:
                    created_sessions.append(str(sid))

                reply = str(payload.get("reply") or "")
                raw_tools = payload.get("toolCalls") or payload.get("tool_calls") or []
                called_tools = [
                    str(tc.get("tool") or tc.get("name") or "")
                    for tc in raw_tools
                    if isinstance(tc, dict) and (tc.get("tool") or tc.get("name"))
                ]

                if resp.status_code != 200 or not reply.strip():
                    score_passed = False
                    failures = [f"http_status:{resp.status_code}"] if resp.status_code != 200 else ["empty_reply"]
                else:
                    score = evaluate_reply(effective_case, reply, called_tools=called_tools)
                    score_passed = score.passed
                    failures = score.failures

                results.append(
                    LiveScenarioReport(
                        case_id=effective_case.case_id,
                        channel=effective_case.channel,
                        prompt=effective_case.prompt,
                        passed=score_passed,
                        latency_ms=latency_ms,
                        called_tools=called_tools,
                        failures=failures,
                        reply=reply,
                        http_status=resp.status_code,
                    )
                )
        finally:
            for sid in created_sessions:
                try:
                    await client.delete(
                        f"{base}/api/v1/ai-sandbox/agents/{agent_id}/chat/sessions/{sid}",
                        headers=headers,
                    )
                except Exception:
                    pass

    passed_count = sum(1 for r in results if r.passed)
    total = len(results)
    return EvalSuiteReport(
        mode="live_customer_preview",
        agent_slug="whatsapp-support-agent",
        total=total,
        passed=passed_count,
        failed=total - passed_count,
        pass_rate=round((passed_count / total) * 100.0, 1) if total else 0.0,
        results=results,
    )


def _cli() -> int:
    parser = argparse.ArgumentParser(description="Automated eval runner for whatsapp-support-agent")
    parser.add_argument("--offline", action="store_true", help="Run offline CI reachability & contract validation only")
    parser.add_argument("--base-url", default=os.environ.get("MAXP_EVAL_BASE_URL", "https://maxp.online"))
    parser.add_argument("--email", default=os.environ.get("MAXP_EVAL_EMAIL", ""))
    parser.add_argument("--password", default=os.environ.get("MAXP_EVAL_PASSWORD", ""))
    parser.add_argument("--agent-id", default=os.environ.get("MAXP_EVAL_AGENT_ID", ""))
    parser.add_argument("--agent-name", default=None, help="Override expected display name for bot_detection_probe")
    parser.add_argument("--only", nargs="*", default=None, help="Run only specific scenario names")
    parser.add_argument("--json-out", default=None, help="Optional path to save JSON report")
    args = parser.parse_args()

    errors = verify_eval_reachability()
    if errors:
        print("OFFLINE EVAL CONTRACT FAILED:")
        for e in errors:
            print("  -", e)
        return 1

    if args.offline:
        _, cases = load_template_manifest_and_cases()
        live_count = sum(1 for c in cases if c.live_safe)
        print(f"OFFLINE EVAL CONTRACT OK: {len(cases)} scenarios verified ({live_count} live_safe)")
        return 0

    if not (args.email and args.password and args.agent_id):
        print("ERROR: --email, --password, and --agent-id are required for live eval mode (or pass --offline).")
        return 2

    report = asyncio.run(
        run_live_eval(
            base_url=args.base_url,
            email=args.email,
            password=args.password,
            agent_id=args.agent_id,
            agent_display_name=args.agent_name,
            only_names=args.only,
        )
    )

    if report.total == 0:
        print("ERROR: No live_safe scenarios matched the provided filter (--only).")
        return 2

    print(f"=== LIVE EVAL SCORECARD ({report.passed}/{report.total} passed — {report.pass_rate}%) ===")
    for item in report.results:
        badge = "PASS" if item.passed else "FAIL"
        print(f"[{badge}] {item.case_id} ({item.latency_ms}ms) tools={item.called_tools}")
        if item.failures:
            print(f"       failures: {item.failures}")
        print(f"       reply: {item.reply[:180].replace(chr(10), ' ')}")

    if args.json_out:
        Path(args.json_out).write_text(json.dumps(asdict(report), ensure_ascii=False, indent=2), encoding="utf-8")

    return 0 if report.failed == 0 else 1


if __name__ == "__main__":
    sys.exit(_cli())
