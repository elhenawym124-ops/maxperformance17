from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from itertools import pairwise
from typing import Any

import structlog
from agent_framework import CheckpointStorage, Executor, WorkflowBuilder, WorkflowContext, handler

from src.pipeline.checkpointer import PipelineCheckpointer
from src.pipeline.context import TOKEN_BUDGET_DEFAULT, PipelineContext

logger = structlog.get_logger(__name__)

PipelineStage = Callable[[PipelineContext], Awaitable[PipelineContext]]


@dataclass
class PipelineWorkflowSnapshot:
    """Checkpointable message passed between SDK workflow executors.

    ``PipelineContext`` carries live runtime dependencies such as SQLAlchemy
    sessions, provider clients, and framework tools. The SDK workflow runtime
    deep-copies and checkpoints messages, so those live objects must stay on the
    executor side while graph messages remain serializable snapshots.
    """

    message: str
    thread_id: str
    company_id: str
    customer_id: str
    system_prompt: str | None = None
    relevance_plan: Any = None
    native_tools: list[dict[str, Any]] = field(default_factory=list)
    channel: str = "chat"
    is_customer_channel: bool = False
    conversation_id: str | None = None
    attachments: list[dict[str, Any]] = field(default_factory=list)
    dry_run: bool = False
    rag_evidence: str = ""
    static_company_knowledge: str = ""
    knowledge_mode: str = ""
    cached_content_name: str = ""
    dynamic_prompt_tail: str = ""
    episodic_memories: list[dict[str, Any]] = field(default_factory=list)
    token_budget: int = TOKEN_BUDGET_DEFAULT
    original_history_tokens: int = 0
    compressed_history_tokens: int = 0
    session_state: dict[str, Any] = field(default_factory=dict)
    external_memory_context: dict[str, Any] = field(default_factory=dict)
    execution_plan: dict[str, Any] | None = None
    messages: list[dict[str, Any]] = field(default_factory=list)
    tool_context: str = ""
    executed_tools: list[dict[str, Any]] = field(default_factory=list)
    tool_evidence: list[dict[str, Any]] = field(default_factory=list)
    llm_response: str = ""
    final_reply: str | None = None
    rounds: int = 0
    repaired: bool = False
    early_return: dict[str, Any] | None = None
    escalation_requested: bool = False
    escalation_reason: str = ""
    last_checkpoint_id: str | None = None
    resumed_from_checkpoint: bool = False
    response_attachments: list[dict[str, Any]] = field(default_factory=list)
    request_id: str | None = None
    prompt_hash: str | None = None
    reasoning_content: str | None = None
    reasoning_effort: str | None = None
    actual_model: str | None = None
    actual_provider: str | None = None
    llm_usage: dict[str, Any] | None = None
    history_compacted: bool = False
    history_dropped_count: int = 0
    offered_tool_count: int = 0
    model_selection: Any = None
    active_skill_context: Any = None
    pending_platform_update_ids: list[str] = field(default_factory=list)
    pending_platform_updates: list[dict[str, Any]] = field(default_factory=list)

    @classmethod
    def from_context(cls, ctx: PipelineContext) -> PipelineWorkflowSnapshot:
        return cls(
            message=ctx.message,
            thread_id=ctx.thread_id,
            company_id=ctx.company_id,
            customer_id=ctx.customer_id,
            system_prompt=ctx.system_prompt,
            relevance_plan=ctx.relevance_plan,
            native_tools=_snapshot_tools(ctx.native_tools),
            channel=ctx.channel,
            is_customer_channel=ctx.is_customer_channel,
            conversation_id=ctx.conversation_id,
            attachments=list(ctx.attachments or []),
            dry_run=bool(getattr(ctx, "dry_run", False)),
            rag_evidence=ctx.rag_evidence,
            static_company_knowledge=getattr(ctx, "static_company_knowledge", ""),
            knowledge_mode=getattr(ctx, "knowledge_mode", ""),
            cached_content_name=getattr(ctx, "cached_content_name", ""),
            dynamic_prompt_tail=getattr(ctx, "dynamic_prompt_tail", ""),
            episodic_memories=list(ctx.episodic_memories or []),
            token_budget=ctx.token_budget,
            original_history_tokens=ctx.original_history_tokens,
            compressed_history_tokens=ctx.compressed_history_tokens,
            session_state=dict(ctx.session_state or {}),
            external_memory_context=dict(ctx.external_memory_context or {}),
            execution_plan=ctx.execution_plan,
            messages=list(ctx.messages or []),
            tool_context=ctx.tool_context,
            executed_tools=list(ctx.executed_tools or []),
            tool_evidence=list(ctx.tool_evidence or []),
            llm_response=ctx.llm_response,
            final_reply=ctx.final_reply,
            rounds=ctx.rounds,
            repaired=ctx.repaired,
            early_return=ctx.early_return,
            escalation_requested=ctx.escalation_requested,
            escalation_reason=ctx.escalation_reason or "",
            last_checkpoint_id=ctx.last_checkpoint_id,
            resumed_from_checkpoint=ctx.resumed_from_checkpoint,
            response_attachments=list(ctx.response_attachments or []),
            request_id=getattr(ctx, "request_id", None),
            prompt_hash=getattr(ctx, "prompt_hash", None),
            reasoning_content=getattr(ctx, "reasoning_content", None),
            reasoning_effort=getattr(ctx, "reasoning_effort", None),
            actual_model=getattr(ctx, "actual_model", None),
            actual_provider=getattr(ctx, "actual_provider", None),
            llm_usage=dict(ctx.llm_usage) if isinstance(getattr(ctx, "llm_usage", None), dict) else None,
            history_compacted=bool(getattr(ctx, "history_compacted", False)),
            history_dropped_count=int(getattr(ctx, "history_dropped_count", 0) or 0),
            offered_tool_count=int(getattr(ctx, "offered_tool_count", 0) or 0),
            model_selection=getattr(ctx, "model_selection", None),
            active_skill_context=getattr(ctx, "active_skill_context", None),
            pending_platform_update_ids=list(getattr(ctx, "pending_platform_update_ids", None) or []),
            pending_platform_updates=list(getattr(ctx, "pending_platform_updates", None) or []),
        )

    def to_context(
        self,
        *,
        agent: Any = None,
        session: Any = None,
        llm_client: Any = None,
    ) -> PipelineContext:
        ctx = PipelineContext(
            message=self.message,
            thread_id=self.thread_id,
            company_id=self.company_id,
            customer_id=self.customer_id,
            agent=agent,
            session=session,
            llm_client=llm_client if llm_client is not None else getattr(agent, "client", None),
            channel=self.channel,
            is_customer_channel=self.is_customer_channel,
            conversation_id=self.conversation_id,
            attachments=list(self.attachments or []),
            external_memory_context=dict(self.external_memory_context or {}),
            dry_run=self.dry_run,
        )
        ctx.system_prompt = self.system_prompt
        ctx.relevance_plan = self.relevance_plan
        ctx.native_tools = list(self.native_tools or [])
        ctx.rag_evidence = self.rag_evidence
        ctx.static_company_knowledge = self.static_company_knowledge
        ctx.knowledge_mode = self.knowledge_mode
        ctx.cached_content_name = self.cached_content_name
        ctx.dynamic_prompt_tail = self.dynamic_prompt_tail
        ctx.episodic_memories = list(self.episodic_memories or [])
        ctx.token_budget = self.token_budget
        ctx.original_history_tokens = self.original_history_tokens
        ctx.compressed_history_tokens = self.compressed_history_tokens
        ctx.session_state = dict(self.session_state or {})
        ctx.execution_plan = self.execution_plan
        ctx.messages = list(self.messages or [])
        ctx.tool_context = self.tool_context
        ctx.executed_tools = list(self.executed_tools or [])
        ctx.tool_evidence = list(self.tool_evidence or [])
        ctx.llm_response = self.llm_response
        ctx.final_reply = self.final_reply
        ctx.rounds = self.rounds
        ctx.repaired = self.repaired
        ctx.early_return = self.early_return
        ctx.escalation_requested = self.escalation_requested
        ctx.escalation_reason = self.escalation_reason
        ctx.last_checkpoint_id = self.last_checkpoint_id
        ctx.resumed_from_checkpoint = self.resumed_from_checkpoint
        ctx.response_attachments = list(self.response_attachments or [])
        ctx.request_id = self.request_id
        ctx.prompt_hash = self.prompt_hash
        ctx.reasoning_content = self.reasoning_content
        ctx.pending_platform_update_ids = list(self.pending_platform_update_ids or [])
        ctx.pending_platform_updates = list(self.pending_platform_updates or [])
        ctx.reasoning_effort = self.reasoning_effort
        ctx.actual_model = self.actual_model
        ctx.actual_provider = self.actual_provider
        ctx.llm_usage = dict(self.llm_usage) if isinstance(self.llm_usage, dict) else None
        ctx.history_compacted = self.history_compacted
        ctx.history_dropped_count = self.history_dropped_count
        ctx.offered_tool_count = self.offered_tool_count
        ctx.model_selection = self.model_selection
        ctx.active_skill_context = self.active_skill_context
        return ctx


