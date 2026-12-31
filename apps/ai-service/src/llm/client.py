from __future__ import annotations

import asyncio
import hashlib
import inspect
import json
import re
import time
import uuid
import weakref
from collections import OrderedDict
from contextlib import AsyncExitStack
from typing import Any

import structlog

from dataclasses import dataclass, field

from src.config import get_settings
from src.llm.model_capabilities import supports_vision
from src.llm.tool_parsers import get_parser
from src.llm.tool_parsers.base import ToolDefinition, tool_names_set
from src.llm.tool_parsers.rollback import is_disabled, record_failure, record_success
from src.observability.metrics import (
    PARSER_AB_MISMATCH,
    PARSER_OUTPUT_VALIDATION_ERROR,
    PARSER_PARSE_ATTEMPTS,
    PARSER_PARSE_FAILURE,
    PARSER_PARSE_FALLBACK,
    PARSER_PARSE_SUCCESS,
    PARSER_TEMPLATE_VALIDATION_ERROR,
)


logger = structlog.get_logger(__name__)
_STREAM_START_TIMEOUT_S = 30.0
_OPENAI_CLIENT_POOL: weakref.WeakKeyDictionary[Any, OrderedDict[tuple[Any, ...], Any]] = weakref.WeakKeyDictionary()

@dataclass
class ProviderResponse:
    text: str
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    usage: dict[str, Any] | None = None
    model: str = ""
    provider: str = ""
    raw: Any = None
    cost: float | None = None
    finish_reason: str | None = None
    reasoning_content: str | None = None

OPENAI_COMPAT_PROVIDERS: dict[str, str] = {
    "GROQ": "https://api.groq.com/openai/v1",
    "OPENROUTER": "https://openrouter.ai/api/v1",
    "DEEPSEEK": "https://api.deepseek.com",
    "NVIDIA": "https://integrate.api.nvidia.com/v1",
    "OPENAI": "https://api.openai.com/v1",
    "ANTHROPIC": "https://api.anthropic.com/v1",
    "HUGGINGFACE": "https://api-inference.huggingface.co/v1",
    "CEREBRAS": "https://api.cerebras.ai/v1",
    "GITHUB": "https://models.github.ai/inference",
    "SAMBANOVA": "https://api.sambanova.ai/v1",
    "MISTRAL": "https://api.mistral.ai/v1",
    # OpenCode Console (OpenAI-compatible). The runtime smoke/health path uses
    # src.llm.opencode with an env/vault key; this entry keeps raw-key testing
    # and any explicit LLMClient(provider="OPENCODE") caller working.
    "OPENCODE": "https://opencode.ai/inference/openai/v1",
}


def _openai_schema_name(name: str | None) -> str:
    raw = str(name or "structured_response")
    safe = "".join(ch if ch.isalnum() or ch in {"_", "-"} else "_" for ch in raw).strip("_")
    return (safe or "structured_response")[:64]


def _strip_image_content(
    content: str | list[dict[str, Any]] | None,
) -> str | list[dict[str, Any]] | None:
    if not isinstance(content, list):
        return content
    has_images = any(p.get("type") == "image_url" for p in content)
    text_parts = [p for p in content if p.get("type") != "image_url"]
    if has_images:
        text_parts.append({"type": "text", "text": "[المستخدم أرسل صورة — تم استخدامها في البحث عن المنتجات المشابهة]"})
    if not text_parts:
        return None
    if len(text_parts) == 1 and text_parts[0].get("type") == "text":
        return text_parts[0]["text"]
    return text_parts


def _message_value(message: Any, key: str, default: Any = None) -> Any:
    if isinstance(message, dict):
        return message.get(key, default)
    return getattr(message, key, default)


def _message_content(message: Any) -> str | list[dict[str, Any]] | None:
    content = _message_value(message, "content")
    if isinstance(content, list):
        return content
    if content is not None:
        return str(content)
    contents = _message_value(message, "contents")
    if isinstance(contents, list):
        return contents
    if contents is not None:
        return str(contents)
    return None


