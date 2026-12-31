from __future__ import annotations

import re
from typing import Any

from src.agents.role_registry import CATEGORY_DOMAIN_ALIASES, RoleSpec, all_roles
from src.api.admin.agents_schemas import (
    TeamAgentCandidate,
    TeamPlannedTask,
    TeamPlanRequest,
    TeamPlanResponse,
    TeamUsageStats,
    TeamWaveReviewRequest,
    TeamWaveReviewResponse,
)

# Multi-vertical domain keywords (Arabic + English) covering all 40 roles in roles.manifest.yaml
_DOMAIN_KEYWORDS: dict[str, tuple[str, ...]] = {
    "INVENTORY": ("مخزون", "راكد", "نواقص", "كمية", "مخزن", "منتجات", "sku", "stock", "inventory"),
    "MEDIA_BUYER": ("إعلان", "اعلان", "حملة", "حملات", "فيسبوك", "تيك توك", "ميزانية", "roas", "cpa", "ads", "meta"),
    "MARKETING": ("تسويق", "محتوى", "عرض", "عروض", "بوست", "سوشيال", "كابشن", "campaign", "marketing"),
    "CONTENT_ANALYST": ("تحليل محتوى", "تفاعل", "مشاهدات", "ريلز", "content", "engagement"),
    "STORE_DESIGNER": ("تصميم", "متجر", "صفحة هبوط", "بانر", "ثيم", "واجهة", "landing", "theme", "storefront"),
    "SALES": ("مبيعات", "عملاء", "إغلاق", "تحويل", "أوردر", "بيع", "sales", "conversion"),
    "SUPPORT": ("دعم", "شكاوى", "استفسار", "رسائل", "ردود", "تذاكر", "support", "ticket"),
    "OPERATIONS": ("طلبات", "شحن", "تأكيد", "مرتجع", "توصيل", "بوالص", "shipping", "orders", "returns"),
    "STORE_OPS": ("متجر", "تشغيل", "إدارة المتجر", "كتالوج", "منتج", "store", "catalog"),
    "COMPETITOR": ("منافس", "منافسين", "سوق", "تسعير", "خصم", "أسعار", "competitor", "pricing"),
    "AOV": ("متوسط الطلب", "سلة", "باندل", "باقة", "upsell", "bundle", "aov"),
    "GROWTH": ("نمو", "توسع", "قمع", "funnel", "growth"),
    "RETENTION": ("احتفاظ", "ولاء", "نقاط", "استرجاع", "تفعيل", "retention", "loyalty", "winback"),
    "ANALYTICS": ("تحليل", "أداء", "تقرير", "إحصائيات", "إيراد", "أرباح", "analytics", "kpi", "revenue"),
    "EXECUTIVE": ("خطة", "استراتيجية", "قرار", "تقرير تنفيذي", "أولوية", "executive", "strategy"),
    "EDUCATION_CENTER": (
        "طالب", "طلاب", "كورس", "كورسات", "دورة", "دورات", "مجموعة", "حضور", "غياب",
        "امتحان", "اشتراك", "أكاديمية", "مركز تعليمي", "تدريس", "معلم", "student", "course", "enrollment", "education",
    ),
    "DENTAL_LAB": (
        "معمل", "أسنان", "اسنان", "تركيبة", "تركيبات", "زركون", "زيركون", "تيجان", "دكتور", "حالة",
        "طابعة", "تصنيع", "كاد", "فني", "dental", "lab", "crown", "zircon", "prosthesis", "case",
    ),
    "CLINIC": (
        "عيادة", "مريض", "مرضى", "حجز", "كشف", "موعد", "مواعيد", "طبيب", "دكتور", "متابعة طبية",
        "clinic", "patient", "appointment", "doctor", "medical",
    ),
    "AGENCY": (
        "وكالة", "أجينسي", "عميل", "عملاء الوكالة", "مشروع", "مشاريع", "تسليم", "باقة", "سوشيال",
        "agency", "client", "retainer", "deliverable", "account",
    ),
    "HOTEL": (
        "فندق", "غرفة", "غرف", "حجز", "إقامة", "نزيل", "نزلاء", "إشغال", "موسم",
        "hotel", "room", "booking", "guest", "occupancy", "check-in",
    ),
    "HR": (
        "موظف", "موظفين", "موارد بشرية", "رواتب", "مرتبات", "حضور وانصراف", "إجازة", "توظيف", "مقابلة",
        "hr", "payroll", "employee", "attendance", "leave", "recruit",
    ),
    "PRODUCT": ("منتج", "منتجات", "وصف", "تصنيف", "كتالوج", "product", "catalog"),
    "STOREFRONT": ("واجهة", "متجر", "قالب", "تصميم", "storefront", "theme"),
}

_STAGE1_DOMAINS: frozenset[str] = frozenset({
    "INVENTORY",
    "COMPETITOR",
    "ANALYTICS",
    "CONTENT_ANALYST",
    "SUPPORT",
    "OPERATIONS",
    "CLINIC",
    "DENTAL_LAB",
    "EDUCATION_CENTER",
    "HOTEL",
    "HR",
})

