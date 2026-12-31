"""Live & fallback model catalog fetcher for Super Admin AI Key Manager.

Fetches available models for any registered AI provider (with in-memory TTL
caching and curated fallbacks when upstream is unreachable or requires an API
key that hasn't been supplied yet).
"""

from __future__ import annotations

import time
from typing import Any

import httpx
import structlog

from src.llm.client import OPENAI_COMPAT_PROVIDERS
from src.llm.key_usage_tracker import validate_provider_base_url

logger = structlog.get_logger(__name__)

_CACHE_TTL_SECONDS = 600.0
_catalog_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}

OPENCODE_MODELS_ENDPOINT = "https://opencode.ai/inference/v1/models"
OPENROUTER_MODELS_ENDPOINT = "https://openrouter.ai/api/v1/models"

# Curated fallback catalogs when no API key is available or upstream is down.
_FALLBACK_MODELS: dict[str, list[dict[str, Any]]] = {
    "OPENCODE": [
        {"id": "deepseek-v4.1-flash", "name": "DeepSeek V4.1 Flash", "recommended_api": "chat-completions", "compatible": True, "is_free": False, "context_length": 1048576, "supports_tools": True, "supports_reasoning": True, "supports_vision": True},
        {"id": "deepseek-v4-pro", "name": "DeepSeek V4 Pro", "recommended_api": "chat-completions", "compatible": True, "is_free": False, "context_length": 1048576, "supports_tools": True, "supports_reasoning": True, "supports_vision": True},
        {"id": "deepseek-v4.1-flash-free", "name": "DeepSeek V4.1 Flash Free", "recommended_api": "chat-completions", "compatible": True, "is_free": True, "context_length": 1048576, "supports_tools": True, "supports_reasoning": True, "supports_vision": True},
        {"id": "big-pickle", "name": "Big Pickle (Free)", "recommended_api": "chat-completions", "compatible": True, "is_free": True, "context_length": 200000, "supports_tools": True, "supports_reasoning": True},
        {"id": "mimo-v2.6-flash-free", "name": "MiMo-V2.6-Flash Free", "recommended_api": "chat-completions", "compatible": True, "is_free": True, "context_length": 262144, "supports_tools": True, "supports_reasoning": True, "supports_vision": True},
        {"id": "qwen3.8-max", "name": "Qwen3.8 Max", "recommended_api": "chat-completions", "compatible": True, "is_free": False, "context_length": 131072, "supports_tools": True, "supports_reasoning": True},
        {"id": "kimi-k3", "name": "Kimi K3", "recommended_api": "chat-completions", "compatible": True, "is_free": False, "context_length": 262144, "supports_tools": True, "supports_reasoning": True},
        {"id": "glm-5.3", "name": "GLM-5.3", "recommended_api": "chat-completions", "compatible": True, "is_free": False, "context_length": 131072, "supports_tools": True, "supports_reasoning": True},
        {"id": "minimax-m3", "name": "MiniMax-M3", "recommended_api": "chat-completions", "compatible": True, "is_free": False, "context_length": 200000, "supports_tools": True, "supports_reasoning": True},
        {"id": "mistral-large-4", "name": "Mistral Large 4", "recommended_api": "chat-completions", "compatible": True, "is_free": False, "context_length": 131072, "supports_tools": True},
    ],
    "GOOGLE": [
        {"id": "gemini-2.5-flash", "name": "Gemini 2.5 Flash", "compatible": True, "supports_tools": True, "supports_reasoning": True, "supports_vision": True, "context_length": 1048576},
        {"id": "gemini-2.5-pro", "name": "Gemini 2.5 Pro", "compatible": True, "supports_tools": True, "supports_reasoning": True, "supports_vision": True, "context_length": 1048576},
        {"id": "gemini-2.5-flash-lite", "name": "Gemini 2.5 Flash-Lite", "compatible": True, "supports_tools": True, "supports_vision": True, "context_length": 1048576},
        {"id": "gemini-2.0-flash", "name": "Gemini 2.0 Flash", "compatible": True, "supports_tools": True, "supports_vision": True, "context_length": 1048576},
    ],
    "OPENAI": [
        {"id": "gpt-4o-mini", "name": "GPT-4o Mini", "compatible": True, "supports_tools": True, "supports_vision": True, "context_length": 128000},
        {"id": "gpt-4o", "name": "GPT-4o", "compatible": True, "supports_tools": True, "supports_vision": True, "context_length": 128000},
        {"id": "gpt-4.1-mini", "name": "GPT-4.1 Mini", "compatible": True, "supports_tools": True, "supports_vision": True, "context_length": 1047576},
        {"id": "gpt-4.1", "name": "GPT-4.1", "compatible": True, "supports_tools": True, "supports_vision": True, "context_length": 1047576},
        {"id": "o4-mini", "name": "o4-mini", "compatible": True, "supports_tools": True, "supports_reasoning": True, "context_length": 200000},
    ],
    "ANTHROPIC": [
        {"id": "claude-sonnet-4-20250514", "name": "Claude Sonnet 4", "compatible": True, "supports_tools": True, "supports_reasoning": True, "supports_vision": True, "context_length": 200000},
        {"id": "claude-3-7-sonnet-latest", "name": "Claude 3.7 Sonnet", "compatible": True, "supports_tools": True, "supports_reasoning": True, "supports_vision": True, "context_length": 200000},
        {"id": "claude-3-5-haiku-latest", "name": "Claude 3.5 Haiku", "compatible": True, "supports_tools": True, "supports_vision": True, "context_length": 200000},
    ],
    "DEEPSEEK": [
        {"id": "deepseek-flash", "name": "DeepSeek V4.1 Flash (Official)", "compatible": True, "supports_tools": True, "supports_reasoning": True, "supports_vision": True, "context_length": 1048576},
        {"id": "deepseek-v4-flash", "name": "DeepSeek V4 Flash (Alias → V4.1 Flash)", "compatible": True, "supports_tools": True, "supports_reasoning": True, "supports_vision": True, "context_length": 1048576},
        {"id": "deepseek-chat", "name": "DeepSeek Chat", "compatible": True, "supports_tools": True, "context_length": 131072},
        {"id": "deepseek-reasoner", "name": "DeepSeek Reasoner", "compatible": True, "supports_tools": True, "supports_reasoning": True, "context_length": 131072},
    ],
    "GROQ": [
        {"id": "openai/gpt-oss-120b", "name": "GPT-OSS 120B", "compatible": True, "supports_tools": True},
        {"id": "llama-3.3-70b-versatile", "name": "Llama 3.3 70B Versatile", "compatible": True, "supports_tools": True, "context_length": 131072},
        {"id": "qwen/qwen3-32b", "name": "Qwen3 32B", "compatible": True, "supports_tools": True},
    ],
    "OPENROUTER": [
        {"id": "openrouter/auto", "name": "OpenRouter Auto", "compatible": True, "supports_tools": True},
        {"id": "anthropic/claude-sonnet-4", "name": "Claude Sonnet 4", "compatible": True, "supports_tools": True, "supports_vision": True},
        {"id": "google/gemini-2.5-flash", "name": "Gemini 2.5 Flash", "compatible": True, "supports_tools": True, "supports_vision": True},
        {"id": "deepseek/deepseek-chat-v3-0324", "name": "DeepSeek V3", "compatible": True, "supports_tools": True},
    ],
    "NVIDIA": [
        {"id": "openai/gpt-oss-120b", "name": "GPT-OSS 120B", "compatible": True, "supports_tools": True},
        {"id": "meta/llama-3.3-70b-instruct", "name": "Llama 3.3 70B Instruct", "compatible": True, "supports_tools": True},
        {"id": "deepseek-ai/deepseek-r1", "name": "DeepSeek R1", "compatible": True, "supports_reasoning": True},
    ],
    "MISTRAL": [
        {"id": "mistral-large-latest", "name": "Mistral Large", "compatible": True, "supports_tools": True, "context_length": 131072},
        {"id": "mistral-small-latest", "name": "Mistral Small", "compatible": True, "supports_tools": True, "context_length": 131072},
    ],
    "CEREBRAS": [
        {"id": "qwen-3-235b-a22b-instruct-2507", "name": "Qwen 3 235B Instruct", "compatible": True, "supports_tools": True},
        {"id": "llama-3.3-70b", "name": "Llama 3.3 70B", "compatible": True, "supports_tools": True},
    ],
    "SAMBANOVA": [
        {"id": "DeepSeek-V3.1", "name": "DeepSeek V3.1", "compatible": True, "supports_tools": True},
        {"id": "Meta-Llama-3.3-70B-Instruct", "name": "Llama 3.3 70B Instruct", "compatible": True, "supports_tools": True},
    ],
    "OLLAMA": [
        {"id": "llama3.2", "name": "Llama 3.2", "compatible": True, "is_free": True},
        {"id": "qwen2.5:14b", "name": "Qwen 2.5 14B", "compatible": True, "is_free": True},
        {"id": "gemma4:31b-cloud", "name": "Gemma 4 31B Cloud", "compatible": True, "is_free": True},
    ],
    "GITHUB": [
        {"id": "gpt-4o", "name": "GPT-4o", "compatible": True, "supports_tools": True, "supports_vision": True},
        {"id": "gpt-4o-mini", "name": "GPT-4o Mini", "compatible": True, "supports_tools": True, "supports_vision": True},
    ],
    "HUGGINGFACE": [
        {"id": "mistralai/Mistral-7B-Instruct-v0.3", "name": "Mistral 7B Instruct", "compatible": True},
    ],
}