class LLMClient:
    def __init__(
        self,
        provider: str,
        model: str,
        api_key: str,
        base_url: str | None = None,
        **kwargs: Any,
    ) -> None:
        self.provider = provider.upper()
        self.model = model
        self.api_key = api_key
        self.base_url = base_url
        self.kwargs = kwargs

        self._company_id: str | None = kwargs.get("company_id")
        self._key_id: str | None = kwargs.get("key_id")
        self._agent_id: str | None = kwargs.get("agent_id")

        if self.provider == "OLLAMA":
            raw_url = (base_url or "http://localhost:11434").rstrip("/")
            self.base_url = raw_url if raw_url.endswith("/v1") else f"{raw_url}/v1"
        elif self.provider == "ANTHROPIC":
            self.base_url = (base_url or "https://api.anthropic.com").rstrip("/")
        elif self.provider in OPENAI_COMPAT_PROVIDERS:
            self.base_url = base_url or OPENAI_COMPAT_PROVIDERS[self.provider]

    # ------------------------------------------------------------------
    # Fallback logging (same INSERT SQL as ProviderAdapter)
    # ------------------------------------------------------------------
    async def _write_provider_log(
        self,
        *,
        action: str,
        status: str,
        latency_ms: int | None,
        metadata: dict | None,
    ) -> None:
        try:
            from src.db.session import async_session as _async_session
            from sqlalchemy import text

            if _async_session is None:
                return

            provider_name = self.provider
            if not provider_name:
                return

            log_id = "apl_" + uuid.uuid4().hex[:22]

            async with _async_session() as db:
                await db.execute(
                    text("""
                        INSERT INTO public.ai_provider_logs
                            (id, provider, "keyId", "companyId", action, status, "latencyMs", model, metadata, "createdAt")
                        VALUES
                            (:id, :provider, :key_id, :company_id, :action, :status, :latency_ms, :model, CAST(:metadata AS jsonb), NOW())
                    """),
                    {
                        "id": log_id,
                        "provider": provider_name,
                        "key_id": self._key_id,
                        "company_id": self._company_id,
                        "action": action,
                        "status": status,
                        "latency_ms": latency_ms,
                        "model": self.model,
                        "metadata": json.dumps(metadata) if metadata else "{}",
                    },
                )
                await db.commit()
        except Exception as _log_exc:
            logger.warning("provider_log_write_failed", error=str(_log_exc))

    # ------------------------------------------------------------------
    # Main generation method
    # ------------------------------------------------------------------
    async def generate(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        **options: Any,
    ) -> ProviderResponse:
        _t0 = time.monotonic()
        _otel_span = None
        _otel_cm = None
        try:
            from opentelemetry import trace as _otel_trace
            _tracer = _otel_trace.get_tracer("maxp.ai.llm")
            _otel_cm = _tracer.start_as_current_span("gen_ai.chat")
            _otel_span = _otel_cm.__enter__()
            _otel_span.set_attribute("gen_ai.system", str(self.provider or "unknown").lower())
            _otel_span.set_attribute("gen_ai.request.model", str(self.model or ""))
            if self._company_id:
                _otel_span.set_attribute("maxp.company_id", str(self._company_id))
        except Exception:
            _otel_span = None
            _otel_cm = None
        try:
            settings = get_settings()
            parser = None
            parser_key = None
            if settings.use_tool_parser:
                parser = get_parser(self.model, self.provider)
                parser_key = parser.model_key()
                logger.info(
                    "tool_parser.active",
                    parser=parser_key,
                    model=self.model,
                    provider=self.provider,
                    has_tools=tools is not None,
                )

                if is_disabled(parser_key, self.provider):
                    logger.warning("tool_parser.skipped_auto_disabled", parser=parser_key)
                    parser = None

            # Template / input validation
            if parser and tools:
                err = parser.validate_tools(tools)
                if err:
                    PARSER_TEMPLATE_VALIDATION_ERROR.labels(
                        parser=parser_key, reason=err,
                    ).inc()
                    logger.error("tool_parser.template_validation_error", error=err)
                    raise ValueError(err)

            if self.provider == "GOOGLE":
                response = await self._generate_google(messages, tools, options, parser=parser)
            elif self.provider == "ANTHROPIC":
                response = await self._generate_anthropic(messages, tools, options)
            else:
                response = await self._generate_openai_compat(messages, tools, options)

            # Parse + metrics + output validation
            if parser:
                tool_names = tool_names_set(tools)
                if response.tool_calls:
                    PARSER_PARSE_ATTEMPTS.labels(parser=parser_key, provider=self.provider).inc()
                    PARSER_PARSE_SUCCESS.labels(parser=parser_key, provider=self.provider).inc()
                    record_success(parser_key, self.provider)
                    err = parser.validate_output(response.tool_calls, tool_names)
                    if err:
                        PARSER_OUTPUT_VALIDATION_ERROR.labels(
                            parser=parser_key, reason=err,
                        ).inc()
                        logger.warning("tool_parser.output_validation_error", error=err)

                # A/B comparison: recover text-encoded tool calls; never penalize normal text replies
                if settings.log_parser_a_b_comparison and response.text:
                    parsed = parser.parse_calls(response.text)
                    if parsed and not response.tool_calls:
                        response.tool_calls = self._normalize_parsed_tool_calls(parsed)
                        PARSER_PARSE_ATTEMPTS.labels(parser=parser_key, provider=self.provider).inc()
                        PARSER_PARSE_SUCCESS.labels(parser=parser_key, provider=self.provider).inc()
                        record_success(parser_key, self.provider)
                        logger.info(
                            "tool_parser.recovered_calls",
                            parser=parser_key,
                            count=len(parsed),
                        )
                    elif not parsed and not response.tool_calls and tools:
                        # Only record parse failure when response actually attempted raw tool markup
                        if any(tok in response.text for tok in ("<|tool_call>", "<｜DSML｜", "CALL_TOOL:")):
                            PARSER_PARSE_FAILURE.labels(parser=parser_key, provider=self.provider).inc()
                            record_failure(parser_key, self.provider)
                    elif response.tool_calls and not parsed:
                        logger.info(
                            "tool_parser.api_returned_calls",
                            parser=parser_key,
                            count=len(response.tool_calls),
                        )
                    elif parsed and response.tool_calls:
                        PARSER_AB_MISMATCH.labels(parser=parser_key, provider=self.provider).inc()
                        logger.warning(
                            "tool_parser.ab_mismatch",
                            parser=parser_key,
                            api_calls=len(response.tool_calls),
                            parser_calls=len(parsed),
                        )

            if self._key_id:
                await self._record_key_success(response, int((time.monotonic() - _t0) * 1000))

            # Record live Prometheus LLM metrics
            try:
                from src.observability.metrics import LLM_CALLS_TOTAL, LLM_TOKEN_USAGE
                LLM_CALLS_TOTAL.labels(provider=self.provider, model=self.model, status="success").inc()
                _u = response.usage or {}
                _in_t = int(_u.get("prompt_tokens") or _u.get("input_tokens") or 0)
                _out_t = int(_u.get("completion_tokens") or _u.get("output_tokens") or 0)
                if _in_t:
                    LLM_TOKEN_USAGE.labels(provider=self.provider, model=self.model, type="input").inc(_in_t)
                if _out_t:
                    LLM_TOKEN_USAGE.labels(provider=self.provider, model=self.model, type="output").inc(_out_t)
                if _otel_span is not None:
                    _otel_span.set_attribute("gen_ai.usage.input_tokens", _in_t)
                    _otel_span.set_attribute("gen_ai.usage.output_tokens", _out_t)
            except Exception:
                pass

            _latency_ms = int((time.monotonic() - _t0) * 1000)
            meta: dict = {"parser": parser_key}
            if response.usage:
                meta["tokens"] = response.usage
                if response.usage.get("prompt_cache_hit_tokens"):
                    meta["cache_hit_tokens"] = response.usage["prompt_cache_hit_tokens"]
                    meta["cache_hit_ratio"] = response.usage.get("cache_hit_ratio", 0.0)
                    logger.info(
                        "llm_cache_hit",
                        provider=self.provider,
                        model=self.model,
                        prompt_tokens=response.usage.get("prompt_tokens", 0),
                        cached_tokens=response.usage["prompt_cache_hit_tokens"],
                        hit_ratio=response.usage.get("cache_hit_ratio", 0.0),
                    )
            if response.text:
                from src.observability.pii import redact_pii_deep
                meta["response"] = str(redact_pii_deep(response.text[:5000]))
            await self._write_provider_log(
                action="generation_success",
                status="success",
                latency_ms=_latency_ms,
                metadata=meta,
            )
            return response
        except Exception as exc:
            _latency_ms = int((time.monotonic() - _t0) * 1000)
            try:
                from src.observability.metrics import LLM_CALLS_TOTAL
                LLM_CALLS_TOTAL.labels(provider=self.provider, model=self.model, status="error").inc()
            except Exception:
                pass
            if _otel_span is not None:
                try:
                    _otel_span.record_exception(exc)
                except Exception:
                    pass
            try:
                import sentry_sdk
                sentry_sdk.capture_exception(exc)
            except Exception:
                pass
            if self._key_id:
                await self._record_key_failure(exc, _latency_ms)
            logger.error("generation_failed_details", error=str(exc), exc_info=True)
            await self._write_provider_log(
                action="generation_failed",
                status="failed",
                latency_ms=_latency_ms,
                metadata={"error": str(exc)[:300]},
            )
            raise
        finally:
            if _otel_cm is not None:
                try:
                    _otel_cm.__exit__(None, None, None)
                except Exception:
                    pass

    # ------------------------------------------------------------------
    # OpenAI-compatible providers
    # ------------------------------------------------------------------
    def _normalize_openai_messages(
        self,
        messages: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        vision_ok = supports_vision(self.model, self.provider)
        normalized = []
        for msg in messages:
            m: dict[str, Any] = {"role": _message_value(msg, "role", "user") or "user"}
            content = _message_content(msg)
            if not vision_ok:
                content = _strip_image_content(content)
            if content is not None:
                m["content"] = content
            tool_calls = _message_value(msg, "tool_calls")
            if tool_calls:
                sanitized_tool_calls = []
                for tc in tool_calls:
                    if isinstance(tc, dict):
                        func = tc.get("function") or {}
                        args = func.get("arguments", "{}")
                        if isinstance(args, dict):
                            args = json.dumps(args, ensure_ascii=False)
                        sanitized_tool_calls.append({
                            "id": tc.get("id") or f"call_{uuid.uuid4().hex[:8]}",
                            "type": tc.get("type", "function"),
                            "function": {
                                "name": func.get("name"),
                                "arguments": args,
                            }
                        })
                    else:
                        sanitized_tool_calls.append(tc)
                m["tool_calls"] = sanitized_tool_calls
            tool_call_id = _message_value(msg, "tool_call_id")
            if tool_call_id:
                m["tool_call_id"] = tool_call_id
            # reasoning_content is a DeepSeek-specific extension (including DeepSeek
            # served via OpenCode) — other providers (Groq/OpenAI) reject unknown fields.
            reasoning_content = _message_value(msg, "reasoning_content") or _message_value(msg, "reasoning")
            _is_deepseek_target = (
                (self.provider or "").upper().startswith("DEEPSEEK")
                or "deepseek" in (self.model or "").lower()
            )
            if reasoning_content and _is_deepseek_target:
                m["reasoning_content"] = reasoning_content
            normalized.append(m)
        return normalized

    def _sanitize_tools(self, tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
        seen: dict[str, str] = {}
        sanitized = []
        for tool in tools:
            t = ToolDefinition.from_dict(tool)
            if not t.name:
                continue
            safe = ToolDefinition.sanitize_name(t.name, seen)
            params = t.parameters
            params.setdefault("type", "object")
            tool_def = {
                "type": "function",
                "function": {
                    "name": safe,
                    "description": t.description,
                    "parameters": params,
                },
            }
            if self.provider in ("DEEPSEEK", "OPENAI", "OPENCODE") or "deepseek" in (self.model or "").lower():
                params.setdefault("additionalProperties", False)
                tool_def["function"]["strict"] = True
            elif self.provider == "OLLAMA":
                tool_def["function"].pop("strict", None)
            else:
                tool_def["function"]["strict"] = True
            sanitized.append(tool_def)
        return sanitized

    def _opencode_extra_headers(self) -> dict[str, str]:
        if self.provider == "OPENCODE" or (self.base_url and "opencode.ai" in self.base_url):
            return {
                "x-opencode-session": f"maxp_{self._company_id or 'central'}",
                "x-opencode-request": f"req_{uuid.uuid4().hex[:16]}",
            }
        return {}

    def _build_openai_client(self):
        import httpx
        import openai

        extra_headers = self._opencode_extra_headers()
        http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(60.0, connect=10.0),
            follow_redirects=False,
        )
        return openai.AsyncOpenAI(
            base_url=self.base_url,
            api_key=self.api_key,
            timeout=httpx.Timeout(60.0, connect=10.0),
            http_client=http_client,
            default_headers=extra_headers or None,
        )

    def _get_pooled_openai_client(self):
        import httpx
        import openai

        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return self._build_openai_client()

        key_digest = hashlib.sha256((self.api_key or "").encode("utf-8")).hexdigest()[:16]
        pool_key = (id(openai.AsyncOpenAI), self.base_url or "", key_digest)
        loop_pool = _OPENAI_CLIENT_POOL.setdefault(loop, OrderedDict())
        client = loop_pool.get(pool_key)
        if client is not None:
            loop_pool.move_to_end(pool_key)
            return client

        http_client = httpx.AsyncClient(
            timeout=httpx.Timeout(60.0, connect=10.0),
            follow_redirects=False,
        )
        client = openai.AsyncOpenAI(
            base_url=self.base_url,
            api_key=self.api_key,
            timeout=httpx.Timeout(60.0, connect=10.0),
            http_client=http_client,
        )
        loop_pool[pool_key] = client
        if len(loop_pool) > 64:
            _, evicted = loop_pool.popitem(last=False)
            if hasattr(evicted, "close"):
                try:
                    task = loop.create_task(evicted.close())
                    task.add_done_callback(lambda t: t.exception() if not t.cancelled() else None)
                except Exception:
                    pass
        return client

    async def _record_key_success(self, response: ProviderResponse, latency_ms: int) -> None:
        if not self._key_id:
            return
        try:
            from src.llm.model_manager import model_manager
            await model_manager.record_success(
                self._key_id,
                response.usage or {},
                response_time_ms=latency_ms,
            )
        except Exception as rec_exc:
            logger.warning("model_manager_record_success_failed", key_id=self._key_id, error=str(rec_exc)[:120])
        try:
            from src.llm.key_usage_tracker import record_key_usage_to_db
            await record_key_usage_to_db(
                key_id=self._key_id,
                provider=self.provider,
                model=response.model or self.model,
                usage=response.usage,
                latency_ms=latency_ms,
                company_id=self._company_id,
                agent_id=self._agent_id,
            )
        except Exception as usage_exc:
            logger.warning("key_usage_tracker_failed", key_id=self._key_id, error=str(usage_exc)[:120])

    async def _record_key_failure(self, exc: Exception, latency_ms: int = 0) -> None:
        if not self._key_id:
            return
        try:
            from src.llm.key_usage_tracker import (
                parse_provider_rate_limit,
                record_key_failure_to_db,
                record_key_rate_limit_to_db,
            )
            from src.llm.model_manager import model_manager

            rl_info = parse_provider_rate_limit(exc)
            err_str = str(exc)
            if rl_info:
                err_code = str(rl_info["status_code"])
                await model_manager.record_failure(
                    self._key_id,
                    err_code,
                    retry_after_ms=int(rl_info["retry_after_s"]) * 1000,
                )
                await record_key_rate_limit_to_db(
                    key_id=self._key_id,
                    provider=self.provider,
                    info=rl_info,
                )
            else:
                low = err_str.lower()
                status_code = getattr(exc, "status_code", None)
                if status_code is None and getattr(exc, "response", None) is not None:
                    status_code = getattr(exc.response, "status_code", None)
                is_client_schema_error = (
                    status_code == 400
                    or "400 invalid_argument" in low
                    or "400 bad request" in low
                    or "invalid_argument" in low
                )
                if is_client_schema_error:
                    err_code = "400"
                else:
                    if "402" in err_str or "insufficient balance" in low or "payment required" in low:
                        err_code = "402"
                    elif (
                        status_code == 403
                        or "403" in err_str
                        or "permission_error" in low
                        or "subscription has ended" in low
                    ):
                        err_code = "403"
                    elif (
                        "429" in err_str
                        or "rate limit" in low
                        or "rate_limit" in low
                        or "ratelimit" in low
                        or "resource_exhausted" in low
                        or "too many requests" in low
                    ):
                        err_code = "429"
                    elif "401" in err_str or "unauthorized" in low or "invalid api key" in low:
                        err_code = "401"
                    elif "timeout" in low:
                        err_code = "timeout"
                    else:
                        err_code = "5xx"
                    await model_manager.record_failure(self._key_id, err_code)

            await record_key_failure_to_db(
                key_id=self._key_id,
                provider=self.provider,
                model=self.model,
                error_code=err_code,
                latency_ms=latency_ms,
                company_id=self._company_id,
                agent_id=self._agent_id,
            )
        except Exception as fail_exc:
            logger.warning("key_failure_tracking_failed", key_id=self._key_id, error=str(fail_exc)[:120])

    async def _generate_openai_compat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        options: dict[str, Any],
    ) -> ProviderResponse:
        import httpx
        import openai

        opts = dict(options)
        if isinstance(opts.get("options"), dict):
            nested = opts.pop("options")
            opts.update(nested)

        client = self._get_pooled_openai_client()
        per_call_headers = self._opencode_extra_headers()

        body_messages = self._normalize_openai_messages(messages)
        openai_tools = self._sanitize_tools(tools) if tools else None

        extra_params: dict[str, Any] = {}

        output_schema = opts.get("output_schema")
        if output_schema is not None:
            extra_params["response_format"] = self._build_response_format(output_schema)

        tool_choice = opts.get("tool_choice")
        model_lower_for_tools = (self.model or "").lower()
        is_deepseek_v4_family = any(
            tok in model_lower_for_tools
            for tok in ("deepseek-flash", "deepseek-v4", "deepseek-v4.1")
        )
        if openai_tools:
            extra_params["tools"] = openai_tools
            if self.provider == "DEEPSEEK":
                default_parallel = is_deepseek_v4_family
                extra_params["parallel_tool_calls"] = bool(
                    opts.get("parallel_tool_calls", default_parallel)
                )
                if tool_choice is not None:
                    extra_params["tool_choice"] = tool_choice
            else:
                if "parallel_tool_calls" in opts:
                    extra_params["parallel_tool_calls"] = bool(opts["parallel_tool_calls"])
                elif (self.provider or "").upper() == "OPENCODE" and is_deepseek_v4_family:
                    extra_params["parallel_tool_calls"] = True
                extra_params["tool_choice"] = tool_choice if tool_choice is not None else "auto"

        reasoning_effort = opts.get("reasoning_effort")
        if reasoning_effort is not None:
            r_str = str(reasoning_effort).lower()
            prov_upper = (self.provider or "").upper()
            model_lower = (self.model or "").lower()
            is_deepseek = (
                prov_upper == "DEEPSEEK"
                or (self.base_url and "api.deepseek.com" in self.base_url)
                or "deepseek" in model_lower
            )
            supports_reasoning_effort = (
                prov_upper in ("OPENAI", "OPENROUTER", "DEEPSEEK")
                or (prov_upper == "OPENCODE" and is_deepseek)
                or any(tok in model_lower for tok in ("o1", "o3", "o4", "gpt-5", "gpt-oss", "qwq", "r1", "reasoner", "thinking", "deepseek-v4", "deepseek-flash"))
            )
            if supports_reasoning_effort:
                extra_params["reasoning_effort"] = r_str
            # Configure thinking payload for DeepSeek models and OpenAI-compatible gateways
            if is_deepseek:
                if "extra_body" not in extra_params:
                    extra_params["extra_body"] = {}
                if r_str in ("none", "off", "0", "fast", "disabled"):
                    extra_params["extra_body"]["thinking"] = {"type": "disabled"}
                else:
                    budget_map = {
                        "minimal": 1024,
                        "low": 2048,
                        "medium": 4096,
                        "high": 8192,
                        "xhigh": 16384,
                        "max": 32768,
                    }
                    thinking_payload: dict[str, Any] = {"type": "enabled"}
                    if r_str in budget_map:
                        thinking_payload["budget_tokens"] = budget_map[r_str]
                    extra_params["extra_body"]["thinking"] = thinking_payload
        elif opts.get("thinking") is not None:
            extra_params["extra_body"] = {"thinking": opts.get("thinking")}

        target_model = self.model
        if (self.provider or "").upper() == "DEEPSEEK" or (self.base_url and "api.deepseek.com" in self.base_url):
            target_lower = (target_model or "").lower()
            if target_lower in ("deepseek-flash", "deepseek-v4-flash", "deepseek-v4.1-flash", "deepseek-v4"):
                target_model = "deepseek-flash"
            elif target_lower in ("deepseek-v4-pro", "deepseek-pro"):
                target_model = "deepseek-v4-pro"
            elif target_lower in ("deepseek-reasoner", "deepseek-r1"):
                target_model = "deepseek-reasoner"
                if "reasoning_effort" not in extra_params:
                    extra_params["reasoning_effort"] = "high"
            elif target_lower in ("deepseek-chat", "deepseek-v3"):
                target_model = "deepseek-chat"

        logger.debug(
            "openai_compat_request",
            model=target_model,
            message_count=len(body_messages),
            has_tools=bool(extra_params.get("tools")),
            tool_count=len(extra_params.get("tools") or []),
        )

        if per_call_headers:
            extra_params["extra_headers"] = per_call_headers

        request = {
            "model": target_model,
            "messages": body_messages,
            "temperature": opts.get("temperature"),
            "max_tokens": opts.get("max_tokens"),
            "top_p": opts.get("top_p"),
            **extra_params,
        }
        if opts.get("on_text"):
            response = await self._stream_openai_compat(client, request, opts["on_text"])
        else:
            response = await client.chat.completions.create(**request)

        choice = response.choices[0]
        message = choice.message
        text = message.content or ""

        raw_tool_calls = message.tool_calls or []

        if raw_tool_calls:
            logger.info("ollama_raw_tool_calls", raw=[tc.model_dump() if hasattr(tc, "model_dump") else tc for tc in raw_tool_calls])

        # DeepSeek sometimes returns tool calls as DSML text instead of structured JSON
        if not raw_tool_calls and text and (self.provider == "DEEPSEEK" or "deepseek" in self.model.lower() or ("<" in text and "DSML" in text)):
            dsml_calls = get_parser(self.model, self.provider).parse_calls(text)
            if dsml_calls:
                logger.info("dsml_tool_calls_parsed", count=len(dsml_calls))
                raw_tool_calls = dsml_calls
                text = ""

        tool_calls = []
        if raw_tool_calls:
            text = ""
        for tc in raw_tool_calls:
            if isinstance(tc, dict):
                func = tc.get("function", {})
                tool_calls.append({
                    "id": tc.get("id", ""),
                    "type": tc.get("type", "function"),
                    "function": {
                        "name": func.get("name", ""),
                        "arguments": func.get("arguments", "{}"),
                    },
                })
            else:
                tool_calls.append({
                    "id": tc.id,
                    "type": tc.type,
                    "function": {
                        "name": tc.function.name,
                        "arguments": tc.function.arguments,
                    },
                })

        if isinstance(response.usage, dict):
            usage = dict(response.usage)
        elif response.usage is not None and hasattr(response.usage, "model_dump"):
            usage = response.usage.model_dump()
        else:
            usage = None
        if usage and response.usage is not None:
            raw_extra = getattr(response.usage, "model_extra", None) or {}
            if isinstance(raw_extra, dict):
                for extra_k in ("cost", "opencode", "billing_source", "prompt_cache_hit_tokens", "prompt_cache_miss_tokens"):
                    if extra_k in raw_extra and extra_k not in usage:
                        usage[extra_k] = raw_extra[extra_k]
            # Extract DeepSeek / OpenAI prompt caching metrics
            cache_hit = (
                usage.get("prompt_cache_hit_tokens")
                or (usage.get("prompt_tokens_details") or {}).get("cached_tokens")
                or 0
            )
            cache_miss = (
                usage.get("prompt_cache_miss_tokens")
                or (max(0, usage.get("prompt_tokens", 0) - cache_hit) if cache_hit else usage.get("prompt_tokens", 0))
            )
            usage["prompt_cache_hit_tokens"] = cache_hit
            usage["prompt_cache_miss_tokens"] = cache_miss
            if usage.get("prompt_tokens", 0) > 0:
                usage["cache_hit_ratio"] = round(cache_hit / usage["prompt_tokens"], 4)
        finish_reason = choice.finish_reason
        reasoning_content = (
            getattr(message, "reasoning_content", None)
            or (message.get("reasoning_content") if isinstance(message, dict) else None)
        )

        return ProviderResponse(
            text=text,
            tool_calls=tool_calls,
            usage=usage,
            model=response.model or self.model,
            provider=self.provider,
            raw=response.model_dump(),
            finish_reason=finish_reason,
            reasoning_content=reasoning_content,
        )

    async def _stream_openai_compat(self, client: Any, request: dict[str, Any], on_text: Any) -> Any:
        """Send ``request`` as a stream: text goes to ``on_text`` as it arrives.

        Returns the assembled ChatCompletion, so the caller handles tool calls,
        usage and reasoning exactly as it does for a non-streamed response.
        """
        import openai
        from openai.types.chat import ChatCompletion

        try:
            # On a stalled key the SDK silently repeats the call, up to 3 x 60 s. Fail early: the chat
            # pipeline then moves to another key.
            async with asyncio.timeout(_STREAM_START_TIMEOUT_S):
                stream = await client.chat.completions.create(
                    **request, stream=True, stream_options={"include_usage": True}
                )
        except TimeoutError as exc:
            raise TimeoutError(f"LLM timeout: no response in {_STREAM_START_TIMEOUT_S:g}s") from exc
        except (openai.BadRequestError, openai.UnprocessableEntityError) as exc:
            # Not every gateway accepts stream_options or streamed tool calls.
            logger.warning("llm_stream_rejected", provider=self.provider, model=self.model, error=str(exc)[:200])
            return await client.chat.completions.create(**request)

        text: list[str] = []
        reasoning: list[str] = []
        calls: dict[int, dict[str, Any]] = {}
        head: dict[str, Any] = {}
        usage: dict[str, Any] | None = None
        finish_reason = None
        async with stream:
            async for chunk in stream:
                head = head or {"id": chunk.id, "created": chunk.created, "model": chunk.model}
                if chunk.usage is not None:
                    usage = chunk.usage.model_dump()
                    raw_extra = getattr(chunk.usage, "model_extra", None) or {}
                    if isinstance(raw_extra, dict):
                        for extra_k in ("cost", "opencode", "billing_source", "prompt_cache_hit_tokens", "prompt_cache_miss_tokens"):
                            if extra_k in raw_extra and extra_k not in usage:
                                usage[extra_k] = raw_extra[extra_k]
                if not chunk.choices:
                    continue
                choice = chunk.choices[0]
                finish_reason = choice.finish_reason or finish_reason
                delta = choice.delta
                if delta is None:
                    continue
                if getattr(delta, "reasoning_content", None):
                    reasoning.append(delta.reasoning_content)
                if delta.content:
                    text.append(delta.content)
                    on_text(delta.content)
                for part in delta.tool_calls or []:
                    index = part.index if part.index is not None else len(calls)
                    call = calls.setdefault(
                        index, {"id": "", "type": "function", "function": {"name": "", "arguments": ""}}
                    )
                    call["id"] = part.id or call["id"]
                    if part.function:
                        call["function"]["name"] += part.function.name or ""
                        call["function"]["arguments"] += part.function.arguments or ""

        return ChatCompletion.construct(
            **head,
            object="chat.completion",
            usage=usage,
            choices=[
                {
                    "index": 0,
                    "finish_reason": finish_reason,
                    "message": {
                        "role": "assistant",
                        "content": "".join(text),
                        "tool_calls": [calls[i] for i in sorted(calls)] or None,
                        "reasoning_content": "".join(reasoning) or None,
                    },
                }
            ],
        )

    def _build_response_format(self, output_schema: Any) -> dict[str, Any]:
        schema = output_schema
        if hasattr(schema, "model_json_schema"):
            schema = schema.model_json_schema()
        if isinstance(schema, dict) and schema.get("type") == "json_schema" and isinstance(schema.get("json_schema"), dict):
            return schema
        if isinstance(schema, dict) and isinstance(schema.get("json_schema"), dict):
            return {"type": "json_schema", "json_schema": schema["json_schema"]}
        return {
            "type": "json_schema",
            "json_schema": {
                "name": _openai_schema_name(schema.get("title") if isinstance(schema, dict) else None),
                "strict": True,
                "schema": schema,
            },
        }

    # ------------------------------------------------------------------
    # Google provider
    # ------------------------------------------------------------------
    def _gemini_contents(
        self,
        messages: list[dict[str, Any]],
    ) -> tuple[str | None, list[dict[str, Any]]]:
        from src.context.multimodal import data_url_to_inline_data

        system_parts: list[str] = []
        contents: list[dict[str, Any]] = []
        tool_call_names: dict[str, str] = {}
        for msg in messages:
            role = str(_message_value(msg, "role", "") or "")
            content = _message_content(msg)
            if role == "system":
                if content:
                    system_parts.append(str(content))
                continue
            if role == "user":
                parts = self._gemini_user_parts(content, data_url_to_inline_data)
                contents.append({"role": "user", "parts": parts})
            elif role == "assistant" or role == "model":
                parts: list[dict[str, Any]] = []
                if content:
                    parts.append({"text": str(content)})
                tool_calls = _message_value(msg, "tool_calls", []) or []
                for tc in tool_calls:
                    func = _message_value(tc, "function", {}) or {}
                    tc_name = _message_value(func, "name", "") or ""
                    tc_id = _message_value(tc, "id", "") or ""
                    if tc_id:
                        tool_call_names[str(tc_id)] = str(tc_name)
                    raw_args = _message_value(func, "arguments", {}) or {}
                    if isinstance(raw_args, str):
                        try:
                            parsed_args = json.loads(raw_args)
                            raw_args = parsed_args if isinstance(parsed_args, dict) else {}
                        except Exception:
                            raw_args = {}
                    parts.append({
                        "functionCall": {
                            "name": tc_name,
                            "args": raw_args,
                        },
                    })
                contents.append({"role": "model", "parts": parts})
            elif role == "tool":
                tc_content = str(content) if content else ""
                tc_call_id = str(_message_value(msg, "tool_call_id", "") or "")
                tc_fn_name = (
                    str(_message_value(msg, "name", "") or "")
                    or tool_call_names.get(tc_call_id, "")
                    or "tool"
                )
                contents.append({
                    "role": "function",
                    "parts": [{"functionResponse": {"name": tc_fn_name, "response": {"result": tc_content}}}],
                })
        system_text = "\n".join(system_parts) if system_parts else None
        return system_text, contents

    def _gemini_user_parts(
        self,
        content: str | list[dict[str, Any]] | None,
        data_url_fn: Any,
    ) -> list[dict[str, Any]]:
        if not isinstance(content, list):
            text = str(content) if content else ""
            return [{"text": text}] if text else []
        parts: list[dict[str, Any]] = []
        for item in content:
            if not isinstance(item, dict):
                parts.append({"text": str(item)})
                continue
            item_type = item.get("type")
            if item_type == "text":
                text = str(item.get("text") or "")
                if text:
                    parts.append({"text": text})
                continue
            if item_type != "image_url":
                continue
            image = item.get("image_url") or {}
            url = str(image.get("url") or "") if isinstance(image, dict) else str(image) if isinstance(image, str) else ""
            if not url:
                continue
            inline = data_url_fn(url) if callable(data_url_fn) else None
            if inline:
                mime_type, data = inline
                parts.append({"inlineData": {"mimeType": mime_type, "data": data}})
            elif url.startswith(("http://", "https://")):
                mime = "image/jpeg"
                lower = url.lower().split("?", 1)[0]
                if lower.endswith(".png"):
                    mime = "image/png"
                elif lower.endswith(".webp"):
                    mime = "image/webp"
                elif lower.endswith(".gif"):
                    mime = "image/gif"
                parts.append({"fileData": {"mimeType": mime, "fileUri": url}})
        return parts

    def _gemini_tools(self, tools: list[dict[str, Any]]) -> list[dict[str, Any]]:
        seen: dict[str, str] = {}
        defs = []
        for tool in tools:
            func = tool.get("function", tool)
            native_name = str(func.get("name") or "").strip()
            if not native_name:
                continue
            provider_name = ToolDefinition.sanitize_name(native_name, seen)
            params = func.get("parameters", func.get("input_schema", {}))
            if hasattr(params, "model_json_schema"):
                params = params.model_json_schema()
            if not isinstance(params, dict):
                params = {"type": "object"}
            params.setdefault("type", "object")
            defs.append({
                "name": provider_name,
                "description": str(func.get("description") or ""),
                "parameters": params,
            })
        return [{"functionDeclarations": defs}]

    def _parse_gemini_response(self, data: dict[str, Any]) -> ProviderResponse:
        text = ""
        tool_calls: list[dict[str, Any]] = []
        reasoning_parts: list[str] = []
        candidates = data.get("candidates", [])
        if candidates:
            content = candidates[0].get("content", {})
            parts = content.get("parts", [])
            for part in parts:
                is_thought = part.get("thought", False)
                if "text" in part and part["text"] is not None:
                    if is_thought:
                        reasoning_parts.append(str(part["text"]))
                    else:
                        text += str(part["text"])
                if "functionCall" in part:
                    fc = part["functionCall"]
                    tool_calls.append({
                        "id": fc.get("name", ""),
                        "type": "function",
                        "function": {
                            "name": fc.get("name", ""),
                            "arguments": fc.get("args", {}),
                        },
                    })
        usage = data.get("usageMetadata")
        if isinstance(usage, dict):
            prompt_tokens = usage.get("promptTokenCount") or usage.get("prompt_tokens") or 0
            cached_tokens = usage.get("cachedContentTokenCount") or usage.get("prompt_cache_hit_tokens") or 0
            if cached_tokens and prompt_tokens:
                usage = {
                    **usage,
                    "prompt_tokens": prompt_tokens,
                    "prompt_cache_hit_tokens": cached_tokens,
                    "cache_hit_ratio": round(cached_tokens / prompt_tokens, 4),
                }
        return ProviderResponse(
            text=text,
            tool_calls=tool_calls,
            reasoning_content="\n".join(reasoning_parts) if reasoning_parts else None,
            usage=usage,
            model=data.get("model", self.model),
            provider="GOOGLE",
            raw=data,
        )

    @staticmethod
    def _normalize_parsed_tool_calls(raw_calls: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Normalize flat parser dicts ({name, arguments}) into OpenAI tool_calls schema."""
        normalized: list[dict[str, Any]] = []
        for tc in raw_calls:
            if isinstance(tc, dict) and isinstance(tc.get("function"), dict):
                normalized.append(tc)
            elif isinstance(tc, dict) and tc.get("name"):
                args = tc.get("arguments") or {}
                normalized.append({
                    "id": str(tc.get("id") or f"parsed_{uuid.uuid4().hex[:8]}"),
                    "type": "function",
                    "function": {
                        "name": str(tc["name"]),
                        "arguments": json.dumps(args, ensure_ascii=False) if isinstance(args, dict) else str(args),
                    },
                })
        return normalized

    async def _generate_google(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        options: dict[str, Any],
        parser: Any = None,
    ) -> ProviderResponse:
        import google.genai as genai
        from google.genai import types

        client = genai.Client(api_key=self.api_key)

        system_instruction, contents = self._gemini_contents(messages)

        is_gemma4_parser = parser is not None and parser.model_key() == "gemma4"

        if is_gemma4_parser and tools:
            rendered = parser.render_tools(tools)
            if rendered:
                system_instruction = (system_instruction + "\n\n" + rendered) if system_instruction else rendered
            gemini_tools = None
        else:
            gemini_tools = self._gemini_tools(tools) if tools else None

        config_kwargs: dict[str, Any] = {}
        if options.get("temperature") is not None:
            config_kwargs["temperature"] = options["temperature"]
        if options.get("max_tokens") is not None:
            config_kwargs["max_output_tokens"] = options["max_tokens"]
        if options.get("top_p") is not None:
            config_kwargs["top_p"] = options["top_p"]
        if options.get("top_k") is not None:
            config_kwargs["top_k"] = options["top_k"]
        tc = options.get("thinking_config")
        if tc is not None:
            config_kwargs["thinking_config"] = types.ThinkingConfig(**tc) if isinstance(tc, dict) else tc
        elif "gemini-2" in self.model.lower():
            config_kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0)
        cached_content = options.get("cached_content")
        if cached_content and not is_gemma4_parser:
            config_kwargs["cached_content"] = cached_content
        else:
            if system_instruction:
                config_kwargs["system_instruction"] = system_instruction
            if gemini_tools:
                config_kwargs["tools"] = genai_tools_from_dicts(gemini_tools)

        output_schema = options.get("output_schema")
        if output_schema is not None:
            config_kwargs["response_mime_type"] = "application/json"
            schema_dict = output_schema
            if hasattr(schema_dict, "model_json_schema"):
                schema_dict = schema_dict.model_json_schema()
            if isinstance(schema_dict, dict):
                inner = schema_dict.get("json_schema", {}).get("schema") if schema_dict.get("type") == "json_schema" else schema_dict
                config_kwargs["response_schema"] = _gemini_clean_schema(inner or schema_dict)

        config = types.GenerateContentConfig(**config_kwargs)

        async def _call_google(cfg: Any) -> Any:
            import asyncio
            return await asyncio.to_thread(
                client.models.generate_content,
                model=self.model,
                contents=contents,
                config=cfg,
            )

        try:
            response = await _call_google(config)
        except Exception as exc:
            if not (cached_content and not is_gemma4_parser):
                raise
            logger.warning("gemini_cached_content_fallback", cached_content=cached_content, error=str(exc))
            try:
                from src.services.prompt_cache_service import prompt_cache_service

                prompt_cache_service.invalidate_by_name(str(cached_content))
            except Exception:
                pass
            fallback_kwargs = dict(config_kwargs)
            fallback_kwargs.pop("cached_content", None)
            if system_instruction:
                fallback_kwargs["system_instruction"] = system_instruction
            if gemini_tools:
                fallback_kwargs["tools"] = genai_tools_from_dicts(gemini_tools)
            response = await _call_google(types.GenerateContentConfig(**fallback_kwargs))

        raw = response.model_dump() if hasattr(response, "model_dump") else {}
        result = self._parse_gemini_response(raw)

        if is_gemma4_parser and not result.tool_calls and result.text:
            tool_calls = parser.parse_calls(result.text)
            if tool_calls:
                result.tool_calls = self._normalize_parsed_tool_calls(tool_calls)
                result.text = ""

        return result

    async def _generate_anthropic(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None,
        options: dict[str, Any],
    ) -> ProviderResponse:
        """Native Anthropic Messages API (/v1/messages) with prompt caching & tool use."""
        opts = dict(options)
        if "options" in opts and isinstance(opts["options"], dict):
            opts.update(opts.pop("options"))

        system_blocks: list[dict[str, Any]] = []
        anth_messages: list[dict[str, Any]] = []
        for msg in messages:
            role = str(_message_value(msg, "role", "") or "")
            content = _message_content(msg)
            if role == "system":
                if content:
                    system_blocks.append({
                        "type": "text",
                        "text": str(content),
                        "cache_control": {"type": "ephemeral"},
                    })
                continue
            if role == "tool":
                tc_id = str(_message_value(msg, "tool_call_id", "") or "tool_call")
                anth_messages.append({
                    "role": "user",
                    "content": [{
                        "type": "tool_result",
                        "tool_use_id": tc_id,
                        "content": str(content or ""),
                    }],
                })
                continue
            if role == "assistant":
                blocks: list[dict[str, Any]] = []
                if content:
                    blocks.append({"type": "text", "text": str(content)})
                for tc in (_message_value(msg, "tool_calls", []) or []):
                    fn = _message_value(tc, "function", {}) or {}
                    raw_args = _message_value(fn, "arguments", {}) or {}
                    if isinstance(raw_args, str):
                        try:
                            raw_args = json.loads(raw_args)
                        except Exception:
                            raw_args = {}
                    blocks.append({
                        "type": "tool_use",
                        "id": str(_message_value(tc, "id", "") or f"toolu_{uuid.uuid4().hex[:8]}"),
                        "name": str(_message_value(fn, "name", "") or ""),
                        "input": raw_args if isinstance(raw_args, dict) else {},
                    })
                anth_messages.append({"role": "assistant", "content": blocks or [{"type": "text", "text": ""}]})
                continue
            anth_messages.append({"role": "user", "content": str(content or "")})

        payload: dict[str, Any] = {
            "model": self.model,
            "max_tokens": int(opts.get("max_tokens") or 2048),
            "messages": anth_messages,
        }
        if system_blocks:
            payload["system"] = system_blocks
        if opts.get("temperature") is not None:
            payload["temperature"] = opts["temperature"]
        if tools:
            anth_tools = []
            for t in tools:
                fn = t.get("function", t) if isinstance(t, dict) else {}
                name = str(fn.get("name") or "").strip()
                if not name:
                    continue
                schema = fn.get("parameters", fn.get("input_schema", {"type": "object", "properties": {}}))
                if hasattr(schema, "model_json_schema"):
                    schema = schema.model_json_schema()
                anth_tools.append({
                    "name": name,
                    "description": str(fn.get("description") or ""),
                    "input_schema": schema if isinstance(schema, dict) else {"type": "object", "properties": {}},
                })
            if anth_tools:
                anth_tools[-1]["cache_control"] = {"type": "ephemeral"}
                payload["tools"] = anth_tools

        import httpx

        endpoint = f"{(self.base_url or 'https://api.anthropic.com').rstrip('/')}/v1/messages"
        if endpoint.endswith("/v1/v1/messages"):
            endpoint = endpoint.replace("/v1/v1/messages", "/v1/messages")

        async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as hc:
            resp = await hc.post(
                endpoint,
                headers={
                    "x-api-key": self.api_key or "",
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()

        text_parts: list[str] = []
        tool_calls: list[dict[str, Any]] = []
        for block in data.get("content", []) or []:
            btype = block.get("type")
            if btype == "text":
                text_parts.append(str(block.get("text") or ""))
            elif btype == "tool_use":
                tool_calls.append({
                    "id": str(block.get("id") or f"toolu_{uuid.uuid4().hex[:8]}"),
                    "type": "function",
                    "function": {
                        "name": str(block.get("name") or ""),
                        "arguments": json.dumps(block.get("input") or {}, ensure_ascii=False),
                    },
                })
        raw_usage = data.get("usage") or {}
        in_tok = int(raw_usage.get("input_tokens") or 0)
        out_tok = int(raw_usage.get("output_tokens") or 0)
        cache_hit = int(raw_usage.get("cache_read_input_tokens") or 0)
        usage = {
            "prompt_tokens": in_tok,
            "completion_tokens": out_tok,
            "total_tokens": in_tok + out_tok,
            "prompt_cache_hit_tokens": cache_hit,
            "cache_hit_ratio": round(cache_hit / max(in_tok + cache_hit, 1), 4) if cache_hit else 0.0,
        }
        return ProviderResponse(
            text="".join(text_parts),
            tool_calls=tool_calls,
            usage=usage,
            model=str(data.get("model") or self.model),
            provider="ANTHROPIC",
            finish_reason=data.get("stop_reason"),
            raw=data,
        )

    async def generate_stream(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        **options: Any,
    ):
        """Yield incremental text deltas and a final ProviderResponse event.

        Yields dicts:
          {"type": "text_delta", "delta": str}
          {"type": "done", "response": ProviderResponse}
        """
        if self.provider not in ("GOOGLE", "ANTHROPIC"):
            import openai

            _t0 = time.monotonic()
            opts = dict(options)
            client = self._get_pooled_openai_client()
            per_call_headers = self._opencode_extra_headers()
            body_messages = self._normalize_openai_messages(messages)
            openai_tools = self._sanitize_tools(tools) if tools else None
            extra: dict[str, Any] = {"stream": True}
            if per_call_headers:
                extra["extra_headers"] = per_call_headers
            if (self.provider or "").upper() in ("OPENCODE", "OPENAI", "DEEPSEEK", "OPENROUTER"):
                extra["stream_options"] = {"include_usage": True}
            if openai_tools:
                extra["tools"] = openai_tools
            target_model = self.model
            if (self.provider or "").upper() == "DEEPSEEK" and (target_model or "").lower() in (
                "deepseek-flash", "deepseek-v4-flash", "deepseek-v4.1-flash", "deepseek-v4"
            ):
                target_model = "deepseek-flash"
            text_chunks: list[str] = []
            tc_acc: dict[int, dict[str, Any]] = {}
            finish_reason = None
            stream_usage: dict[str, Any] | None = None

            async def _open_stream(call_extra: dict[str, Any]) -> Any:
                try:
                    async with asyncio.timeout(_STREAM_START_TIMEOUT_S):
                        return await client.chat.completions.create(
                            model=target_model,
                            messages=body_messages,
                            temperature=opts.get("temperature"),
                            max_tokens=opts.get("max_tokens"),
                            **call_extra,
                        )
                except TimeoutError as exc:
                    raise TimeoutError(
                        f"LLM timeout: no response in {_STREAM_START_TIMEOUT_S:g}s"
                    ) from exc

            try:
                try:
                    stream = await _open_stream(extra)
                except (openai.BadRequestError, openai.UnprocessableEntityError) as exc:
                    if not extra.get("stream_options"):
                        raise
                    logger.warning(
                        "llm_generate_stream_retry_without_stream_options",
                        provider=self.provider,
                        model=target_model,
                        error=str(exc)[:200],
                    )
                    retry_extra = {k: v for k, v in extra.items() if k != "stream_options"}
                    stream = await _open_stream(retry_extra)

                async with AsyncExitStack() as stack:
                    if callable(getattr(stream, "__aenter__", None)) and callable(
                        getattr(stream, "__aexit__", None)
                    ):
                        stream = await stack.enter_async_context(stream)
                    elif callable(getattr(stream, "close", None)):
                        async def _close_stream(s: Any = stream) -> None:
                            res = s.close()
                            if inspect.isawaitable(res):
                                await res

                        stack.push_async_callback(_close_stream)
                    elif callable(getattr(stream, "aclose", None)):
                        stack.push_async_callback(stream.aclose)

                    async for chunk in stream:
                        raw_usage = getattr(chunk, "usage", None)
                        if raw_usage is not None:
                            if isinstance(raw_usage, dict):
                                stream_usage = dict(raw_usage)
                            elif hasattr(raw_usage, "model_dump") and callable(raw_usage.model_dump):
                                dumped = raw_usage.model_dump()
                                stream_usage = dict(dumped) if isinstance(dumped, dict) else None
                            if isinstance(stream_usage, dict):
                                raw_extra = getattr(raw_usage, "model_extra", None) or {}
                                if isinstance(raw_extra, dict):
                                    for extra_k in (
                                        "cost",
                                        "opencode",
                                        "billing_source",
                                        "prompt_cache_hit_tokens",
                                        "prompt_cache_miss_tokens",
                                    ):
                                        if extra_k in raw_extra and extra_k not in stream_usage:
                                            stream_usage[extra_k] = raw_extra[extra_k]
                        if not getattr(chunk, "choices", None):
                            continue
                        choice = chunk.choices[0]
                        if getattr(choice, "finish_reason", None):
                            finish_reason = choice.finish_reason
                        delta = getattr(choice, "delta", None)
                        if delta is None:
                            continue
                        if getattr(delta, "content", None):
                            text_chunks.append(delta.content)
                            yield {"type": "text_delta", "delta": delta.content}
                        for tc_delta in (getattr(delta, "tool_calls", None) or []):
                            idx = getattr(tc_delta, "index", 0) or 0
                            slot = tc_acc.setdefault(idx, {"id": "", "type": "function", "function": {"name": "", "arguments": ""}})
                            if getattr(tc_delta, "id", None):
                                slot["id"] = tc_delta.id
                            fn_d = getattr(tc_delta, "function", None)
                            if fn_d:
                                if getattr(fn_d, "name", None):
                                    slot["function"]["name"] += fn_d.name
                                if getattr(fn_d, "arguments", None):
                                    slot["function"]["arguments"] += fn_d.arguments
            except Exception as exc:
                await self._record_key_failure(exc, int((time.monotonic() - _t0) * 1000))
                raise
            final_resp = ProviderResponse(
                text="".join(text_chunks),
                tool_calls=[tc_acc[i] for i in sorted(tc_acc)],
                usage=stream_usage,
                model=target_model,
                provider=self.provider,
                finish_reason=finish_reason,
            )
            await self._record_key_success(final_resp, int((time.monotonic() - _t0) * 1000))
            yield {"type": "done", "response": final_resp}
            return

        # Fallback for providers without native chunk streaming implemented above
        resp = await self.generate(messages, tools=tools, **options)
        if resp.text:
            yield {"type": "text_delta", "delta": resp.text}
        yield {"type": "done", "response": resp}


def genai_tools_from_dicts(tool_list: list[dict[str, Any]]) -> list[Any]:
    from google.genai import types

    result = []
    for td in tool_list:
        fds = td.get("functionDeclarations", [])
        gemini_fds = []
        for fd in fds:
            gemini_fds.append(
                types.FunctionDeclaration(
                    name=fd["name"],
                    description=fd.get("description", ""),
                    parameters=_dict_to_schema(fd.get("parameters", {"type": "object"})),
                )
            )
        result.append(types.Tool(function_declarations=gemini_fds))
    return result


def _clean_schema_for_genai(raw_schema: dict[str, Any]) -> dict[str, Any]:
    import copy

    schema = copy.deepcopy(raw_schema)
    defs = schema.pop("$defs", {}) or schema.pop("definitions", {})
    allowed_keys = {
        "type",
        "format",
        "description",
        "nullable",
        "enum",
        "items",
        "properties",
        "required",
        "anyOf",
        "any_of",
    }
    valid_formats = {"enum", "date-time", "float", "double", "int32", "int64"}

    def resolve_node(node: Any, seen_refs: frozenset[str] = frozenset()) -> Any:
        if isinstance(node, list):
            return [resolve_node(item, seen_refs) for item in node]
        if not isinstance(node, dict):
            return node

        if "$ref" in node:
            ref_path = str(node["$ref"])
            ref_name = ref_path.split("/")[-1]
            if ref_name in defs and ref_name not in seen_refs:
                merged = copy.deepcopy(defs[ref_name])
                if isinstance(merged, dict):
                    for k, v in node.items():
                        if k != "$ref":
                            merged[k] = v
                return resolve_node(merged, seen_refs | {ref_name})

        if "anyOf" in node:
            any_of = node["anyOf"]
            if isinstance(any_of, list):
                non_null = [item for item in any_of if not (isinstance(item, dict) and item.get("type") == "null")]
                has_null = len(non_null) < len(any_of)
                if len(non_null) == 1:
                    resolved = resolve_node(copy.deepcopy(non_null[0]), seen_refs)
                    if isinstance(resolved, dict):
                        if has_null:
                            resolved["nullable"] = True
                        if "description" in node and "description" not in resolved:
                            resolved["description"] = node["description"]
                    return resolved
                if non_null:
                    node = dict(node)
                    node["anyOf"] = [resolve_node(item, seen_refs) for item in non_null]
                    if has_null:
                        node["nullable"] = True

        cleaned: dict[str, Any] = {}
        for key, value in node.items():
            if key not in allowed_keys:
                continue
            if key == "type":
                if isinstance(value, list):
                    non_null = [item for item in value if item != "null"]
                    if non_null:
                        cleaned["type"] = non_null[0]
                    if "null" in value:
                        cleaned["nullable"] = True
                elif isinstance(value, str) and value.lower() != "null":
                    cleaned["type"] = value
                continue
            if key == "format":
                if isinstance(value, str) and value in valid_formats:
                    cleaned["format"] = value
                continue
            if key == "properties":
                if isinstance(value, dict):
                    # Property names (e.g. "title", "default", "pattern") are user
                    # parameters — NEVER apply schema keyword filtering to them.
                    cleaned_props = {
                        str(prop_name): resolve_node(prop_schema, seen_refs)
                        for prop_name, prop_schema in value.items()
                        if isinstance(prop_schema, dict)
                    }
                    if cleaned_props:
                        cleaned["properties"] = cleaned_props
                continue
            if key == "required":
                if isinstance(value, list):
                    cleaned["required"] = [str(r) for r in value]
                continue
            if key == "enum":
                if isinstance(value, list) and value:
                    cleaned["enum"] = [str(v) for v in value]
                continue
            cleaned[key] = resolve_node(value, seen_refs)

        # Gemini only allows enum on STRING schemas.
        if "enum" in cleaned:
            schema_type = str(cleaned.get("type") or "").lower()
            if schema_type and schema_type != "string":
                cleaned.pop("enum", None)
            elif not schema_type:
                cleaned["type"] = "string"

        # Ensure required only references properties actually declared on this object.
        if "required" in cleaned:
            props = cleaned.get("properties")
            if isinstance(props, dict) and props:
                filtered_req = [r for r in cleaned["required"] if r in props]
                if filtered_req:
                    cleaned["required"] = filtered_req
                else:
                    cleaned.pop("required", None)
            else:
                cleaned.pop("required", None)

        # Gemini requires array schemas to declare items.
        if str(cleaned.get("type") or "").lower() == "array" and "items" not in cleaned:
            cleaned["items"] = {"type": "string"}

        return cleaned

    cleaned_schema = resolve_node(schema)
    if not isinstance(cleaned_schema, dict):
        cleaned_schema = {"type": "OBJECT"}
    cleaned_schema.setdefault("type", "OBJECT")
    return cleaned_schema


def _dict_to_schema(schema_dict: dict[str, Any]) -> Any:
    from google.genai import types

    cleaned = _clean_schema_for_genai(schema_dict)
    return types.Schema(**cleaned)


def _gemini_clean_schema(schema: dict[str, Any]) -> dict[str, Any]:
    return _clean_schema_for_genai(schema)


if __name__ == "__main__":
    """Self-test: verify init works for all providers.

    Run via the installed package (requires .env / database):
        python -c "from src.llm.client import LLMClient; ..."
    or within the app container.
    """
    import asyncio

    async def _test_init() -> None:
        for provider in ["GOOGLE", "GROQ", "OPENROUTER", "DEEPSEEK", "NVIDIA", "OPENAI", "ANTHROPIC", "HUGGINGFACE", "CEREBRAS", "GITHUB", "SAMBANOVA", "MISTRAL", "OLLAMA"]:
            client = LLMClient(
                provider=provider,
                model="test-model",
                api_key="sk-test",
            )
            print(f"  OK  {provider} -> base_url={client.base_url}")
        print("All providers initialized successfully.")

    asyncio.run(_test_init())
