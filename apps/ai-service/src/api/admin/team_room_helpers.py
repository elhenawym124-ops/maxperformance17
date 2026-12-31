from __future__ import annotations

import math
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

_EDUCATION_KEYWORDS: tuple[str, ...] = (
    "طالب", "طلاب", "كورس", "كورسات", "دورة", "دورات", "مجموعة", "حضور", "غياب",
    "امتحان", "اشتراك", "أكاديمية", "اكاديمية", "مركز تعليمي", "تدريس", "معلم",
    "student", "course", "enrollment", "education", "academy",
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
    "COMPETITOR": ("منافس", "منافسين", "سوق", "السوق", "تسعير", "خصم", "أسعار", "competitor", "pricing"),
    "PRICING": (
        "تسعير", "سعر", "أسعار", "اسعار", "خصم", "كوبون", "هامش", "ربحية", "تكلفة",
        "pricing", "price", "discount", "coupon", "margin",
    ),
    "AOV": ("متوسط الطلب", "سلة", "باندل", "باقة", "upsell", "bundle", "aov"),
    "GROWTH": ("نمو", "النمو", "توسع", "قمع", "funnel", "growth"),
    "RETENTION": ("احتفاظ", "ولاء", "نقاط", "استرجاع", "تفعيل", "retention", "loyalty", "winback"),
    "ANALYTICS": ("تحليل", "أداء", "تقرير", "إحصائيات", "إيراد", "أرباح", "analytics", "kpi", "revenue"),
    "EXECUTIVE": ("خطة", "استراتيجية", "قرار", "تقرير تنفيذي", "أولوية", "executive", "strategy"),
    "EDUCATION": _EDUCATION_KEYWORDS,
    "EDUCATION_CENTER": _EDUCATION_KEYWORDS,
    "DENTAL_LAB": (
        "معمل", "معمل أسنان", "أسنان", "اسنان", "تركيبة", "تركيبات", "زركون", "زيركون", "تيجان",
        "دكتور", "حالة أسنان", "طابعة", "تصنيع", "كاد كام", "cad/cam", "فني أسنان", "فني معمل",
        "dental", "lab", "crown", "zircon", "prosthesis", "dental case",
    ),
    "CLINIC": (
        "عيادة", "مريض", "مرضى", "حجز", "كشف", "موعد", "مواعيد", "طبيب", "دكتور", "متابعة طبية",
        "clinic", "patient", "appointment", "doctor", "medical",
    ),
    "AGENCY": (
        "وكالة", "أجينسي", "عميل وكالة", "عملاء الوكالة", "مشروع", "مشاريع", "تسليم", "باقة", "سوشيال",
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
    "BROWSER_COPILOT": (
        "متصفح", "المتصفح", "تبويب", "تصفح", "مساعد المتصفح", "استخراج جدول", "ملء نموذج",
        "browser", "copilot", "extension", "webpage",
    ),
    "ONBOARDING": (
        "إعداد المتجر", "اعداد المتجر", "تهيئة المتجر", "تجهيز المتجر", "تهيئة الحساب", "تفعيل الحساب",
        "ربط القنوات", "خطوات التفعيل", "onboarding", "setup", "walkthrough",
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
    "EDUCATION",
    "EDUCATION_CENTER",
    "HOTEL",
    "HR",
    "BROWSER_COPILOT",
})

_STAGE2_DOMAINS: frozenset[str] = frozenset({
    "MEDIA_BUYER",
    "MARKETING",
    "STORE_DESIGNER",
    "STOREFRONT",
    "STORE_OPS",
    "STORE_MANAGER",
    "PRODUCT",
    "PRODUCT_CREATOR",
    "PRICING",
    "AOV",
    "GROWTH",
    "RETENTION",
    "SALES",
    "EXECUTIVE",
    "AGENCY",
    "ONBOARDING",
})

_READ_ONLY_ROLE_SUFFIXES: tuple[str, ...] = ("_ANALYST", "_AUDITOR", "_MONITOR", "_WATCHER")

# Short ASCII tokens and ambiguous Arabic stems that must match on whole-word boundaries
# (e.g. avoid "hr" inside "three", "ads" inside "leads", "كاد" inside "أكاديمية", "عرض" inside "معرض", "نمو" inside "نموذج").
_BOUNDARY_KEYWORDS: frozenset[str] = frozenset({
    "hr", "ads", "sku", "kpi", "aov", "roas", "cpa", "lab", "meta", "case",
    "كاد", "حالة", "بيع", "عرض", "نمو", "النمو", "سوق", "السوق",
})

_BOUNDARY_PATTERNS: dict[str, re.Pattern[str]] = {}

_FLAGSHIP_MODEL_RE = re.compile(r"(?:gpt-4o|pro|sonnet|opus|\bo1\b|\bo3\b)", re.IGNORECASE)


def _needs_word_boundary(kw: str) -> bool:
    if kw in _BOUNDARY_KEYWORDS:
        return True
    return kw.isascii() and len(kw) <= 4 and " " not in kw and "/" not in kw


def _keyword_matches(kw: str, goal_norm: str) -> bool:
    if not kw or not goal_norm:
        return False
    if _needs_word_boundary(kw):
        pat = _BOUNDARY_PATTERNS.get(kw)
        if pat is None:
            pat = re.compile(rf"(?<!\w){re.escape(kw)}(?!\w)")
            _BOUNDARY_PATTERNS[kw] = pat
        return pat.search(goal_norm) is not None
    return kw in goal_norm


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
    # Check cheap/compact tier BEFORE flagship tier so e.g. "gpt-4o-mini" or "o1-mini" gets cheap pricing.
    if any(k in m for k in ("mini", "nano", "flash", "haiku", "deepseek")):
        in_rate, out_rate = 0.00015, 0.0006
    elif _FLAGSHIP_MODEL_RE.search(m):
        in_rate, out_rate = 0.0025, 0.010
    else:
        in_rate, out_rate = 0.0005, 0.0015
    return round((prompt_tokens / 1000.0) * in_rate + (completion_tokens / 1000.0) * out_rate, 6)


def _finite_nonneg_float(val: Any) -> float | None:
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        f = float(val)
        if math.isfinite(f) and f >= 0:
            return f
    return None


def extract_usage_stats(response: Any, client: Any = None) -> TeamUsageStats | None:
    """Normalize token usage & USD cost from any LLM response object."""
    raw_obj = getattr(response, "usage", None)
    if isinstance(raw_obj, dict):
        raw = raw_obj
    elif raw_obj is not None and hasattr(raw_obj, "model_dump") and callable(raw_obj.model_dump):
        dumped = raw_obj.model_dump()
        raw = dict(dumped) if isinstance(dumped, dict) else None
        if raw is not None:
            raw_extra = getattr(raw_obj, "model_extra", None)
            if isinstance(raw_extra, dict):
                for extra_k in ("cost", "cost_usd", "model"):
                    if extra_k in raw_extra and extra_k not in raw:
                        raw[extra_k] = raw_extra[extra_k]
    else:
        return None
    if not isinstance(raw, dict):
        return None
    prompt_tokens = int(raw.get("prompt_tokens") or raw.get("input_tokens") or raw.get("promptTokenCount") or 0)
    completion_tokens = int(
        raw.get("completion_tokens") or raw.get("output_tokens") or raw.get("candidatesTokenCount") or 0
    )
    total_tokens = int(raw.get("total_tokens") or raw.get("totalTokenCount") or (prompt_tokens + completion_tokens))
    if total_tokens <= 0:
        return None
    model = str(
        raw.get("model")
        or getattr(response, "model", None)
        or getattr(client, "model", None)
        or ""
    ) or None
    cost_f = _finite_nonneg_float(raw.get("cost_usd"))
    if cost_f is None:
        cost_f = _finite_nonneg_float(raw.get("cost"))
    if cost_f is None:
        cost_f = _finite_nonneg_float(getattr(response, "cost", None))
    cost_usd = (
        round(cost_f, 6)
        if cost_f is not None
        else _estimate_cost_usd(model, prompt_tokens, completion_tokens)
    )
    return TeamUsageStats(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
        cost_usd=cost_usd,
        model=model,
    )


def _estimate_text_tokens(text: str) -> int:
    if not text:
        return 0
    # Arabic / non-ASCII scripts average ~0.5 BPE tokens/char vs ~0.25 for ASCII.
    non_ascii = sum(1 for ch in text if ord(ch) > 127)
    ascii_chars = len(text) - non_ascii
    return max(1, round(ascii_chars * 0.25 + non_ascii * 0.5))


def estimate_stream_usage(prompt: str, output_text: str, client: Any = None) -> TeamUsageStats:
    """Fallback token estimator when a streaming client does not emit usage metadata."""
    prompt_tokens = max(1, _estimate_text_tokens(prompt or ""))
    completion_tokens = max(1, _estimate_text_tokens(output_text or ""))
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
    raw = (role_name or "").strip()
    upper = raw.upper()
    if upper in roles_map:
        return roles_map[upper]
    alias = CATEGORY_DOMAIN_ALIASES.get(raw) or CATEGORY_DOMAIN_ALIASES.get(upper)
    if alias:
        alias_upper = alias.upper()
        if alias_upper in roles_map:
            return roles_map[alias_upper]
        for role_key in sorted(roles_map):
            spec = roles_map[role_key]
            if spec.domain.upper() == alias_upper:
                return spec
    return None


def _is_stage2_candidate(candidate: TeamAgentCandidate, spec: RoleSpec | None, write_tools: set[str]) -> bool:
    role_upper = (candidate.role or "").strip().upper()
    spec_name_upper = (spec.name if spec else "").strip().upper()
    domain = (spec.domain if spec else candidate.role or "").strip().upper()

    # 1. Explicit read-only specialist roles (e.g. CONTENT_ANALYST, AOV_ANALYST, AOV_AUDITOR, STOCK_TARGET_MONITOR)
    if any(
        name.endswith(_READ_ONLY_ROLE_SUFFIXES)
        for name in (role_upper, spec_name_upper)
        if name
    ):
        return False

    # 2. Explicit candidate toolset with zero write tools -> Stage 1 (read-only)
    cand_tools = set(candidate.tools or ())
    if write_tools and cand_tools and not (cand_tools & write_tools):
        return False

    # 3. Role / domain classification (specific role takes precedence over generic domain)
    if role_upper in _STAGE1_DOMAINS:
        return False
    if role_upper in _STAGE2_DOMAINS or domain in _STAGE2_DOMAINS:
        return True
    if domain in _STAGE1_DOMAINS:
        return False

    # 4. Fallback heuristic on deduplicated toolset
    tools = cand_tools | (set(spec.tools) if spec else set())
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
    domain = (spec.domain if spec else candidate.role or "").strip().upper()
    role_upper = (candidate.role or "").strip().upper()
    lookup_keys = list(dict.fromkeys(k for k in (domain, role_upper) if k))

    # 1. Domain & role keywords (deduplicated across domain + candidate.role)
    domain_kws: list[str] = []
    for key in lookup_keys:
        domain_kws.extend(_DOMAIN_KEYWORDS.get(key, ()))
    for kw in dict.fromkeys(domain_kws):
        if _keyword_matches(kw, goal_norm):
            score += 3.0

    # 2. Manifest label + playbook title + role aliases
    manifest_tokens: list[str] = []
    if spec:
        manifest_tokens.extend(re.findall(r"[\w\u0600-\u06FF]{3,}", _normalize_text(spec.label)))
        manifest_tokens.extend(re.findall(r"[\w\u0600-\u06FF]{3,}", _normalize_text(spec.playbook_title)))

    effective_domains = set(lookup_keys)
    if "EDUCATION" in effective_domains:
        effective_domains.add("EDUCATION_CENTER")
    if "EDUCATION_CENTER" in effective_domains:
        effective_domains.add("EDUCATION")

    for alias_key, alias_domain in CATEGORY_DOMAIN_ALIASES.items():
        if alias_domain.upper() in effective_domains and _keyword_matches(_normalize_text(alias_key), goal_norm):
            score += 3.5

    for tok in set(manifest_tokens):
        if len(tok) >= 3 and _keyword_matches(tok, goal_norm):
            score += 1.5

    # 3. Candidate own name, description, tools
    cand_text = _normalize_text(f"{candidate.name} {candidate.role} {candidate.description}")
    for tok in set(re.findall(r"[\w\u0600-\u06FF]{3,}", cand_text)):
        if _keyword_matches(tok, goal_norm):
            score += 1.2

    for tool_name in candidate.tools[:15]:
        for seg in tool_name.lower().split("_"):
            if len(seg) >= 4 and _keyword_matches(seg, goal_norm):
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
    known_ids = failed_ids | succeeded_ids | {t.agent_id for t in body.remaining_tasks}
    dead_ids = set(failed_ids)
    skip_set: set[str] = set()

    changed = True
    while changed:
        changed = False
        for task in body.remaining_tasks:
            if task.agent_id in skip_set:
                continue
            deps = [d for d in (task.depends_on or []) if d in known_ids]
            if deps and all(d in dead_ids for d in deps):
                skip_set.add(task.agent_id)
                dead_ids.add(task.agent_id)
                changed = True

    skip_ids = [t.agent_id for t in body.remaining_tasks if t.agent_id in skip_set]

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
