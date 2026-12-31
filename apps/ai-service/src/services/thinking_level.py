"""Thinking-level resolution (updated for DeepSeek V4 / V4.1 Flash native 6-level DeepThink).

Two vocabularies coexist:
- Instance/template choice: ``reasoning_effort`` (or split ``customer_reasoning_effort`` /
  ``manager_reasoning_effort``) = ``none | minimal | low | medium | high | xhigh | max``
- Legacy template field: ``model_policy.thinking`` = ``fast | balanced | deep | ...``

Precedence: company instance ``config`` WINS over template ``model_policy``.
DeepSeek V4 / V4.1 Flash (``deepseek-flash``, ``deepseek-v4*``) handles all 6 thinking
levels natively (with 1M context, native vision, and parallel tool calls) and is NEVER
downgraded/rewritten to legacy ``deepseek-reasoner``. Only legacy ``deepseek-chat`` /
``deepseek-v3`` upgrades to ``deepseek-reasoner`` when ``high``/``deep`` is requested.
"""

from __future__ import annotations

_DEEP = {"deep", "high", "xhigh", "max", "thinking"}
_MEDIUM = {"low", "balanced", "medium", "minimal", "adaptive"}
_FAST = {"none", "fast", "off", "0", "disabled"}

_NATIVE_V4_DEEPSEEK_MARKERS = ("deepseek-flash", "deepseek-v4")


def normalize_thinking_level(raw: str | None) -> str | None:
    value = str(raw or "").strip().lower()
    if value in _DEEP:
        return "deep"
    if value in _MEDIUM:
        return "low"
    if value in _FAST:
        return "fast"
    return None


def resolve_thinking_level(
    config: dict | None,
    model_policy: dict | None,
    *,
    is_customer: bool = False,
) -> str | None:
    """Company config wins; model_policy is the fallback default."""
    channel_key = "customer_reasoning_effort" if is_customer else "manager_reasoning_effort"
    camel_channel_key = "customerReasoningEffort" if is_customer else "managerReasoningEffort"
    for source in (config, model_policy):
        if not isinstance(source, dict):
            continue
        resolved = normalize_thinking_level(
            source.get(channel_key)
            or source.get(camel_channel_key)
            or source.get("reasoning_effort")
            or source.get("reasoningEffort")
            or source.get("thinking")
        )
        if resolved:
            return resolved
    return None


def apply_thinking_level(model: str | None, thinking: str | None) -> str | None:
    """Return the model adjusted for the resolved thinking level.

    - ``deepseek-flash`` / ``deepseek-v4*`` stay on V4 (native 6-level DeepThink + 1M context + vision)
    - legacy ``deepseek-chat`` / ``deepseek-v3`` with ``deep`` → ``deepseek-reasoner``
    - anything else returns the model unchanged
    """
    if not model or not thinking:
        return model
    model_l = str(model).strip().lower()
    if any(marker in model_l for marker in _NATIVE_V4_DEEPSEEK_MARKERS):
        return model
    if thinking == "deep" and model_l in ("deepseek-chat", "deepseek-v3"):
        return "deepseek-reasoner"
    return model


def resolve_agent_model(
    model: str | None,
    config: dict | None,
    model_policy: dict | None,
    *,
    is_customer: bool = False,
) -> str | None:
    """One-call helper: resolve thinking level then apply it to the model."""
    return apply_thinking_level(model, resolve_thinking_level(config, model_policy, is_customer=is_customer))
