from __future__ import annotations

import warnings
from functools import lru_cache
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "maxp-ai-service"
    version: str = "0.2.0"
    environment: Literal["development", "staging", "production"] = "development"
    debug: bool = False

    database_url: str = Field(..., description="Postgres connection URL")
    db_pool_size: int = Field(default=10, description="Postgres connection pool size")
    db_max_overflow: int = Field(default=20, description="Max overflow connections beyond pool size")
    db_pool_timeout: int = Field(default=30, description="Pool connection acquire timeout in seconds")
    db_pool_recycle: int = Field(default=1800, description="Pool recycle timeout in seconds")

    maxp_api_url: str = Field(..., description="MaxP backend API base URL")
    maxp_service_token: str = Field(
        ...,
        repr=False,
        description="Sensitive: MaxP service auth token",
    )

    jwt_secret: str = Field(
        default="",
        repr=False,
        description="JWT secret for verifying super admin tokens from frontend",
    )

    anthropic_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Sensitive: Anthropic API key",
    )
    openai_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Sensitive: OpenAI API key",
    )
    google_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Sensitive: Google AI API key (for Gemini)",
    )
    groq_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Sensitive: GROQ API key",
    )
    nvidia_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Sensitive: NVIDIA NIM API key",
    )
    deepseek_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Sensitive: DeepSeek API key",
    )
    openrouter_api_key: str | None = Field(
        default=None,
        repr=False,
        description="Sensitive: OpenRouter API key",
    )

    default_llm_provider: Literal["anthropic", "openai", "google", "deepseek"] = "deepseek"
    default_model: str = "deepseek-flash"
    google_gemini_model: str = "gemini-2.5-flash"

    otlp_endpoint: str | None = Field(
        default=None,
        description="OpenTelemetry OTLP HTTP endpoint (e.g. http://jaeger:4318/v1/traces)",
    )
    sentry_dsn: str | None = Field(
        default=None,
        repr=False,
        description="Sentry DSN for error tracking",
    )

    cost_soft_cap: float = Field(default=5.0, description="Soft daily cost cap per company ($)")
    cost_hard_cap: float = Field(default=20.0, description="Hard daily cost cap per company ($)")

    agents_templates_root: str | None = Field(
        default=None,
        description="Path to backend agents/ directory with agent.json templates",
    )

    redis_url: str | None = Field(
        default=None,
        description="Redis connection URL (e.g. redis://localhost:6379/0)",
    )

    mcp_servers: list[dict] | None = Field(
        default=None,
        description="List of MCP server configs: [{name, url, api_key?}]",
    )

    skills_mcp_url: str | None = Field(
        default=None,
        description="URL for the skills MCP server (serves agent skills as MCP resources)",
    )

    prompt_cache_ttl: int = Field(
        default=1800,
        description="TTL in seconds for cached prompts (default 30 min)",
    )
    prompt_cache_min_tokens: int = Field(
        default=2048,
        description="Minimum static prefix tokens required for explicit Gemini CachedContent",
    )
    cag_token_threshold: int = Field(
        default=16_000,
        description="Max company FAQ+Policy tokens to inject via static CAG prefix before falling back to RAG",
    )

    enable_chat_vector_embeddings: bool = Field(
        default=False,
        description=(
            "When False (2026 default), chat retrieval stages (episodic memory, "
            "merchant guardrails, knowledge_search, corrective RAG vector store) "
            "use CAG + Structured Memory + Postgres native Arabic search with zero "
            "external embedding API calls. Customer image visual matching stays active."
        ),
    )

    enable_pgvector: bool = Field(
        default=True,
        description="Use pgvector for embedding search instead of client-side cosine similarity",
    )

    enable_magentic_orchestration: bool = Field(
        default=False,
        description="Use MagenticBuilder for CEO orchestration (requires agent-framework-orchestrations)",
    )

    use_tool_parser: bool = Field(
        default=True,
        description="Enable tool-calling abstraction layer (BaseToolParser)",
    )
    log_parser_a_b_comparison: bool = Field(
        default=True,
        description="Log A/B comparison results between old and new parsers",
    )

    log_level: str = "INFO"
    cors_origins: list[str] = Field(default_factory=list)

    obscura_cdp_url: str | None = Field(
        default=None,
        description="Optional local Obscura CDP URL (e.g. http://127.0.0.1:9222) for Tier-2 JS rendering",
    )
    obscura_max_concurrency: int = Field(
        default=3,
        description="Max concurrent Obscura CDP render sessions",
    )
    obscura_timeout_seconds: float = Field(
        default=12.0,
        description="Hard timeout per page for Obscura CDP rendering",
    )
    obscura_settle_seconds: float = Field(
        default=0.6,
        description="Post-load settle delay for SPA hydration in Obscura",
    )
    obscura_proxy_url: str | None = Field(
        default=None,
        repr=False,
        description="Optional platform proxy URL (e.g. Egyptian residential proxy) for Obscura browser contexts",
    )

    @model_validator(mode="after")
    def validate_required(self) -> Settings:
        if self.environment in ("staging", "production"):
            if not self.maxp_api_url or "localhost" in self.maxp_api_url.lower():
                warnings.warn(
                    f"MAXP_API_URL is set to localhost ({self.maxp_api_url}) in {self.environment} mode",
                    stacklevel=2,
                )
            if not self.maxp_service_token:
                msg = "MAXP_SERVICE_TOKEN is required in staging/production"
                raise ValueError(msg)
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
