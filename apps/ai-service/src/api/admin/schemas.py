from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator


class ProviderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    display_name: str
    adapter_type: str
    base_url: str | None
    default_model: str | None
    is_active: bool


class AiKeyBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    provider: str = Field(..., min_length=1, max_length=50)
    base_url: str | None = None
    key_type: Literal["CENTRAL", "COMPANY"] = "CENTRAL"
    company_id: str | None = None
    max_requests_per_day: int = Field(default=1500, ge=1)
    priority: int = Field(default=1, ge=1)
    is_active: bool = True


class AiKeyCreate(AiKeyBase):
    api_key: str = Field(..., min_length=1)
    id: str | None = Field(default=None, min_length=1, max_length=50)
    models: list[str] | None = None
    initial_balance_usd: float | None = Field(default=None, ge=0)


class AiKeyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    api_key: str | None = Field(default=None, min_length=1)
    base_url: str | None = None
    max_requests_per_day: int | None = Field(default=None, ge=1)
    priority: int | None = Field(default=None, ge=1)
    is_active: bool | None = None
    key_type: Literal["CENTRAL", "COMPANY"] | None = None
    company_id: str | None = None
    models: list[str] | None = None
    initial_balance_usd: float | None = Field(default=None, ge=0)
    reset_usage_cost: bool = False


class KeyUsageSummary(BaseModel):
    requests: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    cached_tokens: int = 0
    total_cost_usd: float = 0.0
    total_allowance_usd: float = 0.0
    last_cost_usd: float | None = None
    billing_source: str | None = None
    initial_balance_usd: float | None = None
    remaining_balance_usd: float | None = None
    last_model: str | None = None
    last_used_at: str | None = None
    rate_limit_window: str | None = None
    rate_limit_resets_at: str | None = None
    rate_limit_retry_after_s: int | None = None
    rate_limit_message: str | None = None


class KeyQuotaAlertItem(BaseModel):
    id: str
    severity: str
    title: str
    message: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    is_read: bool = False
    created_at: str | None = None


class KeyQuotaAlertsResponse(BaseModel):
    items: list[KeyQuotaAlertItem] = Field(default_factory=list)
    unread_count: int = 0
    rate_limited_keys: int = 0
    healthy_opencode_keys: int = 0


class AiKeyModelSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    model_name: str
    is_enabled: bool = True
    priority: int = 1


class AiKeyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    provider: str
    base_url: str | None
    is_active: bool
    key_type: str
    company_id: str | None
    max_requests_per_day: int
    current_usage: int
    priority: int
    last_used_at: datetime | None
    last_tested_at: datetime | None
    last_test_status: str | None
    created_at: datetime
    updated_at: datetime
    api_key_masked: str
    models: list[AiKeyModelSummary] = Field(default_factory=list)
    usage_summary: KeyUsageSummary = Field(default_factory=KeyUsageSummary)


class AiKeyTestResult(BaseModel):
    id: str
    status: Literal["ok", "error"]
    ok: bool = False
    model: str | None = None
    reply: str | None = None
    latency_ms: int | None
    error: str | None
    tested_at: datetime | None


class ProviderModelCatalogItem(BaseModel):
    id: str
    name: str
    type: str = "chat"
    description: str = ""
    recommended_api: str | None = None
    compatible: bool = True
    is_free: bool = False
    context_length: int | None = None
    supports_tools: bool = False
    supports_reasoning: bool = False
    supports_vision: bool = False
    base_url: str | None = None
    input_price: float | None = None
    output_price: float | None = None


class ProviderModelsRequest(BaseModel):
    api_key: str | None = None
    base_url: str | None = None
    key_id: str | None = None
    force_refresh: bool = False


class ProviderModelsResponse(BaseModel):
    provider: str
    source: str
    models: list[ProviderModelCatalogItem]


class AiKeyStatusUpdate(BaseModel):
    is_active: bool


class AiModelConfigRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    key_id: str
    model_name: str
    is_enabled: bool
    priority: int
    created_at: datetime
    updated_at: datetime


class GlobalConfigRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str | uuid.UUID
    default_provider: str | None
    enable_failover: bool
    provider_priority: list[str]
    settings: dict[str, Any]
    updated_at: datetime


class GlobalConfigUpdate(BaseModel):
    default_provider: str | None = None
    enable_failover: bool | None = None
    provider_priority: list[str] | None = None
    settings: dict[str, Any] | None = None


class ProviderPriorityUpdate(BaseModel):
    providers: list[str] = Field(..., min_length=1)


class DashboardStats(BaseModel):
    total_keys: int
    active_keys: int
    keys_by_provider: dict[str, int]
    keys_by_company: dict[str, int]
    requests_today: int
    failures_today: int
    last_24h_success_rate: float


class LogEntry(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    provider: str
    key_id: str | None
    action: str
    status: str
    model: str | None
    latency_ms: int | None
    error: str | None
    response: str | None = None
    company_id: str | None
    created_at: datetime

    @field_validator("id", mode="before")
    @classmethod
    def coerce_id(cls, v):
        return str(v) if not isinstance(v, str) else v

    @field_serializer("created_at")
    def serialize_created_at(self, dt: datetime) -> str:
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


class LogListResponse(BaseModel):
    items: list[LogEntry]
    total: int
    success_count: int | None = None
    failed_count: int | None = None
    avg_latency: int | None = None

