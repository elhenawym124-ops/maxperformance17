"""Dynamic Tool Search (2026 Deferred Tool Discovery).

Allows heavy agents (Store Manager, Executive Assistant, Manager CEO) to search
authorized capabilities by Arabic or English keywords without stuffing 80+
verbose schemas into Turn 1 context.
"""
from __future__ import annotations

import re
from typing import Any

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.names import canonical_tool_name
from src.tools.facts import ToolFacts

_log = structlog.get_logger(__name__)

_AR_NORM_MAP = str.maketrans({
    "أ": "ا",
    "إ": "ا",
    "آ": "ا",
    "ة": "ه",
    "ى": "ي",
})
_AR_STRIP_RE = re.compile(r"[\u0640\u064b-\u065f\u0670]")


def _normalize_skill_search_text(text: str) -> str:
    lowered = (text or "").strip().lower()
    stripped = _AR_STRIP_RE.sub("", lowered)
    return stripped.translate(_AR_NORM_MAP)


def _score_skill_match(norm_q: str, terms: list[str], haystack: str) -> int:
    if not norm_q:
        return 1
    norm_haystack = _normalize_skill_search_text(haystack)
    score = 0
    if norm_q in norm_haystack:
        score += 10
    for term in terms:
        if term in norm_haystack:
            score += 2
    return score


class SearchToolsInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    query: str = Field(..., min_length=1, description="Keyword or capability description in Arabic or English (e.g. 'shipping', 'خصم', 'inventory', 'ads')")
    limit: int = Field(default=8, ge=1, le=20, description="Maximum number of matching tools to return")
    agent_role: str | None = Field(default=None, description="Role of the running agent (platform-injected)")
    held_tools: list[str] = Field(default_factory=list, description="Tools the running agent has (platform-injected)")


async def search_tools(input_data: SearchToolsInput) -> dict[str, Any]:
    """Search registered tools by keyword and return concise names, descriptions, and required params."""
    from src.skills.registry import get_skill_registry
    from src.tools.app_bindings import app_slug_for_tool
    from src.tools.app_scope import get_company_app_slugs
    from src.tools.controls import is_tool_blocked
    from src.tools.tool_requests import is_requestable

    q = (input_data.query or "").strip().lower()
    terms = [t for t in q.replace(",", " ").split() if len(t) >= 2]
    held = {canonical_tool_name(name).lower() for name in input_data.held_tools}
    exact = {canonical_tool_name(term).lower() for term in terms}
    registry = get_skill_registry()
    all_tools = registry.get_all_tools()

    scored: list[tuple[int, dict[str, Any]]] = []
    for tool in all_tools:
        name = str(getattr(tool, "name", "") or "")
        mine = canonical_tool_name(name).lower() in held
        if not mine and not is_requestable(name, input_data.agent_role):
            continue
        desc = str(getattr(tool, "description", "") or "")
        haystack = f"{name.lower()} {desc.lower()}"
        score = 0
        if q in name.lower():
            score += 5
        if q in desc.lower():
            score += 3
        for term in terms:
            if term in name.lower():
                score += 2
            elif term in haystack:
                score += 1
        if score <= 0:
            continue

        schema = {}
        im = getattr(tool, "input_model", None)
        if im is not None and hasattr(im, "model_json_schema"):
            try:
                raw_schema = im.model_json_schema()
                props = raw_schema.get("properties", {})
                schema = {
                    "required": raw_schema.get("required", []),
                    "params": [k for k in props.keys() if k != "company_id"],
                }
            except Exception:
                schema = {}

        scored.append((
            score,
            {
                "name": name,
                "description": desc[:180],
                "approval_mode": getattr(tool, "approval_mode", "never_require"),
                **({"yours": True} if mine else {}),
                **schema,
            },
        ))

    # Asked for by name: those alone, not every tool that shares a word with them.
    named = [item for item in scored if canonical_tool_name(item[1]["name"]).lower() in exact]
    scored = named or scored
    limit = max(input_data.limit, len(named))
    scored.sort(key=lambda item: (-item[0], item[1]["name"]))
    active_apps = await get_company_app_slugs(input_data.company_id) or set()
    matches: list[dict[str, Any]] = []
    for _, match in scored:
        if len(matches) == limit:
            break
        if await is_tool_blocked(input_data.company_id, match["name"]):
            continue
        app = app_slug_for_tool(match["name"])
        matches.append({**match, "needs_app": app} if app and app not in active_apps else match)
    return {
        "success": True,
        "query": input_data.query,
        "count": len(matches),
        "tools": matches,
    }


search_tools_tool = FunctionTool(
    name="search_tools",
    description=(
        "Search the platform's tools by exact name or by keyword. Descriptions are mostly in English, so use English keywords. "
        "A result marked yours is ready: call it in your next step. For any other, ask with update_agent_capabilities. "
        "A result with needs_app works only after that app is activated for the company."
    ),
    func=search_tools,
    input_model=SearchToolsInput,
    facts=ToolFacts("البحث في الأدوات", "read"),
)


class ListCompanySkillsInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    query: str = Field(default="", description="Optional Arabic or English filter keyword")
    include_catalog: bool = Field(default=True, description="Include platform catalog skills available to attach")


async def list_company_skills(input_data: ListCompanySkillsInput) -> dict[str, Any]:
    """List skills created for this company and available platform catalog skills."""
    from sqlalchemy import text as _sa_text
    from src.db import session as _db_session
    from src.skills.integration import (
        get_all_skills_metadata,
        get_tenant_skills_from_cache,
    )

    company_id = str(input_data.company_id or "").strip()
    raw_query = (input_data.query or "").strip()
    norm_q = _normalize_skill_search_text(raw_query)
    terms = [t for t in re.split(r"[\s,،]+", norm_q) if len(t) >= 2]

    all_company_skills: list[tuple[dict[str, Any], str]] = []
    seen_ids: set[str] = set()
    db_error: str | None = None

    # 1. Read live DB skills scoped to this company (unfiltered first so we always know true count)
    if company_id and _db_session.async_session is not None:
        try:
            async with _db_session.async_session() as sess:
                res = await sess.execute(
                    _sa_text(
                        """
                        SELECT id, name, description, enabled, priority, allowed_tools, trigger_phrases
                        FROM ai.skills
                        WHERE company_id = :cid
                        ORDER BY priority DESC, updated_at DESC
                        LIMIT 60
                        """
                    ),
                    {"cid": company_id},
                )
                for row in res.mappings().all():
                    sid = str(row.get("id") or "")
                    if not sid or sid in seen_ids:
                        continue
                    name = str(row.get("name") or sid)
                    desc = str(row.get("description") or "")
                    triggers = str(row.get("trigger_phrases") or "")
                    seen_ids.add(sid)
                    all_company_skills.append((
                        {
                            "id": sid,
                            "name": name,
                            "description": desc[:180],
                            "enabled": bool(row.get("enabled", True)),
                            "source": "company",
                        },
                        f"{sid} {name} {desc} {triggers}",
                    ))
        except Exception as exc:
            db_error = str(exc)
            _log.warning("list_company_skills_db_failed", company_id=company_id, error=db_error)

    # 2. Merge cached tenant skills if DB was unavailable or had extras
    if company_id:
        for meta in get_tenant_skills_from_cache(company_id):
            sid = str(meta.get("id") or "")
            if not sid or sid in seen_ids:
                continue
            name = str(meta.get("name") or sid)
            desc = str(meta.get("description") or "")
            triggers = str(meta.get("trigger_phrases") or "")
            seen_ids.add(sid)
            all_company_skills.append((
                {
                    "id": sid,
                    "name": name,
                    "description": desc[:180],
                    "enabled": bool(meta.get("enabled", True)),
                    "source": "company",
                },
                f"{sid} {name} {desc} {triggers}",
            ))

    # 3. Built-in / platform catalog skills (never leak other companies' private skills)
    all_catalog_skills: list[tuple[dict[str, Any], str]] = []
    if input_data.include_catalog:
        for meta in get_all_skills_metadata():
            owner = str(meta.get("company_id") or "").strip()
            if owner and owner != company_id:
                continue
            sid = str(meta.get("id") or "")
            if not sid or sid in seen_ids:
                continue
            name = str(meta.get("name") or sid)
            desc = str(meta.get("description") or "")
            triggers = " ".join(str(t) for t in (meta.get("trigger_phrases") or []))
            seen_ids.add(sid)
            all_catalog_skills.append((
                {
                    "id": sid,
                    "name": name,
                    "description": desc[:180],
                    "source": "catalog",
                },
                f"{sid} {name} {desc} {triggers}",
            ))

    def _filter_items(items: list[tuple[dict[str, Any], str]]) -> tuple[list[dict[str, Any]], bool]:
        if not norm_q:
            return [entry for entry, _ in items], True
        scored: list[tuple[int, int, dict[str, Any]]] = []
        for idx, (entry, haystack) in enumerate(items):
            score = _score_skill_match(norm_q, terms, haystack)
            if score > 0:
                scored.append((score, idx, entry))
        scored.sort(key=lambda item: (-item[0], item[1]))
        return [item[2] for item in scored], bool(scored)

    matched_catalog, catalog_query_matched = _filter_items(all_catalog_skills)
    total_catalog_skills = len(all_catalog_skills)
    shown_catalog = matched_catalog[:30]

    # Never report 0 company skills with success=True when the DB query failed and cache was empty
    if db_error and not all_company_skills:
        return {
            "success": False,
            "error": "تعذر قراءة سجل مهارات الشركة مؤقتاً من قاعدة البيانات — لا تفترض أن العدد صفر وأعد المحاولة.",
            "db_error": db_error,
            "company_skills_count": 0,
            "total_company_skills": 0,
            "company_skills": [],
            "catalog_skills_count": len(shown_catalog),
            "total_catalog_skills": total_catalog_skills,
            "catalog_skills": shown_catalog,
        }

    total_company_skills = len(all_company_skills)
    matched_company, company_query_matched = _filter_items(all_company_skills)

    notes: list[str] = []
    if norm_q and not company_query_matched and total_company_skills > 0:
        # Fallback: surface all company skills so an overly narrow query never causes a false-zero report
        shown_company = [
            {**entry, "matched_query": False}
            for entry, _ in all_company_skills[:30]
        ]
        notes.append(
            f"تنبيه: عبارة البحث '{raw_query}' لم تطابق مهارة بعينها، لكن يوجد {total_company_skills} مهارة مسجلة على الشركة وهي معروضة أعلاه بالكامل."
        )
    else:
        shown_company = matched_company[:30]

    if norm_q and input_data.include_catalog and not catalog_query_matched and total_catalog_skills > 0:
        notes.append(
            f"يوجد {total_catalog_skills} مهارة في كتالوج المنصة (أغلب أوصافها بالإنجليزية — استدعِ الأداة بدون query لاستعراضها)."
        )

    if db_error:
        notes.append("تنبيه: تعذر الوصول لقاعدة البيانات مؤقتاً، تم عرض المهارات من الذاكرة المؤقتة فقط.")

    result: dict[str, Any] = {
        "success": True,
        "company_skills_count": len(shown_company),
        "total_company_skills": total_company_skills,
        "company_skills": shown_company,
        "catalog_skills_count": len(shown_catalog),
        "total_catalog_skills": total_catalog_skills,
        "catalog_skills": shown_catalog,
    }
    if norm_q:
        result["query_applied"] = raw_query
        result["query_matched"] = company_query_matched
        if input_data.include_catalog:
            result["catalog_query_matched"] = catalog_query_matched
    if notes:
        result["note"] = " ".join(notes)
    return result