def _normalize_model(raw: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(raw.get("id") or "").strip(),
        "name": str(raw.get("name") or raw.get("id") or "").strip(),
        "type": str(raw.get("type") or "chat"),
        "description": str(raw.get("description") or ""),
        "recommended_api": raw.get("recommended_api"),
        "compatible": bool(raw.get("compatible", True)),
        "is_free": bool(raw.get("is_free", False)),
        "context_length": raw.get("context_length"),
        "supports_tools": bool(raw.get("supports_tools", False)),
        "supports_reasoning": bool(raw.get("supports_reasoning", False)),
        "supports_vision": bool(raw.get("supports_vision", False)),
        "base_url": raw.get("base_url"),
        "input_price": raw.get("input_price"),
        "output_price": raw.get("output_price"),
    }


def _parse_opencode_models(payload: dict[str, Any]) -> list[dict[str, Any]]:
    items = payload.get("data")
    if not isinstance(items, list):
        return []
    out: list[dict[str, Any]] = []
    for entry in items:
        if not isinstance(entry, dict):
            continue
        model_id = str(entry.get("id") or "").strip()
        if not model_id:
            continue
        mtype = str(entry.get("type") or "chat")
        if mtype != "chat":
            continue
        api_map = entry.get("api") if isinstance(entry.get("api"), dict) else {}
        recommended = entry.get("recommended_api")
        has_chat_completions = "chat-completions" in api_map
        chat_meta = api_map.get("chat-completions") if has_chat_completions else {}
        first_api_meta = next(iter(api_map.values()), {}) if api_map else {}
        base_url = (
            (chat_meta.get("base_url") if isinstance(chat_meta, dict) else None)
            or (first_api_meta.get("base_url") if isinstance(first_api_meta, dict) else None)
        )

        cost = entry.get("cost") if isinstance(entry.get("cost"), dict) else {}
        text_cost = cost.get("text") if isinstance(cost.get("text"), dict) else {}
        inp = text_cost.get("input")
        outp = text_cost.get("output")
        in_price = inp.get("price") if isinstance(inp, dict) else inp
        out_price = outp.get("price") if isinstance(outp, dict) else outp
        is_free = (
            model_id.endswith("-free")
            or model_id == "big-pickle"
            or (isinstance(in_price, (int, float)) and in_price == 0 and isinstance(out_price, (int, float)) and out_price == 0)
        )

        caps = entry.get("capabilities") if isinstance(entry.get("capabilities"), dict) else {}
        tools_cap = caps.get("tools")
        reasoning_cap = caps.get("reasoning")
        supports_tools = bool(tools_cap.get("supported") if isinstance(tools_cap, dict) else tools_cap)
        supports_reasoning = bool(reasoning_cap.get("supported") if isinstance(reasoning_cap, dict) else reasoning_cap)

        modalities = entry.get("modalities") if isinstance(entry.get("modalities"), dict) else {}
        in_mods = modalities.get("input") if isinstance(modalities.get("input"), list) else []
        supports_vision = any("image" in str(m).lower() for m in in_mods)

        limits = entry.get("limit") if isinstance(entry.get("limit"), dict) else {}
        context_length = limits.get("context") if isinstance(limits.get("context"), int) else None

        out.append(
            _normalize_model(
                {
                    "id": model_id,
                    "name": entry.get("name") or model_id,
                    "type": mtype,
                    "description": entry.get("description") or "",
                    "recommended_api": recommended,
                    "compatible": has_chat_completions,
                    "is_free": is_free,
                    "context_length": context_length,
                    "supports_tools": supports_tools,
                    "supports_reasoning": supports_reasoning,
                    "supports_vision": supports_vision,
                    "base_url": base_url,
                    "input_price": in_price if isinstance(in_price, (int, float)) else None,
                    "output_price": out_price if isinstance(out_price, (int, float)) else None,
                }
            )
        )

    # Compatible chat-completions first, then free first, then alphabetical.
    out.sort(key=lambda m: (not m["compatible"], not m["is_free"], m["id"]))
    return out