_STAGE2_DOMAINS: frozenset[str] = frozenset({
    "MEDIA_BUYER",
    "MARKETING",
    "STORE_DESIGNER",
    "STOREFRONT",
    "AOV",
    "GROWTH",
    "RETENTION",
    "SALES",
    "EXECUTIVE",
    "AGENCY",
})


def _get_write_tool_names() -> set[str]:
    try:
        from src.tools.registry import DIRECT_WRITE_TOOL_NAMES, WRITE_TOOL_NAMES

        return set(WRITE_TOOL_NAMES) | set(DIRECT_WRITE_TOOL_NAMES)
    except Exception:
        return set()


def _estimate_cost_usd(model: str | None, prompt_tokens: int, completion_tokens: int) -> float:
    if prompt_tokens <= 0 and completion_tokens <= 0:
        return 0.0
    m = (model or "").lower()
    if any(k in m for k in ("pro", "sonnet", "opus", "gpt-4o", "o1", "o3")):
        in_rate, out_rate = 0.0025, 0.010
    elif any(k in m for k in ("deepseek", "flash", "mini", "haiku", "nano")):
        in_rate, out_rate = 0.00015, 0.0006
    else:
        in_rate, out_rate = 0.0005, 0.0015
    return round((prompt_tokens / 1000.0) * in_rate + (completion_tokens / 1000.0) * out_rate, 6)


def extract_usage_stats(response: Any, client: Any = None) -> TeamUsageStats | None:
    """Normalize token usage & USD cost from any LLM response object."""
    raw = getattr(response, "usage", None)
    if not isinstance(raw, dict):
        return None
    prompt_tokens = int(raw.get("prompt_tokens") or raw.get("input_tokens") or raw.get("promptTokenCount") or 0)
    completion_tokens = int(
        raw.get("completion_tokens") or raw.get("output_tokens") or raw.get("candidatesTokenCount") or 0
    )
    total_tokens = int(raw.get("total_tokens") or raw.get("totalTokenCount") or (prompt_tokens + completion_tokens))
    if total_tokens <= 0:
        return None
    model = str(raw.get("model") or getattr(client, "model", None) or "") or None
    cost_val = raw.get("cost_usd")
    cost_usd = (
        round(float(cost_val), 6)
        if isinstance(cost_val, (int, float)) and float(cost_val) >= 0
        else _estimate_cost_usd(model, prompt_tokens, completion_tokens)
    )
    return TeamUsageStats(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
        cost_usd=cost_usd,
        model=model,
    )