def _tool_name(tool: Any) -> str:
    if isinstance(tool, dict):
        return str(tool.get("name") or tool.get("tool") or "")
    return str(getattr(tool, "name", "") or getattr(tool, "__name__", "") or "")


def _snapshot_tools(tools: list[Any]) -> list[dict[str, Any]]:
    """Keep only stable tool metadata in workflow messages."""
    snapshots: list[dict[str, Any]] = []
    for tool in tools or []:
        name = _tool_name(tool)
        if not name:
            continue
        snapshots.append({
            "name": name,
            "description": str(
                (tool.get("description") if isinstance(tool, dict) else getattr(tool, "description", ""))
                or ""
            ),
            "approval_mode": str(
                (tool.get("approval_mode") if isinstance(tool, dict) else getattr(tool, "approval_mode", ""))
                or "never_require"
            ),
        })
    return snapshots


def _coerce_snapshot(message: PipelineContext | PipelineWorkflowSnapshot) -> PipelineWorkflowSnapshot:
    if isinstance(message, PipelineWorkflowSnapshot):
        return message
    if isinstance(message, PipelineContext):
        return PipelineWorkflowSnapshot.from_context(message)
    raise TypeError(f"Unexpected pipeline workflow message: {type(message).__name__}")


@dataclass
class _WorkflowRuntimeRefs:
    """Live runtime dependencies shared by SDK workflow executors."""

    agent: Any = None
    session: Any = None
    llm_client: Any = None


