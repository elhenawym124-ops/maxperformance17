"""Dynamic Tool Search (2026 Deferred Tool Discovery).

Allows heavy agents (Store Manager, Executive Assistant, Manager CEO) to search
authorized capabilities by Arabic or English keywords without stuffing 80+
verbose schemas into Turn 1 context.
"""
from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.names import canonical_tool_name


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
    approval_mode="never_require",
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
    q = (input_data.query or "").strip().lower()

    company_skills: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    # 1. Read live DB skills scoped to this company
    if company_id and _db_session.async_session is not None:
        try:
            async with _db_session.async_session() as sess:
                res = await sess.execute(
                    _sa_text(
                        """
                        SELECT id, name, description, enabled, priority, allowed_tools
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
                    if q and q not in f"{sid} {name} {desc}".lower():
                        continue
                    seen_ids.add(sid)
                    company_skills.append({
                        "id": sid,
                        "name": name,
                        "description": desc[:180],
                        "enabled": bool(row.get("enabled", True)),
                        "source": "company",
                    })
        except Exception:
            pass

    # 2. Merge cached tenant skills if DB was unavailable
    if company_id:
        for meta in get_tenant_skills_from_cache(company_id):
            sid = str(meta.get("id") or "")
            if not sid or sid in seen_ids:
                continue
            name = str(meta.get("name") or sid)
            desc = str(meta.get("description") or "")
            if q and q not in f"{sid} {name} {desc}".lower():
                continue
            seen_ids.add(sid)
            company_skills.append({
                "id": sid,
                "name": name,
                "description": desc[:180],
                "enabled": True,
                "source": "company",
            })

    # 3. Built-in / platform catalog skills (never leak other companies' private skills)
    catalog_skills: list[dict[str, Any]] = []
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
            if q and q not in f"{sid} {name} {desc}".lower():
                continue
            seen_ids.add(sid)
            catalog_skills.append({
                "id": sid,
                "name": name,
                "description": desc[:180],
                "source": "catalog",
            })

    return {
        "success": True,
        "company_skills_count": len(company_skills),
        "company_skills": company_skills[:30],
        "catalog_skills_count": len(catalog_skills),
        "catalog_skills": catalog_skills[:30],
    }


list_company_skills_tool = FunctionTool(
    name="list_company_skills",
    description="List existing skills for this company and available platform catalog skills so the agent can inspect what skills exist before proposing a new one.",
    func=list_company_skills,
    input_model=ListCompanySkillsInput,
    approval_mode="never_require",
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
    approval_mode="never_require",
)

TOOLS = [search_tools_tool, list_company_skills_tool, platform_tools_catalog_tool]
__all_tools__ = TOOLS