def _parse_openrouter_models(payload: dict[str, Any]) -> list[dict[str, Any]]:
    items = payload.get("data")
    if not isinstance(items, list):
        return []
    out: list[dict[str, Any]] = [
        _normalize_model({"id": "openrouter/auto", "name": "OpenRouter Auto", "compatible": True, "supports_tools": True})
    ]
    for entry in items[:200]:
        if not isinstance(entry, dict):
            continue
        model_id = str(entry.get("id") or "").strip()
        if not model_id or model_id == "openrouter/auto":
            continue
        pricing = entry.get("pricing") if isinstance(entry.get("pricing"), dict) else {}
        try:
            in_p = float(pricing.get("prompt", -1))
            out_p = float(pricing.get("completion", -1))
            is_free = in_p == 0.0 and out_p == 0.0
        except (TypeError, ValueError):
            is_free = model_id.endswith(":free")
        out.append(
            _normalize_model(
                {
                    "id": model_id,
                    "name": entry.get("name") or model_id,
                    "description": str(entry.get("description") or "")[:160],
                    "compatible": True,
                    "is_free": is_free,
                    "context_length": entry.get("context_length") if isinstance(entry.get("context_length"), int) else None,
                    "supports_tools": "tools" in (entry.get("supported_parameters") or []),
                }
            )
        )
    return out