class PipelineStageExecutor(Executor):
    """SDK workflow executor adapter for one MaxP pipeline stage."""

    def __init__(
        self,
        *,
        stage: PipelineStage,
        runtime_agent: Any = None,
        runtime_session: Any = None,
        runtime_llm_client: Any = None,
        runtime_refs: _WorkflowRuntimeRefs | None = None,
        checkpointer: PipelineCheckpointer | None = None,
        terminal: bool = False,
    ) -> None:
        self.stage = stage
        self.stage_name = getattr(stage, "__name__", self.__class__.__name__)
        self._runtime_refs = runtime_refs or _WorkflowRuntimeRefs(
            agent=runtime_agent,
            session=runtime_session,
            llm_client=runtime_llm_client,
        )
        self._checkpointer = checkpointer
        self._terminal = terminal
        self._latest_ctx: PipelineContext | None = None
        super().__init__(id=self.stage_name)

    @handler
    async def run_stage(
        self,
        message: PipelineWorkflowSnapshot,
        workflow_ctx: WorkflowContext[PipelineWorkflowSnapshot, PipelineWorkflowSnapshot],
    ) -> None:
        logger.debug("executing sdk workflow stage", stage=self.stage_name)

        ctx = _coerce_snapshot(message).to_context(
            agent=self._runtime_refs.agent,
            session=self._runtime_refs.session,
            llm_client=self._runtime_refs.llm_client,
        )
        from src.llm.key_usage_tracker import current_agent_id

        _agent_tok = None
        _stage_agent_id = getattr(ctx.agent, "id", None) if ctx.agent is not None else None
        if _stage_agent_id:
            _agent_tok = current_agent_id.set(str(_stage_agent_id))
        try:
            next_ctx = await self.stage(ctx)
        finally:
            if _agent_tok is not None:
                current_agent_id.reset(_agent_tok)
        self._runtime_refs.llm_client = next_ctx.llm_client
        self._latest_ctx = next_ctx
        workflow_ctx.set_state("thread_id", next_ctx.thread_id)
        workflow_ctx.set_state("company_id", next_ctx.company_id)
        workflow_ctx.set_state("customer_id", next_ctx.customer_id)
        workflow_ctx.set_state("stage", self.stage_name)
        workflow_ctx.set_state("early_return", next_ctx.early_return)

        if self._checkpointer:
            status = "early_return" if next_ctx.early_return else "running"
            await self._checkpointer.save_checkpoint(next_ctx, self.stage_name, status=status)

        if next_ctx.early_return or self._terminal:
            if self._checkpointer and next_ctx.early_return:
                await self._checkpointer.save_checkpoint(
                    next_ctx,
                    f"{self.stage_name}_done",
                    status="completed",
                )
            await workflow_ctx.yield_output(PipelineWorkflowSnapshot.from_context(next_ctx))
            return

        await workflow_ctx.send_message(PipelineWorkflowSnapshot.from_context(next_ctx))

    async def on_checkpoint_save(self) -> dict:
        if self._latest_ctx is None:
            return {}
        return {
            "thread_id": self._latest_ctx.thread_id,
            "company_id": self._latest_ctx.company_id,
            "customer_id": self._latest_ctx.customer_id,
            "message": self._latest_ctx.message,
            "attachments": self._latest_ctx.attachments,
            "stage": self.stage_name,
            "final_reply": self._latest_ctx.final_reply,
            "llm_response": self._latest_ctx.llm_response,
            "executed_tools": self._latest_ctx.executed_tools,
            "early_return": self._latest_ctx.early_return,
            "response_attachments": list(self._latest_ctx.response_attachments or []),
        }

    async def on_checkpoint_restore(self, state: dict) -> None:
        if not state:
            return
        self._latest_ctx = PipelineContext(
            message=state.get("message", ""),
            thread_id=state.get("thread_id", ""),
            company_id=state.get("company_id", ""),
            customer_id=state.get("customer_id", ""),
        )
        self._latest_ctx.attachments = list(state.get("attachments") or [])
        self._latest_ctx.final_reply = state.get("final_reply")
        self._latest_ctx.llm_response = state.get("llm_response", "")
        self._latest_ctx.executed_tools = state.get("executed_tools") or []
        self._latest_ctx.early_return = state.get("early_return")
        self._latest_ctx.response_attachments = list(state.get("response_attachments") or [])


