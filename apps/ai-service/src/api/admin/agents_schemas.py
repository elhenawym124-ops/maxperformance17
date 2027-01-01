from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class AgentTemplateRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    role: str
    name: str
    version: str
    model_policy: dict[str, Any]
    is_active: bool = True
    allowed_tools: list[str]
    allowed_skills: list[str]
    channels: list[str]
    guardrails: dict[str, Any]
    persona_meta: dict[str, Any]
    instructions_agents: str | None = None
    instructions_soul: str | None = None
    instructions_tools: str | None = None
    instructions_persona: str | None = None
    human_approval: dict[str, Any]
    handoffs: list[dict[str, Any]]
    mcp_servers: list[dict[str, Any]]
    budget: dict[str, Any]
    output_schema: dict[str, Any] | None = None
    config: dict[str, Any]
    admin_fields: list[str] | None = None
    text_release: dict[str, Any] | None = None
    created_at: datetime
    updated_at: datetime


class AgentTemplateList(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    role: str
    name: str
    version: str
    channels: list[str]
    allowed_tools: list[str]
    allowed_skills: list[str]
    persona_meta: dict[str, Any] = {}
    instructions_soul: str | None = None
    budget: dict[str, Any] = {}
    is_active: bool = True
    tool_choice: str | None = None
    text_stage: str | None = None
    companies_count: int = 0


class AgentCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    company_id: str = Field(..., min_length=1)
    name: str | None = None
    description: str | None = None
    icon: str | None = None
    role: str | None = None
    template_slug: str | None = None
    model: str | None = None
    allowed_tools: list[str] | None = None
    # A copied agent stays without the tools its first company took away.
    removed_tools: list[str] | None = None
    allowed_skills: list[str] | None = None
    allowed_channels: list[str] | None = None
    persona: dict[str, Any] | None = None
    soul: str | None = None
    rules: str | None = None
    guardrails: dict[str, Any] | None = None
    budget: dict[str, Any] | None = None
    parent_id: str | None = None
    config: dict[str, Any] | None = None
    department: str | None = None
    department_id: str | None = None
    safety_mode: str | None = None
    # Created stopped and on no channel: it answers nobody, and takes no channel from the company's
    # working agents, until someone has read it through and turned it on.
    paused: bool = False



class AgentUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    icon: str | None = None
    model: str | None = None
    soul: str | None = None
    rules: str | None = None
    soulInstructions: str | None = None
    agentInstructions: str | None = None
    toolsInstructions: str | None = None
    personaInstructions: str | None = None
    merchantRules: str | None = None
    allowed_tools: list[str] | None = None
    # The sender showed the tools and a person chose among them: a missing one was switched off.
    tools_chosen: bool = False
    allowed_skills: list[str] | None = None
    allowed_channels: list[str] | None = None
    persona: dict[str, Any] | None = None
    guardrails: dict[str, Any] | None = None
    budget: dict[str, Any] | None = None
    config: dict[str, Any] | None = None
    model_policy: dict[str, Any] | None = None


class AgentStatusUpdate(BaseModel):
    status: Literal["ACTIVE", "INACTIVE"]


class AgentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: str
    company_id: str
    name: str
    role: str
    description: str | None = None
    icon: str | None = None
    soul: str | None = None
    rules: str | None = None
    skills_raw: str | None = Field(default=None, alias="skillsRaw")
    template_slug: str | None = None
    status: Literal["ACTIVE", "INACTIVE", "ARCHIVED"]
    model: str | None = None
    persona: dict[str, Any]
    allowed_tools: list[str]
    # Everything it holds: its own list, its template and its role. Filled where one agent is read.
    held_tools: list[str] | None = None
    allowed_skills: list[str]
    allowed_channels: list[str] = []
    model_policy: dict[str, Any] = Field(default_factory=dict, alias="modelPolicy")
    guardrails: dict[str, Any]
    budget: dict[str, Any]
    parent_id: str | None = None
    department_id: str | None = Field(default=None, alias="departmentId")
    department_key: str | None = Field(default=None, alias="departmentKey")
    department_name: str | None = Field(default=None, alias="departmentName")
    department_icon: str | None = Field(default=None, alias="departmentIcon")
    manager_type: str | None = Field(default=None, alias="managerType")
    created_by: str | None = Field(default=None, alias="createdBy")
    version: str
    config: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class AgentChatAttachment(BaseModel):
    type: str = Field(default="image", min_length=1)
    mime_type: str | None = None
    url: str | None = None
    data_url: str | None = None
    base64_data: str | None = None
    file_id: str | None = None
    name: str | None = None
    detail: Literal["low", "high", "auto", "original"] | None = None
    metadata: dict[str, Any] | None = None


class AgentChatRequest(BaseModel):
    company_id: str = Field(..., min_length=1)
    agent_id: str = Field(..., min_length=1)
    message: str = Field(default="", description="Required for new runs; ignored when resuming")
    thread_id: str | None = None
    conversation_id: str | None = None
    customer_id: str | None = None
    channel: str | None = None
    agent_config: dict[str, Any] | None = None
    memory_context: dict[str, Any] | None = None
    attachments: list[AgentChatAttachment] = Field(default_factory=list)
    request_id: str | None = Field(default=None, description="Correlation ID linking incoming request to execution")
    # Stream resume: replay a dropped run's events from last_event_id onward.
    resume_run_id: str | None = Field(default=None, description="run_id from a previous stream's run_started to resume")
    last_event_id: int | None = Field(default=None, description="Last SSE id: sequence the client received")

    @model_validator(mode="after")
    def _message_required_unless_resuming(self) -> AgentChatRequest:
        if not self.resume_run_id and not (self.message or "").strip():
            raise ValueError("message is required unless resuming a run")
        return self


class AgentChatStopRequest(BaseModel):
    company_id: str = Field(..., min_length=1)
    thread_id: str = Field(..., min_length=1)


class AgentChatResponse(BaseModel):
    status: Literal["ok", "awaiting_approval", "error"]
    thread_id: str
    reply: str | None = None
    response_attachments: list[dict[str, Any]] = Field(default_factory=list)
    error: str | None = None
    error_code: str | None = None
    draft_id: str | None = None
    agent_id: str
    agent_role: str
    runtime: str = "agent"
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)
    telegram_setup_card: bool = False
    pipeline_trace: dict[str, Any] | None = None
    telemetry: dict[str, Any] | None = None
    compiled_system_prompt: str | None = None
    request_id: str | None = Field(default=None, description="Correlation ID echoed back for 1-to-1 verification")
    prompt_hash: str | None = Field(default=None, description="Prefix hash of incoming user prompt")