def _parse_generic_openai_models(payload: dict[str, Any]) -> list[dict[str, Any]]:
    items = payload.get("data") or payload.get("models")
    if not isinstance(items, list):
        return []
    out: list[dict[str, Any]] = []
    for entry in items[:250]:
        if isinstance(entry, str):
            model_id = entry.strip()
            name = model_id
        elif isinstance(entry, dict):
            model_id = str(entry.get("id") or entry.get("name") or "").strip()
            name = str(entry.get("displayName") or entry.get("name") or model_id).strip()
        else:
            continue
        if not model_id:
            continue
        if model_id.startswith("models/"):
            model_id = model_id.removeprefix("models/")
        out.append(_normalize_model({"id": model_id, "name": name, "compatible": True}))
    out.sort(key=lambda m: m["id"])
    return out


def get_fallback_models(provider: str) -> list[dict[str, Any]]:
    return [_normalize_model(m) for m in _FALLBACK_MODELS.get(provider.upper(), [])]


async def fetch_provider_models(
    provider: str,
    *,
    api_key: str | None = None,
    base_url: str | None = None,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Fetch live models for ``provider`` with caching and graceful fallback."""
    prov = provider.strip().upper()
    try:
        clean_base = validate_provider_base_url(base_url, prov) or ""
    except ValueError as exc:
        logger.warning("provider_models_ssrf_blocked", provider=prov, error=str(exc)[:180])
        return {"provider": prov, "source": "fallback", "models": get_fallback_models(prov)}

    cache_key = f"{prov}:{clean_base or 'default'}:{'auth' if api_key else 'pub'}"

    if not force_refresh:
        cached = _catalog_cache.get(cache_key)
        if cached and time.monotonic() < cached[0]:
            return {"provider": prov, "source": "live_cache", "models": cached[1]}

    models: list[dict[str, Any]] = []
    source = "fallback"

    try:
        async with httpx.AsyncClient(timeout=10.0, trust_env=False, follow_redirects=False) as client:
            if prov == "OPENCODE":
                resp = await client.get(OPENCODE_MODELS_ENDPOINT)
                if resp.status_code == 200:
                    models = _parse_opencode_models(resp.json())
                    source = "live"
            elif prov == "OPENROUTER":
                resp = await client.get(OPENROUTER_MODELS_ENDPOINT)
                if resp.status_code == 200:
                    models = _parse_openrouter_models(resp.json())
                    source = "live"
            elif prov == "GOOGLE" and api_key:
                resp = await client.get(
                    "https://generativelanguage.googleapis.com/v1beta/models",
                    params={"key": api_key},
                )
                if resp.status_code == 200:
                    parsed = _parse_generic_openai_models(resp.json())
                    models = [m for m in parsed if "gemini" in m["id"].lower() or "gemma" in m["id"].lower()]
                    source = "live"
            elif prov == "OLLAMA":
                target_base = clean_base or "http://localhost:11434"
                tags_url = target_base.removesuffix("/v1") + "/api/tags"
                headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
                resp = await client.get(tags_url, headers=headers)
                if resp.status_code == 200:
                    models = _parse_generic_openai_models(resp.json())
                    source = "live"
            elif api_key:
                target_base = clean_base or OPENAI_COMPAT_PROVIDERS.get(prov, "")
                if target_base:
                    url = target_base if target_base.endswith("/models") else f"{target_base.rstrip('/')}/models"
                    resp = await client.get(url, headers={"Authorization": f"Bearer {api_key}"})
                    if resp.status_code == 200:
                        models = _parse_generic_openai_models(resp.json())
                        source = "live"
    except Exception as exc:
        logger.warning("provider_models_fetch_failed", provider=prov, error=str(exc)[:180])

    if models:
        _catalog_cache[cache_key] = (time.monotonic() + _CACHE_TTL_SECONDS, models)
        return {"provider": prov, "source": source, "models": models}

    fallback = get_fallback_models(prov)
    return {"provider": prov, "source": "fallback", "models": fallback}