list_company_skills_tool = FunctionTool(
    name="list_company_skills",
    description=(
        "List existing skills for this company and available platform catalog skills so the agent can inspect what skills exist before proposing a new one. "
        "Omit query (pass empty string '') when auditing or counting all skills on the company. "
        "Never tell the user there are 0 skills if success is false or total_company_skills > 0."
    ),
    func=list_company_skills,
    input_model=ListCompanySkillsInput,
    facts=ToolFacts("استعراض مهارات الشركة", "read", only=("training",)),
)


class PlatformToolsCatalogInput(BaseModel):
    company_id: str = Field(default="", description="Tenant ID (auto-injected)")
    query: str = Field(default="", description="Optional Arabic or English keyword filter")
    role: str = Field(default="", description="Optional role filter (e.g. STORE_DESIGNER, MEDIA_BUYER, STORE_MANAGER)")
    limit: int = Field(default=30, ge=1, le=60, description="Maximum number of tools to return")


async def platform_tools_catalog(
    input_data: PlatformToolsCatalogInput,
    ctx: Any = None,
) -> dict[str, Any]:
    """List platform tools from the registry and role_tools catalog with roles and active status."""
    from src.skills.registry import get_skill_registry
    from src.tools.registry import ROLE_TOOLS, get_tool_names_for_role

    q = (input_data.query or "").strip().lower()
    role_filter = (input_data.role or "").strip().upper()
    caller_role = str(getattr(ctx, "agent_role", None) or "").strip().upper() if ctx is not None else ""
    caller_tools = set(get_tool_names_for_role(caller_role)) if caller_role else set()
    role_map = ROLE_TOOLS

    tool_to_roles: dict[str, list[str]] = {}
    for r_name, r_tools in role_map.items():
        for tname in r_tools or []:
            tool_to_roles.setdefault(str(tname), []).append(str(r_name))

    registry = get_skill_registry()
    items: list[dict[str, Any]] = []
    for tool in registry.get_all_tools():
        name = str(getattr(tool, "name", "") or "")
        if not name:
            continue
        desc = str(getattr(tool, "description", "") or "")
        roles = sorted(set(tool_to_roles.get(name, [])))
        if role_filter and role_filter not in roles:
            continue
        if q and q not in f"{name} {desc} {' '.join(roles)}".lower():
            continue
        items.append({
            "name": name,
            "description": desc[:180],
            "roles": roles,
            "enabledForCurrentRole": name in caller_tools if caller_role else None,
            "approvalMode": getattr(tool, "approval_mode", "never_require"),
        })

    items.sort(key=lambda it: (0 if it.get("enabledForCurrentRole") else 1, it["name"]))
    shown = items[: input_data.limit]
    return {
        "success": True,
        "total": len(items),
        "count": len(shown),
        "callerRole": caller_role or None,
        "tools": shown,
        "note": "لإضافة أداة غير مفعّلة لك، اطلبها بـ update_agent_capabilities وصاحب الحساب يوافق عليها.",
    }


platform_tools_catalog_tool = FunctionTool(
    name="platform_tools_catalog",
    description="Read the platform tool catalog: tool names, short descriptions, eligible roles, approval requirement, and whether enabled for your current role.",
    func=platform_tools_catalog,
    input_model=PlatformToolsCatalogInput,
    facts=ToolFacts("كتالوج أدوات المنصة", "read", unlockable=True),
)

TOOLS = [search_tools_tool, list_company_skills_tool, platform_tools_catalog_tool]
__all_tools__ = TOOLS