def estimate_stream_usage(prompt: str, output_text: str, client: Any = None) -> TeamUsageStats:
    """Fallback token estimator when a streaming client does not emit usage metadata."""
    prompt_tokens = max(1, len(prompt or "") // 4)
    completion_tokens = max(1, len(output_text or "") // 4)
    total_tokens = prompt_tokens + completion_tokens
    model = str(getattr(client, "model", None) or "") or None
    return TeamUsageStats(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
        cost_usd=_estimate_cost_usd(model, prompt_tokens, completion_tokens),
        model=model,
    )


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def _resolve_role_spec(role_name: str, roles_map: dict[str, RoleSpec]) -> RoleSpec | None:
    upper = (role_name or "").strip().upper()
    if upper in roles_map:
        return roles_map[upper]
    alias = CATEGORY_DOMAIN_ALIASES.get(role_name.strip()) or CATEGORY_DOMAIN_ALIASES.get(upper)
    if alias:
        for spec in roles_map.values():
            if spec.domain.upper() == alias.upper():
                return spec
    return None


def _is_stage2_candidate(candidate: TeamAgentCandidate, spec: RoleSpec | None, write_tools: set[str]) -> bool:
    domain = (spec.domain if spec else candidate.role or "").upper()
    if domain in _STAGE2_DOMAINS:
        return True
    if domain in _STAGE1_DOMAINS:
        return False
    tools = list(candidate.tools or []) + (list(spec.tools) if spec else [])
    if not tools:
        return False
    write_count = sum(1 for t in tools if t in write_tools)
    return write_count > 0 and write_count >= (len(tools) / 2.0)


def _score_candidate(
    goal_norm: str,
    candidate: TeamAgentCandidate,
    spec: RoleSpec | None,
) -> float:
    score = 0.0
    domain = (spec.domain if spec else candidate.role or "").upper()

    # 1. Domain keywords
    for kw in _DOMAIN_KEYWORDS.get(domain, ()):
        if kw in goal_norm:
            score += 3.0

    # 2. Manifest label + playbook title + role aliases
    manifest_tokens: list[str] = []
    if spec:
        manifest_tokens.extend(re.findall(r"[\w\u0600-\u06FF]{3,}", _normalize_text(spec.label)))
        manifest_tokens.extend(re.findall(r"[\w\u0600-\u06FF]{3,}", _normalize_text(spec.playbook_title)))
    for alias_key, alias_domain in CATEGORY_DOMAIN_ALIASES.items():
        if alias_domain.upper() == domain and _normalize_text(alias_key) in goal_norm:
            score += 3.5

    for tok in set(manifest_tokens):
        if len(tok) >= 3 and tok in goal_norm:
            score += 1.5

    # 3. Candidate own name, description, tools
    cand_text = _normalize_text(f"{candidate.name} {candidate.role} {candidate.description}")
    for tok in set(re.findall(r"[\w\u0600-\u06FF]{3,}", cand_text)):
        if tok in goal_norm:
            score += 1.2

    for tool_name in candidate.tools[:15]:
        for seg in tool_name.lower().split("_"):
            if len(seg) >= 4 and seg in goal_norm:
                score += 1.0

    return score


def build_manifest_fallback_plan(body: TeamPlanRequest) -> TeamPlanResponse:
    """Manifest-driven deterministic DAG planner across all 40 MaxP verticals (fallback when LLM fails)."""
    candidates = body.agents or []
    if not candidates:
        return TeamPlanResponse(rationale="", tasks=[], source="fallback")

    roles_map = all_roles()
    write_tools = _get_write_tool_names()
    goal_norm = _normalize_text(body.goal)
    valid_by_id = {c.id: c for c in candidates}
    requested = [aid for aid in (body.requested_agent_ids or []) if aid in valid_by_id]

    if requested:
        selected = [valid_by_id[aid] for aid in dict.fromkeys(requested)]
    else:
        scored: list[tuple[float, int, TeamAgentCandidate]] = []
        for idx, cand in enumerate(candidates):
            spec = _resolve_role_spec(cand.role, roles_map)
            scored.append((_score_candidate(goal_norm, cand, spec), -idx, cand))
        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
        matched = [cand for sc, _, cand in scored if sc > 0][: body.max_agents]
        if matched:
            selected = matched
        else:
            selected = [cand for _, _, cand in scored[: min(3, body.max_agents)]]

    stage1_ids: list[str] = []
    stage2_ids: list[str] = []
    specs_by_id: dict[str, RoleSpec | None] = {}

    for cand in selected:
        spec = _resolve_role_spec(cand.role, roles_map)
        specs_by_id[cand.id] = spec
        if _is_stage2_candidate(cand, spec, write_tools):
            stage2_ids.append(cand.id)
        else:
            stage1_ids.append(cand.id)

    tasks: list[TeamPlannedTask] = []
    for cand in selected:
        spec = specs_by_id.get(cand.id)
        role_label = spec.label if spec else (cand.role or cand.name)
        is_stage2 = cand.id in stage2_ids
        deps = list(stage1_ids) if (is_stage2 and stage1_ids) else []
        title = (
            f"تنفيذ وتوصية — {cand.name}"
            if is_stage2
            else f"تحليل وبيانات — {cand.name}"
        )[:140]
        if deps:
            subtask = (
                f"اعتمادًا على بيانات الموجة الأولى، نفّذ دورك كـ ({role_label}) لتحقيق هدف المدير "
                f"واستخدم أدواتك لتقديم خطة وإجراءات عملية: {body.goal[:800]}"
            )
        else:
            subtask = (
                f"استخدم أدواتك الفعلية بصفتك ({role_label}) لجمع البيانات والحقائق الدقيقة "
                f"اللازمة لتحقيق هدف المدير: {body.goal[:800]}"
            )
        tasks.append(
            TeamPlannedTask(
                agent_id=cand.id,
                title=title,
                subtask=subtask[:1200],
                depends_on=deps,
            )
        )

    rationale = (
        f"تشكيل تلقائي مبني على سجل الأدوار ({len(selected)} وكلاء، "
        f"{'موجتان: بيانات ثم تنفيذ' if stage1_ids and stage2_ids else 'موجة متوازية'})."
    )
    return TeamPlanResponse(rationale=rationale, tasks=tasks, source="fallback")


def deterministic_wave_review(body: TeamWaveReviewRequest) -> TeamWaveReviewResponse | None:
    """Fast deterministic gate before invoking LLM wave review: skip tasks whose upstream dependencies all failed."""
    if not body.remaining_tasks:
        return TeamWaveReviewResponse(
            action="continue",
            reason="لا توجد مهام متبقية.",
            source="deterministic",
        )

    failed_ids = {c.agent_id for c in body.completed_contributions if c.failed}
    succeeded_ids = {c.agent_id for c in body.completed_contributions if not c.failed}
    skip_ids: list[str] = []

    for task in body.remaining_tasks:
        deps = [d for d in (task.depends_on or []) if d in failed_ids or d in succeeded_ids]
        if deps and all(d in failed_ids for d in deps):
            skip_ids.append(task.agent_id)

    if skip_ids and len(skip_ids) == len(body.remaining_tasks):
        return TeamWaveReviewResponse(
            action="halt_early",
            reason="تم إيقاف الموجات المتبقية لأن جميع مهام الاعتماد السابقة فشلت.",
            skip_agent_ids=skip_ids,
            source="deterministic",
        )

    if skip_ids:
        return TeamWaveReviewResponse(
            action="adjust",
            reason="تم تخطي المهام التي فشلت جميع اعتمادياتها السابقة.",
            skip_agent_ids=skip_ids,
            source="deterministic",
        )

    return None