class SandboxEvaluateRequest(BaseModel):
    company_id: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1)
    response: str = Field(..., min_length=1)
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)
    criteria: list[str] = Field(default_factory=list)
    provider: str | None = None
    model: str | None = None
    key_id: str | None = None


class SandboxEvaluateResponse(BaseModel):
    success: bool = True
    scores: dict[str, int]
    overall: int
    comment: str = ""


def _none_to_empty_str(value: Any) -> Any:
    return "" if value is None else value


def _none_to_empty_list(value: Any) -> Any:
    return [] if value is None else value


def _none_to_empty_dict(value: Any) -> Any:
    return {} if value is None else value


_TEAM_MAX_STR_HARD_LIMIT = 120_000
_TEAM_MAX_LIST_HARD_LIMIT = 250


def _truncate_str_or_reject(
    value: Any,
    *,
    soft_limit: int,
    hard_limit: int = _TEAM_MAX_STR_HARD_LIMIT,
    none_to_empty: bool = True,
) -> Any:
    if value is None:
        return "" if none_to_empty else None
    if not isinstance(value, str):
        return value
    if len(value) > hard_limit:
        raise ValueError(f"String length {len(value)} exceeds hard limit of {hard_limit}")
    if len(value) > soft_limit:
        return value[:soft_limit]
    return value


def _truncate_list_or_reject(
    value: Any,
    *,
    soft_limit: int,
    hard_limit: int = _TEAM_MAX_LIST_HARD_LIMIT,
    none_to_empty: bool = True,
) -> Any:
    if value is None:
        return [] if none_to_empty else None
    if not isinstance(value, list):
        return value
    if len(value) > hard_limit:
        raise ValueError(f"List length {len(value)} exceeds hard limit of {hard_limit}")
    if len(value) > soft_limit:
        return value[:soft_limit]
    return value