async def execute_pipeline_workflow(
    context: PipelineContext,
    stages: list[PipelineStage],
    checkpointer: PipelineCheckpointer | None = None,
    checkpoint_storage: CheckpointStorage | None = None,
    restore_checkpoint_id: str | None = None,
    responses: dict[str, object] | None = None,
) -> PipelineContext:
    """Execute MaxP pipeline stages through the agent-framework workflow runtime."""
    if not stages:
        return context

    # Contract budget gate (budget.dailyUsd → policies.daily_usd): refuse the
    # run when this agent's day spend reached its declared cap. Fail-open on
    # infra errors; the deny itself is authoritative and merchant-facing.
    agent_obj = getattr(context, "agent", None)
    if agent_obj is not None:
        try:
            from src.billing.ledger import budget_ledger

            policies = getattr(agent_obj, "policies", None)
            limit = policies.get("daily_usd") if isinstance(policies, dict) else None
            company_ref = getattr(agent_obj, "company_id", None) or getattr(context, "company_id", "")
            decision = await budget_ledger.check_agent_daily_budget(
                company_ref,
                getattr(agent_obj, "role", ""),
                limit,
            )
            if not decision.get("allowed", True):
                logger.warning(
                    "agent daily budget exceeded — run refused",
                    company_id=company_ref,
                    role=getattr(agent_obj, "role", ""),
                    spent=decision.get("spent"),
                    limit=decision.get("limit"),
                )
                from src.pipeline.reply_policy import is_customer_channel as _is_customer_audience

                if getattr(context, "is_customer_channel", False) or _is_customer_audience(
                    getattr(context, "channel", None)
                ):
                    # Customers never see internal budget state.
                    context.final_reply = (
                        "شكرًا لتواصلك معانا — سيرد عليك واحد من فريقنا في أقرب وقت إن شاء الله."
                    )
                else:
                    # The cap is the template's budget (Super Admin → AI
                    # templates); merchants have no setting for it, so the
                    # refusal must not send them to one.
                    context.final_reply = (
                        f"الوكيل وصل الحد اليومي لميزانيته ({decision.get('limit')}$) "
                        "ووقف لحد بداية اليوم الجديد."
                    )
                context.reply_source = "template"
                await budget_ledger.notify_agent_budget_exhausted(
                    company_ref,
                    getattr(agent_obj, "role", ""),
                    limit=decision.get("limit"),
                    spent=decision.get("spent"),
                )
                return context
        except Exception as exc:
            logger.warning("agent budget check skipped", error=str(exc))

    runtime_refs = _WorkflowRuntimeRefs(
        agent=context.agent,
        session=context.session,
        llm_client=context.llm_client,
    )
    executors = [
        PipelineStageExecutor(
            stage=stage,
            runtime_refs=runtime_refs,
            checkpointer=checkpointer,
            terminal=index == len(stages) - 1,
        )
        for index, stage in enumerate(stages)
    ]

    builder = WorkflowBuilder(
        name="maxp-orchestration-pipeline",
        description="MaxP guarded customer/merchant orchestration pipeline",
        start_executor=executors[0],
        checkpoint_storage=checkpoint_storage,
        output_from="all",
    )
    for source, target in pairwise(executors):
        builder.add_edge(source, target)
    workflow = builder.build()

    result = await workflow.run(
        None if restore_checkpoint_id else PipelineWorkflowSnapshot.from_context(context),
        checkpoint_id=restore_checkpoint_id,
        checkpoint_storage=checkpoint_storage,
        responses=responses,
    )
    outputs = result.get_outputs()
    if not outputs:
        logger.warning("sdk workflow returned no pipeline output")
        return context

    final_output = outputs[-1]
    if isinstance(final_output, PipelineWorkflowSnapshot):
        final_ctx = final_output.to_context(
            agent=runtime_refs.agent,
            session=runtime_refs.session,
            llm_client=runtime_refs.llm_client,
        )
    elif isinstance(final_output, PipelineContext):
        final_ctx = final_output
    else:
        raise TypeError(f"Unexpected pipeline workflow output: {type(final_output).__name__}")

    if checkpointer:
        await checkpointer.save_checkpoint(final_ctx, "pipeline_done", status="completed")

    # Record estimated spend against the contract budget (best effort — the
    # cap is a guardrail, not billing). Tokens are estimated from the final
    # context messages + reply at the resolved model's price table.
    final_agent = getattr(final_ctx, "agent", None)
    if final_agent is not None:
        try:
            from src.billing.ledger import budget_ledger, get_model_cost
            from src.context.compressor import count_tokens

            final_policies = getattr(final_agent, "policies", None)
            if isinstance(final_policies, dict) and final_policies.get("daily_usd"):
                price = get_model_cost(getattr(final_agent, "model", "") or "")
                # MODEL_COSTS prices are USD per 1K tokens for models >= 1e-5,
                # per-token for the micro-scaled entries — same rule the
                # company ledger uses (else estimates land 1000x off).
                scale = 1000.0 if price["input"] >= 1e-5 else 1.0
                prompt_tokens = sum(
                    count_tokens(str(m.get("content") or m.get("text") or ""))
                    for m in (getattr(final_ctx, "messages", None) or [])
                    if isinstance(m, dict)
                )
                completion_tokens = count_tokens(str(getattr(final_ctx, "final_reply", None) or ""))
                estimate = round(
                    (prompt_tokens / scale) * price["input"]
                    + (completion_tokens / scale) * price.get("output", price["input"]),
                    6,
                )
                await budget_ledger.record_agent_spend(
                    getattr(final_agent, "company_id", None) or getattr(final_ctx, "company_id", ""),
                    getattr(final_agent, "role", ""),
                    estimate,
                )
        except Exception as exc:
            logger.warning("agent spend record skipped", error=str(exc))

    return final_ctx
