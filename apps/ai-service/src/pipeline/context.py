from dataclasses import dataclass, field
from typing import Any

# Default token budget for context window (safe baseline for 128K-1M models;
# previously 12_000 which wiped multi-turn history for ~15K-token Arabic agents).
TOKEN_BUDGET_DEFAULT = 64_000
DISABLE_EXTERNAL_EMBEDDING_RETRIEVAL = "disableExternalEmbeddingRetrieval"

# Long-context models (128K-1M windows with low-cost prefix caching) get 120K
# active budget, matching the SDK runtime cap in BaseAgent.
_LONG_CONTEXT_MODEL_MARKERS = (
    "deepseek-flash",
    "deepseek-v4",
    "gemini-2",
    "gpt-4.1",
    "gpt-5",
    "claude-3-7",
    "claude-sonnet-4",
    "claude-opus-4",
    "kimi-k3",
    "mimo-v2",
)


def resolve_token_budget_for_model(model: str | None) -> int:
    """Return an appropriate active prompt+history token budget for ``model``."""
    name = str(model or "").strip().lower()
    if any(marker in name for marker in _LONG_CONTEXT_MODEL_MARKERS):
        return 120_000
    return TOKEN_BUDGET_DEFAULT


@dataclass
class PipelineContext:
    # Inputs
    message: str
    thread_id: str
    company_id: str
    customer_id: str
    request_id: str | None = None
    prompt_hash: str | None = None

    # Agent/Session
    agent: Any = None
    session: Any = None
    llm_client: Any = None

    # State
    system_prompt: str | None = None
    relevance_plan: Any = None
    native_tools: list[dict[str, Any]] = field(default_factory=list)
    channel: str = "chat"
    channel_account_id: str | None = None
    is_customer_channel: bool = False
    # Active marketplace apps for the tenant; app-bound tools/skills whose app
    # is absent stay invisible. None = not resolved yet (legacy behaviour).
    active_app_slugs: set[str] | None = None
    # Active shipping carrier capabilities for the tenant (e.g. carrier_tickets,
    # carrier_shipment_chat, carrier_area_map). None = not resolved (fail-open).
    active_carrier_capabilities: set[str] | None = None
    conversation_id: str | None = None
    # The user the backend proved to be writing on their own WhatsApp (X-Asking-User-Id), else None.
    asking_user_id: str | None = None
    attachments: list[dict[str, Any]] = field(default_factory=list)
    # Preview mode (merchant "generate reply"): no tools bound, nothing persisted.
    dry_run: bool = False
    # Cross-company agency partner query: read-only & scoped to partnership modules.
    partner_read_only: bool = False
    partner_approved_modules: dict[str, str] | None = None

    # Context Assembly (SOTA 2026)
    rag_evidence: str = ""  # Dynamic RAG evidence from company knowledge base
    static_company_knowledge: str = ""  # Static CAG knowledge corpus for cacheable prefix
    knowledge_mode: str = ""  # 'cag' | 'rag' | ''
    cached_content_name: str = ""  # Provider explicit prompt cache resource name (e.g. Gemini cachedContents/...)
    dynamic_prompt_tail: str = ""  # Non-cached dynamic tail when explicit cached_content is active
    episodic_memories: list[dict[str, Any]] = field(default_factory=list)  # Retrieved episodic memories
    memory_recalled_count: int = 0  # Content-free count of recalled memories for UI badge
    memory_recall_skipped: bool = False  # True when prefetch gate skipped a trivial turn
    memory_frozen_snapshot: str | None = None  # Session-frozen curated memory block (prompt-cache safe)
    token_budget: int = TOKEN_BUDGET_DEFAULT  # Max tokens for context window
    original_history_tokens: int = 0  # Token count before compression
    compressed_history_tokens: int = 0  # Token count after compression
    context_metrics: Any = None  # Computed ContextMetrics after assembly
    session_state: dict[str, Any] = field(default_factory=dict)  # Working memory session state
    external_memory_context: dict[str, Any] = field(default_factory=dict)

    # Execution
    execution_plan: dict[str, Any] | None = None
    messages: list[dict[str, Any]] = field(default_factory=list)
    tool_context: str = ""  # Tool execution context for metrics
    executed_tools: list[dict[str, Any]] = field(default_factory=list)
    tool_specs: list[dict[str, Any]] = field(default_factory=list)  # Every tool this run may call, loaded or not
    tool_evidence: list[dict[str, Any]] = field(default_factory=list)

    # Result
    llm_result: Any = None
    llm_response: str = ""
    reasoning_content: str | None = None
    reasoning_effort: str | None = None
    actual_model: str | None = None
    actual_provider: str | None = None
    llm_usage: dict[str, Any] | None = None
    history_compacted: bool = False
    history_dropped_count: int = 0
    offered_tool_count: int = 0
    finish_checked: bool = False  # The one "finish the task" check of this turn was used (staff_execution)
    final_reply: str | None = None
    # Provenance of final_reply: "model" | "synthesized" (LLM rewrite) | "template".
    # "template" is never delivered — the API turns it into an error instead.
    reply_source: str = "model"
    response_attachments: list[dict[str, Any]] = field(default_factory=list)
    response_contract: Any = None  # AgentResponse Pydantic contract (SOTA 2026)

    # Metadata
    rounds: int = 0
    repaired: bool = False
    early_return: dict[str, Any] | None = None

    # Silent Escalation (2026 SOTA — suppress error messages, flag for human takeover)
    escalation_requested: bool = False
    escalation_reason: str = ""

    # Checkpoint tracking
    last_checkpoint_id: str | None = None
    resumed_from_checkpoint: bool = False

    # Skill enforcement (per-turn)
    tool_call_index: int = 0
    active_skill_context: dict[str, Any] | None = None

    # Task-scoped model selection (isolated per concurrent request)
    model_selection: dict[str, Any] | None = None

    # Platform escalation updates surfaced to the merchant in this turn
    pending_platform_update_ids: list[str] = field(default_factory=list)
    pending_platform_updates: list[dict[str, Any]] = field(default_factory=list)