class TeamUsageStats(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    cost_usd: float = 0.0
    model: str | None = None


class TeamAgentCandidate(BaseModel):
    id: str = Field(..., min_length=1, max_length=128)
    name: str = Field(..., min_length=1, max_length=200)
    role: str = Field(default="", max_length=128)
    description: str = Field(default="", max_length=1000)
    tools: list[str] = Field(default_factory=list, max_length=100)

    @field_validator("name", mode="before")
    @classmethod
    def _truncate_name(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=200, none_to_empty=False)

    @field_validator("role", mode="before")
    @classmethod
    def _truncate_role(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=128, none_to_empty=True)

    @field_validator("description", mode="before")
    @classmethod
    def _truncate_description(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=1000, none_to_empty=True)

    @field_validator("tools", mode="before")
    @classmethod
    def _coerce_tools(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=100, none_to_empty=True)


class TeamPlanRequest(BaseModel):
    company_id: str = Field(..., min_length=1, max_length=128)
    goal: str = Field(..., min_length=1, max_length=15000)
    agents: list[TeamAgentCandidate] = Field(default_factory=list, max_length=40)
    requested_agent_ids: list[str] = Field(default_factory=list, max_length=40)
    previous_context: str | None = Field(default=None, max_length=8000)
    max_agents: int = Field(default=5, ge=1, le=8)
    include_manifest_fallback: bool = False

    @model_validator(mode="before")
    @classmethod
    def _prioritize_requested_agents_before_truncation(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        raw_agents = data.get("agents")
        raw_req = data.get("requested_agent_ids")
        if (
            isinstance(raw_agents, list)
            and 40 < len(raw_agents) <= _TEAM_MAX_LIST_HARD_LIMIT
            and isinstance(raw_req, list)
            and raw_req
        ):
            req_set = {str(x) for x in raw_req if x is not None}

            def _agent_id(item: Any) -> str:
                if isinstance(item, dict):
                    return str(item.get("id") or "")
                return str(getattr(item, "id", "") or "")

            prioritized = [a for a in raw_agents if _agent_id(a) in req_set]
            others = [a for a in raw_agents if _agent_id(a) not in req_set]
            data = dict(data)
            data["agents"] = (prioritized + others)[:40]
        return data

    @field_validator("goal", mode="before")
    @classmethod
    def _truncate_goal(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=15000, none_to_empty=False)

    @field_validator("agents", mode="before")
    @classmethod
    def _truncate_agents(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=40, none_to_empty=True)

    @field_validator("requested_agent_ids", mode="before")
    @classmethod
    def _truncate_requested_agent_ids(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=40, none_to_empty=True)

    @field_validator("previous_context", mode="before")
    @classmethod
    def _truncate_previous_context(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=8000, none_to_empty=False)


class TeamPlannedTask(BaseModel):
    agent_id: str
    title: str
    subtask: str
    depends_on: list[str] = Field(default_factory=list)


class TeamPlanResponse(BaseModel):
    success: bool = True
    rationale: str = ""
    tasks: list[TeamPlannedTask] = Field(default_factory=list)
    source: Literal["llm", "fallback"] = "llm"
    usage: TeamUsageStats | None = None


class TeamContributionInput(BaseModel):
    agent_id: str = Field(..., min_length=1, max_length=128)
    agent_name: str = Field(default="", max_length=200)
    role: str = Field(default="", max_length=128)
    subtask: str = Field(default="", max_length=4000)
    summary: str = Field(default="", max_length=15000)
    failed: bool = False
    tools_used: list[str] = Field(default_factory=list, max_length=50)

    @field_validator("agent_name", mode="before")
    @classmethod
    def _truncate_agent_name(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=200, none_to_empty=True)

    @field_validator("role", mode="before")
    @classmethod
    def _truncate_role(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=128, none_to_empty=True)

    @field_validator("subtask", mode="before")
    @classmethod
    def _truncate_subtask(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=4000, none_to_empty=True)

    @field_validator("summary", mode="before")
    @classmethod
    def _truncate_summary(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=15000, none_to_empty=True)

    @field_validator("tools_used", mode="before")
    @classmethod
    def _coerce_tools_used(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=50, none_to_empty=True)


class TeamDraftInput(BaseModel):
    id: str = Field(default="", max_length=128)
    action_type: str = Field(default="", max_length=128)
    agent_name: str = Field(default="", max_length=200)
    action_args: dict[str, Any] = Field(default_factory=dict)

    @field_validator("id", "action_type", mode="before")
    @classmethod
    def _truncate_short_str_fields(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=128, none_to_empty=True)

    @field_validator("agent_name", mode="before")
    @classmethod
    def _truncate_agent_name(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=200, none_to_empty=True)

    @field_validator("action_args", mode="before")
    @classmethod
    def _coerce_action_args(cls, v: Any) -> Any:
        return _none_to_empty_dict(v)


class TeamSynthesizeRequest(BaseModel):
    company_id: str = Field(..., min_length=1, max_length=128)
    goal: str = Field(..., min_length=1, max_length=15000)
    contributions: list[TeamContributionInput] = Field(default_factory=list, max_length=12)
    drafts: list[TeamDraftInput] = Field(default_factory=list, max_length=25)
    previous_context: str | None = Field(default=None, max_length=8000)
    peer_review: bool = False

    @field_validator("goal", mode="before")
    @classmethod
    def _truncate_goal(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=15000, none_to_empty=False)

    @field_validator("contributions", mode="before")
    @classmethod
    def _truncate_contributions(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=12, none_to_empty=True)

    @field_validator("drafts", mode="before")
    @classmethod
    def _truncate_drafts(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=25, none_to_empty=True)

    @field_validator("previous_context", mode="before")
    @classmethod
    def _truncate_previous_context(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=8000, none_to_empty=False)


class TeamSynthesizeResponse(BaseModel):
    success: bool = True
    summary: str = ""
    conflicts: list[str] = Field(default_factory=list)
    next_steps: list[str] = Field(default_factory=list)
    source: Literal["llm", "fallback"] = "llm"
    usage: TeamUsageStats | None = None


class TeamWaveReviewTaskInput(BaseModel):
    agent_id: str = Field(..., min_length=1, max_length=128)
    agent_name: str = Field(default="", max_length=200)
    role: str = Field(default="", max_length=128)
    title: str = Field(default="", max_length=256)
    subtask: str = Field(default="", max_length=4000)
    depends_on: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("agent_name", mode="before")
    @classmethod
    def _truncate_agent_name(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=200, none_to_empty=True)

    @field_validator("role", mode="before")
    @classmethod
    def _truncate_role(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=128, none_to_empty=True)

    @field_validator("title", mode="before")
    @classmethod
    def _truncate_title(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=256, none_to_empty=True)

    @field_validator("subtask", mode="before")
    @classmethod
    def _truncate_subtask(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=4000, none_to_empty=True)

    @field_validator("depends_on", mode="before")
    @classmethod
    def _coerce_depends_on(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=20, none_to_empty=True)


class TeamWaveReviewRequest(BaseModel):
    company_id: str = Field(..., min_length=1, max_length=128)
    goal: str = Field(..., min_length=1, max_length=15000)
    wave_index: int = Field(default=0, ge=0)
    completed_contributions: list[TeamContributionInput] = Field(default_factory=list, max_length=12)
    remaining_tasks: list[TeamWaveReviewTaskInput] = Field(default_factory=list, max_length=12)
    available_agents: list[TeamAgentCandidate] = Field(default_factory=list, max_length=40)
    blackboard: dict[str, Any] = Field(default_factory=dict)

    @field_validator("goal", mode="before")
    @classmethod
    def _truncate_goal(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=15000, none_to_empty=False)

    @field_validator("completed_contributions", "remaining_tasks", mode="before")
    @classmethod
    def _truncate_wave_lists(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=12, none_to_empty=True)

    @field_validator("available_agents", mode="before")
    @classmethod
    def _truncate_available_agents(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=40, none_to_empty=True)

    @field_validator("blackboard", mode="before")
    @classmethod
    def _coerce_blackboard(cls, v: Any) -> Any:
        return _none_to_empty_dict(v)


class TeamWaveReviewResponse(BaseModel):
    success: bool = True
    action: Literal["continue", "adjust", "spawn_agent", "halt_early"] = "continue"
    reason: str = ""
    skip_agent_ids: list[str] = Field(default_factory=list)
    updated_subtasks: dict[str, str] = Field(default_factory=dict)
    spawn_task: TeamPlannedTask | None = None
    source: Literal["llm", "deterministic", "fallback"] = "llm"
    usage: TeamUsageStats | None = None


class TeamPeerCheckRequest(BaseModel):
    company_id: str = Field(..., min_length=1, max_length=128)
    goal: str = Field(..., min_length=1, max_length=15000)
    contributions: list[TeamContributionInput] = Field(default_factory=list, max_length=12)
    blackboard: dict[str, Any] = Field(default_factory=dict)

    @field_validator("goal", mode="before")
    @classmethod
    def _truncate_goal(cls, v: Any) -> Any:
        return _truncate_str_or_reject(v, soft_limit=15000, none_to_empty=False)

    @field_validator("contributions", mode="before")
    @classmethod
    def _truncate_contributions(cls, v: Any) -> Any:
        return _truncate_list_or_reject(v, soft_limit=12, none_to_empty=True)

    @field_validator("blackboard", mode="before")
    @classmethod
    def _coerce_blackboard(cls, v: Any) -> Any:
        return _none_to_empty_dict(v)


class TeamPeerCheckResponse(BaseModel):
    success: bool = True
    has_conflict: bool = False
    verifier_agent_id: str | None = None
    verification_prompt: str = ""
    conflict_summary: str = ""
    source: Literal["llm", "fallback"] = "llm"
    usage: TeamUsageStats | None = None


class DepartmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    company_id: str
    key: str
    name: str
    description: str | None = None
    icon: str | None = None
    sort_order: int = 100


class AgentSummary(BaseModel):
    id: str
    name: str
    role: str
    status: str = "ACTIVE"
    model: str | None = None
    template_slug: str | None = None
    version: str | None = None
    allowed_tools: list[str] = []
    allowed_skills: list[str] = []
    allowed_channels: list[str] = []


class ProfileSummary(BaseModel):
    slug: str
    name: str
    role: str
    version: str | None = None
    allowed_tools: list[str] = []
    allowed_skills: list[str] = []


class InboxSummary(BaseModel):
    total: int = 0
    active: int = 0
    pending: int = 0
    checked_out: int = 0
    completed: int = 0
    failed: int = 0


class ToolSummary(BaseModel):
    name: str
    description: str = ""
    side_effects: str = "read"
    requires_approval: bool = False
    handler: str = ""


class ManagerContextResponse(BaseModel):
    manager: AgentSummary | None = None
    agents: list[AgentSummary] = []
    profiles: list[ProfileSummary] = []
    tools: list[ToolSummary] = []
    skills: list[dict[str, Any]] = []
    inbox: InboxSummary = Field(default_factory=InboxSummary)


class AgentTemplateCompanyDiff(BaseModel):
    field: str
    type: str  # "modified" | "added" | "removed"
    template_value: Any | None = None
    agent_value: Any | None = None


class AgentTemplateCompany(BaseModel):
    company_id: str
    company_name: str
    agent_id: str
    agent_name: str
    agent_role: str
    agent_status: str
    agent_version: str
    agent_model: str | None = None
    template_slug: str | None = None
    diff_count: int = 0
    diffs: list[AgentTemplateCompanyDiff] = []
    # Which texts of the template it reads now: "newest" or "previous". "own" when it wrote every changed one itself.
    text_version: str = "newest"
    agent: dict[str, Any] | None = None
    created_at: str | None = None
    updated_at: str | None = None


class AgentTemplateCompaniesResponse(BaseModel):
    template_slug: str
    template_name: str
    template_version: str
    total_companies: int
    companies: list[AgentTemplateCompany]


class TeamMapNode(BaseModel):
    id: str
    name: str
    role: str
    status: str = "ACTIVE"
    model: str | None = None
    template_slug: str | None = Field(default=None, alias="templateSlug")
    department_name: str | None = Field(default=None, alias="departmentName")
    department_icon: str | None = Field(default=None, alias="departmentIcon")
    manager_type: str | None = Field(default=None, alias="managerType")
    children: list[TeamMapNode] = []

    model_config = ConfigDict(populate_by_name=True)


class TeamMapResponse(BaseModel):
    success: bool = True
    tree: list[TeamMapNode] = []
    agents: list[AgentSummary] = []
    count: int = 0


class AgentFileTool(BaseModel):
    name: str
    description: str = ""
    sideEffects: str = "read"


class AgentFileSkill(BaseModel):
    id: str
    displayName: str | None = None
    description: str | None = None
    allowedTools: list[str] = []


class AgentFilesResponse(BaseModel):
    success: bool = True
    agent: dict[str, Any]
    profile: dict[str, Any] | None = None
    files: dict[str, str]
    tools: list[AgentFileTool] = []
    skills: list[AgentFileSkill] = []


class AgentFilesSaveRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    icon: str | None = None
    role: str | None = None
    model: str | None = None
    allowedTools: list[str] | None = None
    allowedSkills: list[str] | None = None
    allowedChannels: list[str] | None = None
    soulInstructions: str | None = None
    agentInstructions: str | None = None
    toolsInstructions: str | None = None
    personaInstructions: str | None = None
    merchantRules: str | None = None
    style: str | None = None
    policies: dict[str, Any] | None = None
    config: dict[str, Any] | None = None
