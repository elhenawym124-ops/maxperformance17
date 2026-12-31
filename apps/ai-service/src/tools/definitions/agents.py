from __future__ import annotations

from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.tools.definitions._helpers import _write_result
from src.tools.names import canonical_tool_name

logger = structlog.get_logger(__name__)

# Canonical mapping when an agent passes only `role` without `template_slug`.
ROLE_TO_TEMPLATE_SLUG: dict[str, str] = {
    "EXECUTIVE_ASSISTANT": "executive-assistant-agent",
    "STORE_MANAGER": "store-manager-agent",
    "MEDIA_BUYER": "facebook-media-buyer-agent",
    "MARKETING": "marketing-agent",
    "SALES": "sales-agent",
    "SALES_REP": "sales-rep-v2-agent",
    "SMART_SELLER": "smart-seller-agent",
    "SUPPORT": "support-agent",
    "WHATSAPP_SUPPORT": "whatsapp-support-agent",
    "FACEBOOK_SALES_SUPPORT": "facebook-sales-support-agent",
    "SAS_SALES": "sas-sales-agent",
    "ORDER": "order-agent",
    "ORDER_CONFIRMATION": "order-confirmation-agent",
    "VOICE_ORDER_CONFIRMATION": "voice-order-confirmation-agent",
    "SHIPPING": "shipping-agent",
    "INVENTORY": "inventory-pricing-agent",
    "PRODUCT_CREATOR": "product-creator-agent",
    "COMPETITOR": "competitor-analysis",
    "AOV_SPECIALIST": "aov-specialist-agent",
    "GROWTH_DIRECTOR": "growth-retention-director-agent",
    "STOCK_TARGET_MONITOR": "stock-target-monitor-agent",
    "BROWSER_COPILOT": "browser-copilot-agent",
    "HR_ASSISTANT": "hr-assistant-agent",
    "MEDICAL_CENTER": "medical-center-agent",
    "MEDICAL_CENTER_MANAGER": "medical-center-manager",
    "DENTAL": "dental-care-specialist",
    "MEDICAL_LAB": "medical-lab-analyst",
    "MENTAL_HEALTH": "mental-health-counselor",
    "PHYSIOTHERAPY": "physio-coordinator",
    "AESTHETIC": "aesthetic-advisor",
    "EDUCATION_CENTER": "education-center-agent",
    "HOTEL": "hotel-agent",
    "CUSTOM": "blank",
}

# Tools a newly spawned custom agent may NOT self-grant via agent_spawn (No Privilege Escalation).
_FORBIDDEN_SPAWN_TOOL_PREFIXES: tuple[str, ...] = ("hr_", "payroll_", "internal_")
_FORBIDDEN_SPAWN_TOOLS: frozenset[str] = frozenset({
    "agent_spawn",
    "unlock_advanced_tools",
    "agency_execute_client_ad_action",
    "agency_execute_pending_actions",
})

# Roles permitted to inspect the platform Marketplace catalog (beyond their own company team).
_CATALOG_ALLOWED_ROLES: frozenset[str] = frozenset({
    "EXECUTIVE_ASSISTANT",
    "STORE_MANAGER",
    "CEO",
    "MEDIA_BUYER",
    "MARKETING",
    "GROWTH_DIRECTOR",
    "MEDICAL_CENTER_MANAGER",
})

MAX_CATALOG_RESULTS = 12


class AgentDirectoryInput(BaseModel):
    action: Literal["team", "catalog", "inspect"] = Field(
        default="team",
        description=(
            "'team': list active AI agents already hired in this company; "
            "'catalog': search available MaxP Marketplace agents (with pricing, tier, hired status, required apps); "
            "'inspect': get the full Agent Card (capabilities, tools, channels, status) for one agent by id, role, or slug."
        ),
    )
    query: str | None = Field(
        default=None,
        description="Optional Arabic or English search keywords (e.g. 'شحن', 'إعلانات', 'media buyer', 'AOV').",
    )
    category: str | None = Field(
        default=None,
        description="Optional catalog category filter (executive, sales, operations, marketing, growth, healthcare, education, hospitality, hr).",
    )
    agent_ref: str | None = Field(
        default=None,
        description="Agent ID, template slug, role, or name for action='inspect'.",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    agent_role: str | None = Field(default=None, description="Caller role (auto-injected)")


class AgentSpawnInput(BaseModel):
    template_slug: str | None = Field(
        default=None,
        description=(
            "MaxP Marketplace agent template slug from agent_directory(action='catalog'), "
            "e.g. 'facebook-media-buyer-agent', 'shipping-agent', 'aov-specialist-agent', or 'blank' for a custom agent."
        ),
    )
    name: str | None = Field(default=None, description="Display name for the agent (optional when using template_slug)")
    role: str | None = Field(default=None, description="Agent role (e.g. MEDIA_BUYER, SHIPPING, SALES, SUPPORT, CUSTOM)")
    description: str | None = Field(default=None, description="Brief role summary for the new agent")
    instructions: str | None = Field(default=None, description="Custom soul/instructions (mainly for custom/'blank' agents)")
    allowed_tools: list[str] | None = Field(
        default=None,
        description="Optional tool allowlist for custom agents (validated against safe non-privileged tools)",
    )
    channels: list[str] | None = Field(default=None, description="Optional channels (e.g. ['dashboard', 'whatsapp'])")
    department: str | None = Field(default=None, description="Optional department key (executive, sales, support, inventory, marketing, operations, hr)")
    model: str | None = Field(default=None, description="Optional model override")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    approved: bool = Field(default=False, description="Trusted approval execution flag (set only by ApprovalService)")


class AgentHandoffToInput(BaseModel):
    target_role: str = Field(description="Role of the agent to transfer to")
    reason: str = Field(description="Brief reason for the transfer")
    context: str | None = Field(default=None, description="Key information to pass")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def _load_company_team(company_id: str) -> list[dict[str, Any]]:
    """Read company's active/paused hired agents from DB first, merged with in-memory registry."""
    by_id: dict[str, dict[str, Any]] = {}

    try:
        import src.db.session as _db_mod
        from src.db.repo.agent_repo import AgentRepository

        sf = getattr(_db_mod, "async_session", None)
        if sf is not None:
            async with sf() as session:
                repo = AgentRepository(session)
                db_agents = await repo.list_agents(company_id)
                for a in db_agents:
                    if str(a.status or "").upper() == "ARCHIVED":
                        continue
                    tools = list(a.allowed_tools or [])
                    by_id[a.id] = {
                        "id": a.id,
                        "name": a.name,
                        "role": str(a.role or "UNKNOWN").upper(),
                        "template_slug": a.template_slug,
                        "status": str(a.status or "ACTIVE").upper(),
                        "channels": list(a.channels or []),
                        "description": (a.description or "")[:180],
                        "tool_count": len(tools),
                        "tools": tools,
                        "source": "db",
                    }
    except Exception as exc:
        logger.debug("agent_directory_db_read_failed", company_id=company_id, error=str(exc))

    try:
        from src.services.agent_registry import get_agent_registry

        for aid, a_obj, tool_names in get_agent_registry().list_agents(company_id):
            if aid in by_id:
                if not by_id[aid]["tools"] and tool_names:
                    by_id[aid]["tools"] = list(tool_names)
                    by_id[aid]["tool_count"] = len(tool_names)
                continue
            by_id[aid] = {
                "id": aid,
                "name": getattr(a_obj, "name", aid),
                "role": str(getattr(a_obj, "role", "UNKNOWN") or "UNKNOWN").upper(),
                "template_slug": getattr(a_obj, "template_slug", None),
                "status": "ACTIVE",
                "channels": list(getattr(a_obj, "allowed_channels", []) or []),
                "description": "",
                "tool_count": len(tool_names),
                "tools": list(tool_names),
                "source": "memory",
            }
    except Exception as exc:
        logger.debug("agent_directory_registry_read_failed", company_id=company_id, error=str(exc))

    team = list(by_id.values())
    team.sort(key=lambda item: (item["status"] != "ACTIVE", item["role"], item["name"]))
    return team


async def _load_marketplace_catalog(company_id: str, team: list[dict[str, Any]]) -> dict[str, Any]:
    """Fetch live MaxP Agent Marketplace catalog from Node backend; fall back to DB/disk templates."""
    try:
        from src.tools.backend_client import get_backend_client

        raw = await get_backend_client().get_agent_marketplace_catalog(company_id)
        if isinstance(raw, dict) and isinstance(raw.get("agents"), list):
            return {
                "source": "marketplace_api",
                "wallet_balance": raw.get("walletBalance"),
                "agents": raw.get("agents") or [],
                "stats": raw.get("stats") or {},
            }
    except Exception as exc:
        logger.warning("agent_directory_marketplace_api_fallback", company_id=company_id, error=str(exc))

    # Fallback: read AgentTemplate rows from DB or disk manifests
    hired_slugs = {t.get("template_slug") for t in team if t.get("template_slug")}
    hired_roles = {t.get("role") for t in team if t.get("role")}
    templates_out: list[dict[str, Any]] = []

    try:
        from sqlalchemy import select
        import src.db.session as _db_mod
        from src.db.models.agent import AgentTemplate

        sf = getattr(_db_mod, "async_session", None)
        if sf is not None:
            async with sf() as session:
                res = await session.execute(
                    select(AgentTemplate).where(AgentTemplate.is_active.is_(True))
                )
                for tpl in res.scalars().all():
                    templates_out.append({
                        "slug": tpl.slug,
                        "name": tpl.name,
                        "role": str(tpl.role or "").upper(),
                        "position": tpl.name,
                        "summary": (tpl.instructions_soul or "")[:180],
                        "category": "general",
                        "kind": "solo",
                        "tier": "free",
                        "priceMonthly": 0,
                        "channels": list(tpl.channels or []),
                        "allowedTools": list(tpl.allowed_tools or []),
                        "isHired": tpl.slug in hired_slugs or str(tpl.role or "").upper() in hired_roles,
                        "prerequisiteMet": True,
                        "requiredAppSlug": None,
                    })
    except Exception as exc:
        logger.debug("agent_directory_db_templates_fallback_failed", error=str(exc))

    if not templates_out:
        try:
            from src.agents.loader import _discover_templates

            for tpl in _discover_templates():
                slug = str(tpl.get("slug") or "")
                role = str(tpl.get("role") or "").upper()
                templates_out.append({
                    "slug": slug,
                    "name": tpl.get("name") or slug,
                    "role": role,
                    "position": tpl.get("name") or slug,
                    "summary": (tpl.get("instructions_soul") or "")[:180],
                    "category": "general",
                    "kind": "solo",
                    "tier": "free",
                    "priceMonthly": 0,
                    "channels": list(tpl.get("channels") or []),
                    "allowedTools": list(tpl.get("allowed_tools") or []),
                    "isHired": slug in hired_slugs or role in hired_roles,
                    "prerequisiteMet": True,
                    "requiredAppSlug": None,
                })
        except Exception as exc:
            logger.debug("agent_directory_disk_templates_fallback_failed", error=str(exc))

    return {
        "source": "templates_fallback",
        "wallet_balance": None,
        "agents": templates_out,
        "stats": {"total": len(templates_out), "hiredCount": sum(1 for a in templates_out if a.get("isHired"))},
    }


def _matches_query(haystack: str, query: str) -> bool:
    if not query:
        return True
    q = query.strip().lower()
    if not q:
        return True
    h = haystack.lower()
    if q in h:
        return True
    tokens = [tok for tok in q.split() if len(tok) >= 2]
    return bool(tokens) and any(tok in h for tok in tokens)


async def agent_directory(input_data: AgentDirectoryInput) -> dict[str, Any]:
    """Progressive discovery tool for hired company colleagues and MaxP Marketplace agents."""
    company_id = (input_data.company_id or "").strip()
    if not company_id:
        return {"success": False, "error": "company_id is required"}

    action = (input_data.action or "team").strip().lower()
    query = (input_data.query or "").strip()
    category = (input_data.category or "").strip().lower()
    caller_role = (input_data.agent_role or "").strip().upper()

    team = await _load_company_team(company_id)

    if action == "team":
        filtered = []
        for member in team:
            haystack = " ".join([
                member["name"],
                member["role"],
                member.get("template_slug") or "",
                member.get("description") or "",
                " ".join(member.get("channels") or []),
            ])
            if _matches_query(haystack, query):
                filtered.append({
                    "id": member["id"],
                    "name": member["name"],
                    "role": member["role"],
                    "template_slug": member.get("template_slug"),
                    "status": member["status"],
                    "channels": member.get("channels") or [],
                    "description": member.get("description") or "",
                    "tool_count": member["tool_count"],
                })
        return {
            "success": True,
            "action": "team",
            "agents": filtered,
            "count": len(filtered),
            "total_hired": len(team),
        }

    if action == "catalog":
        if caller_role and caller_role not in _CATALOG_ALLOWED_ROLES:
            return {
                "success": False,
                "action": "catalog",
                "error": (
                    f"عرض كتالوج سوق الوكلاء متاح للأدوار الإدارية والتنفيذية فقط (دورك الحالي: {caller_role}). "
                    "يمكنك استخدام action='team' لمعرفة زملائك المعيّنين في المتجر."
                ),
            }

        catalog = await _load_marketplace_catalog(company_id, team)
        matches = []
        for entry in catalog.get("agents") or []:
            entry_cat = str(entry.get("category") or "").lower()
            if category and category != "all" and entry_cat != category:
                continue
            haystack = " ".join([
                str(entry.get("slug") or ""),
                str(entry.get("name") or ""),
                str(entry.get("role") or ""),
                str(entry.get("position") or ""),
                str(entry.get("summary") or ""),
                entry_cat,
                str(entry.get("kind") or ""),
            ])
            if not _matches_query(haystack, query):
                continue
            matches.append({
                "slug": entry.get("slug"),
                "name": entry.get("name"),
                "role": str(entry.get("role") or "").upper(),
                "position": entry.get("position") or "",
                "summary": (entry.get("summary") or "")[:180],
                "category": entry_cat,
                "kind": entry.get("kind") or "solo",
                "tier": entry.get("tier") or "free",
                "price_monthly": entry.get("priceMonthly", 0),
                "is_hired": bool(entry.get("isHired")),
                "hired_agent_id": entry.get("hiredAgentId"),
                "prerequisite_met": entry.get("prerequisiteMet", True),
                "required_app_slug": entry.get("requiredAppSlug"),
                "channels": entry.get("channels") or [],
                "squad_members": entry.get("squadMembers") or [],
            })
            if len(matches) >= MAX_CATALOG_RESULTS:
                break

        return {
            "success": True,
            "action": "catalog",
            "source": catalog.get("source"),
            "wallet_balance": catalog.get("wallet_balance"),
            "matches": matches,
            "count": len(matches),
            "total_available": len(catalog.get("agents") or []),
            "hired_count": len(team),
        }

    if action == "inspect":
        ref = (input_data.agent_ref or query or "").strip()
        if not ref:
            return {"success": False, "action": "inspect", "error": "يرجى تمرير agent_ref (معرّف الوكيل أو الدور أو الـ slug)."}
        ref_lower = ref.lower()
        ref_upper = ref.upper()

        hired_match = next(
            (
                m for m in team
                if m["id"] == ref
                or m["role"] == ref_upper
                or (m.get("template_slug") or "").lower() == ref_lower
                or ref_lower in m["name"].lower()
            ),
            None,
        )

        catalog_match = None
        if not caller_role or caller_role in _CATALOG_ALLOWED_ROLES:
            catalog = await _load_marketplace_catalog(company_id, team)
            catalog_match = next(
                (
                    e for e in (catalog.get("agents") or [])
                    if str(e.get("slug") or "").lower() == ref_lower
                    or str(e.get("role") or "").upper() == ref_upper
                    or ref_lower in str(e.get("name") or "").lower()
                ),
                None,
            )

        if not hired_match and not catalog_match:
            return {
                "success": False,
                "action": "inspect",
                "error": f"لم يتم العثور على وكيل مطابق لـ '{ref}' في فريق المتجر أو كتالوج المنصة.",
            }

        role_name = (
            (hired_match or {}).get("role")
            or str((catalog_match or {}).get("role") or "UNKNOWN").upper()
        )
        role_label = ""
        role_domain = ""
        try:
            from src.agents.role_registry import get_role

            spec = get_role(role_name)
            role_label = spec.label
            role_domain = spec.domain
        except Exception:
            pass

        tools = (
            (hired_match or {}).get("tools")
            or (catalog_match or {}).get("allowedTools")
            or []
        )
        card = {
            "id": (hired_match or {}).get("id"),
            "slug": (hired_match or {}).get("template_slug") or (catalog_match or {}).get("slug"),
            "name": (hired_match or {}).get("name") or (catalog_match or {}).get("name"),
            "role": role_name,
            "role_label": role_label,
            "domain": role_domain,
            "is_hired": hired_match is not None,
            "status": (hired_match or {}).get("status", "NOT_HIRED"),
            "channels": (hired_match or {}).get("channels") or (catalog_match or {}).get("channels") or [],
            "description": (
                (hired_match or {}).get("description")
                or (catalog_match or {}).get("summary")
                or (catalog_match or {}).get("position")
                or ""
            ),
            "tier": (catalog_match or {}).get("tier"),
            "price_monthly": (catalog_match or {}).get("priceMonthly"),
            "kind": (catalog_match or {}).get("kind"),
            "squad_members": (catalog_match or {}).get("squadMembers") or [],
            "prerequisite_met": (catalog_match or {}).get("prerequisiteMet", True),
            "required_app_slug": (catalog_match or {}).get("requiredAppSlug"),
            "tools": tools[:40],
            "tool_count": len(tools),
        }
        return {"success": True, "action": "inspect", "agent_card": card}

    return {"success": False, "error": f"Unknown action '{action}' — use 'team', 'catalog', or 'inspect'."}


def _format_agent_directory(result: dict[str, Any]) -> str:
    if not result.get("success"):
        return f"تعذر الاستعلام عن دليل الوكلاء: {result.get('error', 'خطأ غير معروف')}"

    action = result.get("action")
    if action == "team":
        agents = result.get("agents") or []
        if not agents:
            return "لا يوجد وكلاء ذكيون معيّنون حالياً في هذا المتجر."
        lines = [f"الوكلاء المعيّنون حالياً في المتجر ({len(agents)}):"]
        for a in agents:
            ch = f" | القنوات: {', '.join(a['channels'])}" if a.get("channels") else ""
            lines.append(f"- **{a['name']}** (`{a['role']}`) — الحالة: {a['status']}{ch}")
        return "\n".join(lines)

    if action == "catalog":
        matches = result.get("matches") or []
        wallet = result.get("wallet_balance")
        wallet_line = f" (رصيد المحفظة: {wallet} ج.م)" if wallet is not None else ""
        if not matches:
            return f"لم يتم العثور على وكلاء مطابقين في كتالوج MaxP{wallet_line}."
        lines = [f"وكلاء متجر MaxP المطابقون ({len(matches)} من أصل {result.get('total_available', len(matches))}){wallet_line}:"]
        for m in matches:
            price = "مجاني" if m.get("tier") == "free" or not m.get("price_monthly") else f"{m['price_monthly']} ج.م/شهر"
            hired_tag = " [معيّن بالفعل]" if m.get("is_hired") else ""
            req_tag = f" [يتطلب تطبيق: {m['required_app_slug']}]" if m.get("required_app_slug") and not m.get("prerequisite_met") else ""
            kind_tag = " (فريق Squad)" if m.get("kind") == "squad" else ""
            lines.append(f"- **{m['name']}** (`{m['slug']}` / `{m['role']}`){kind_tag} — {price}{hired_tag}{req_tag}: {m.get('summary') or m.get('position')}")
        return "\n".join(lines)

    if action == "inspect":
        card = result.get("agent_card") or {}
        hired = "معيّن ونشط" if card.get("is_hired") and card.get("status") == "ACTIVE" else (card.get("status") or "غير معيّن")
        price_str = ""
        if card.get("price_monthly"):
            price_str = f"\n- السعر: {card['price_monthly']} ج.م/شهر ({card.get('tier', 'pro')})"
        return (
            f"بطاقة الوكيل **{card.get('name')}** (`{card.get('role')}` / `{card.get('slug') or 'custom'}`):\n"
            f"- الحالة: {hired}\n"
            f"- القنوات: {', '.join(card.get('channels') or []) or 'غير محدد'}\n"
            f"- عدد الأدوات: {card.get('tool_count', 0)}"
            f"{price_str}\n"
            f"- الوصف: {card.get('description') or 'لا يوجد وصف'}"
        )

    return str(result)


def _validate_custom_spawn_tools(allowed_tools: list[str] | None) -> tuple[list[str] | None, str | None]:
    """Enforce No Privilege Escalation on custom agent tool grants."""
    if not allowed_tools:
        return None, None
    from src.tools.registry import get_tool

    cleaned: list[str] = []
    rejected: list[str] = []
    for raw in allowed_tools:
        cname = canonical_tool_name(str(raw))
        if not cname:
            continue
        if cname in _FORBIDDEN_SPAWN_TOOLS or any(cname.startswith(p) for p in _FORBIDDEN_SPAWN_TOOL_PREFIXES):
            rejected.append(cname)
            continue
        if get_tool(cname) is None:
            rejected.append(cname)
            continue
        if cname not in cleaned:
            cleaned.append(cname)

    if rejected:
        return None, f"الأدوات التالية غير مسموح بمنحها عبر التعيين التلقائي أو غير موجودة: {', '.join(rejected)}"
    return cleaned, None


async def preflight_agent_spawn(
    company_id: str,
    arguments: dict[str, Any],
) -> dict[str, Any]:
    """Pre-approval validation & preview enrichment for `agent_spawn`.

    Runs BEFORE raising a merchant approval card so invalid requests (already hired,
    insufficient wallet, missing required app, forbidden tools) fail fast instead of
    presenting a doomed approval card. On success, enriches canonical args and a
    clear Arabic preview summary.
    """
    args = dict(arguments or {})
    role_upper = str(args.get("role") or "").strip().upper() or None
    template_slug = str(args.get("template_slug") or args.get("templateSlug") or "").strip() or None
    name = str(args.get("name") or "").strip() or None

    if not template_slug and role_upper:
        template_slug = ROLE_TO_TEMPLATE_SLUG.get(role_upper, "blank")

    is_custom_blank = template_slug == "blank"
    if not template_slug and not (name and role_upper):
        return {
            "ok": False,
            "code": "INVALID_SPAWN_ARGS",
            "error": "يجب تحديد template_slug من كتالوج الوكلاء أو تحديد name و role معاً قبل رفع طلب التعيين.",
        }
    if is_custom_blank and not name:
        return {
            "ok": False,
            "code": "CUSTOM_AGENT_NAME_REQUIRED",
            "error": "عند إنشاء وكيل مخصص (blank) يجب تحديد اسم واضح للوكيل (name).",
        }

    raw_tools = args.get("allowed_tools") or args.get("allowedTools")
    if isinstance(raw_tools, list) and raw_tools:
        safe_tools, tool_err = _validate_custom_spawn_tools(raw_tools)
        if tool_err:
            return {"ok": False, "code": "FORBIDDEN_TOOLS", "error": tool_err}
        args["allowed_tools"] = safe_tools

    if template_slug:
        args["template_slug"] = template_slug
    if role_upper:
        args["role"] = role_upper

    # Marketplace catalog pre-check for standard templates
    preview_summary = ""
    if company_id and template_slug and not is_custom_blank:
        team = await _load_company_team(company_id)
        catalog = await _load_marketplace_catalog(company_id, team)
        entry = next(
            (e for e in (catalog.get("agents") or []) if str(e.get("slug") or "") == template_slug),
            None,
        )
        if entry is not None:
            entry_name = name or str(entry.get("name") or template_slug)
            entry_role = role_upper or str(entry.get("role") or "").upper()
            if entry.get("isHired"):
                return {
                    "ok": False,
                    "code": "AGENT_ALREADY_HIRED",
                    "error": f"الوكيل «{entry_name}» ({template_slug}) معيّن ونشط بالفعل في المتجر.",
                }
            if entry.get("prerequisiteMet") is False and entry.get("requiredAppSlug"):
                return {
                    "ok": False,
                    "code": "REQUIRED_APP_MISSING",
                    "error": (
                        f"الوكيل «{entry_name}» يتطلب تفعيل تطبيق «{entry['requiredAppSlug']}» "
                        "على المتجر أولاً قبل التعيين."
                    ),
                }
            price = float(entry.get("priceMonthly") or 0)
            tier = str(entry.get("tier") or "free").lower()
            wallet = catalog.get("wallet_balance")
            if tier == "pro" and price > 0 and wallet is not None and float(wallet) < price:
                return {
                    "ok": False,
                    "code": "INSUFFICIENT_WALLET_BALANCE",
                    "error": (
                        f"رصيد المحفظة غير كافٍ لتعيين «{entry_name}». "
                        f"المطلوب: {int(price)} ج.م/شهر، المتوفر: {wallet} ج.م."
                    ),
                }
            if not args.get("name"):
                args["name"] = entry_name
            if not args.get("role") and entry_role:
                args["role"] = entry_role
            price_label = "مجاني" if tier == "free" or price <= 0 else f"{int(price)} ج.م/شهر"
            wallet_note = f" (رصيد المحفظة الحالي: {wallet} ج.م)" if tier == "pro" and price > 0 and wallet is not None else ""
            kind_note = " — فريق Squad متكامل" if entry.get("kind") == "squad" else ""
            preview_summary = f"تعيين الوكيل «{entry_name}» ({entry_role}){kind_note} — التكلفة: {price_label}{wallet_note}"
        elif catalog.get("source") == "marketplace_api":
            return {
                "ok": False,
                "code": "AGENT_NOT_IN_CATALOG",
                "error": (
                    f"القالب '{template_slug}' غير متاح للتوظيف في متجر وكلاء MaxP حالياً. "
                    "استخدم agent_directory(action='catalog') لعرض الوكلاء المتاحين."
                ),
            }
    elif is_custom_blank:
        preview_summary = f"إنشاء وكيل مخصص جديد «{name}» ({role_upper or 'CUSTOM'})"

    return {
        "ok": True,
        "arguments": args,
        "summary": preview_summary or f"تعيين الوكيل «{name or template_slug or role_upper}»",
    }


async def agent_spawn(input_data: AgentSpawnInput) -> dict[str, Any]:
    """Governed agent hiring tool.

    Always requires merchant approval (registered in WRITE_TOOL_NAMES).
    When executed by ApprovalService after merchant approval (`approved=True`),
    delegates to Node.js governed hire (/api/v1/agent-manager/hire) so
    marketplace visibility, atomic CompanyWallet billing, subscriptions,
    and squad spawning are all enforced, then hydrates AgentRegistry in memory.
    """
    company_id = (input_data.company_id or "").strip()
    role_upper = (input_data.role or "").strip().upper() or None
    template_slug = (input_data.template_slug or "").strip() or None

    if not template_slug and role_upper:
        template_slug = ROLE_TO_TEMPLATE_SLUG.get(role_upper, "blank")

    is_custom_blank = template_slug == "blank"

    if not input_data.approved:
        return _write_result(
            "agent_spawn",
            {
                "template_slug": template_slug,
                "name": input_data.name,
                "role": role_upper,
                "description": input_data.description,
                "instructions": input_data.instructions,
                "allowed_tools": input_data.allowed_tools,
                "channels": input_data.channels,
                "department": input_data.department,
                "model": input_data.model,
            },
            company_id,
        )

    if not company_id:
        return {"success": False, "error": "معرّف المتجر مفقود — تعذر تعيين الوكيل."}

    if not template_slug and not (input_data.name and role_upper):
        return {
            "success": False,
            "error": "يجب تحديد template_slug من كتالوج الوكلاء أو تحديد name و role معاً.",
        }

    if is_custom_blank and not input_data.name:
        return {
            "success": False,
            "error": "يجب تحديد اسم الوكيل (name) عند إنشاء وكيل مخصص.",
        }

    safe_tools, tool_err = _validate_custom_spawn_tools(input_data.allowed_tools)
    if tool_err:
        return {"success": False, "error": tool_err, "code": "FORBIDDEN_TOOLS"}

    payload: dict[str, Any] = {}
    # NOTE: 'blank' is an internal hidden catalog entry in Node's executeGovernedAgentHire;
    # omitting templateSlug for custom blank agents lets ai-service /admin/agents/spawn
    # bind the blank template cleanly without tripping the hidden-marketplace 403 gate.
    if template_slug and not is_custom_blank:
        payload["templateSlug"] = template_slug
    if input_data.name:
        payload["name"] = input_data.name
    if role_upper:
        payload["role"] = role_upper
    elif is_custom_blank:
        payload["role"] = "CUSTOM"
    if input_data.description:
        payload["description"] = input_data.description
    if input_data.instructions:
        payload["soul"] = input_data.instructions
    if safe_tools is not None:
        payload["allowedTools"] = safe_tools
    if input_data.channels is not None:
        payload["allowedChannels"] = input_data.channels
    if input_data.department:
        payload["department"] = input_data.department
    if input_data.model:
        payload["model"] = input_data.model

    try:
        from src.tools.backend_client import BackendAPIError, get_backend_client

        result = await get_backend_client().hire_marketplace_agent(company_id, payload)
    except BackendAPIError as api_err:
        logger.warning(
            "agent_spawn_governed_hire_rejected",
            company_id=company_id,
            template_slug=template_slug,
            status_code=api_err.status_code,
            error_code=api_err.error_code,
            error=api_err.message,
        )
        return {
            "success": False,
            "code": api_err.error_code or f"HTTP_{api_err.status_code}",
            "error": api_err.message,
            "details": api_err.details,
        }
    except Exception as exc:
        logger.error("agent_spawn_governed_hire_failed", company_id=company_id, error=str(exc))
        return {"success": False, "error": f"تعذر إتمام تعيين الوكيل: {exc}"}

    agent_id = result.get("id") or (result.get("agent") or {}).get("id") or ""
    agent_name = result.get("name") or input_data.name or template_slug or role_upper or "وكيل جديد"
    agent_role = result.get("role") or role_upper or "CUSTOM"
    charged = result.get("chargedAmount")
    balance_after = result.get("walletBalanceAfter")
    squad_spawned = result.get("squadSpawned") or []

    # Sync newly hired agent(s) into in-memory AgentRegistry immediately
    try:
        import src.db.session as _db_mod
        from src.services.agent_registry import sync_company_agents_from_db

        sf = getattr(_db_mod, "async_session", None)
        if sf is not None:
            async with sf() as session:
                await sync_company_agents_from_db(company_id, session)
    except Exception as sync_exc:
        logger.warning("agent_spawn_registry_sync_failed", company_id=company_id, error=str(sync_exc))

    msg_parts = [f"تم تعيين الوكيل «{agent_name}» ({agent_role}) وتفعيله بنجاح في المتجر"]
    if charged:
        bal_note = f" (الرصيد المتبقي: {balance_after} ج.م)" if balance_after is not None else ""
        msg_parts.append(f"وتم خصم {charged} ج.م من المحفظة{bal_note}")
    if squad_spawned:
        msg_parts.append(f"مع تفعيل {len(squad_spawned)} عضو إضافي في الفريق")

    return {
        "success": True,
        "agent_id": agent_id,
        "name": agent_name,
        "role": agent_role,
        "template_slug": template_slug,
        "charged_amount": charged,
        "wallet_balance_after": balance_after,
        "squad_spawned": squad_spawned,
        "message": " ".join(msg_parts) + ".",
    }


def _format_agent_spawn(result: dict[str, Any]) -> str:
    if result.get("status") == "awaiting_approval":
        return "طلب تعيين الوكيل جاهز وبانتظار موافقة التاجر."
    if not result.get("success"):
        return f"تعذر تعيين الوكيل: {result.get('error', 'خطأ غير معروف')}"
    return str(result.get("message") or "تم تعيين الوكيل بنجاح.")


def _format_agent_handoff_to(result: dict[str, Any]) -> str:
    if not result.get("success", False):
        return f"تعذر التحويل: {result.get('error', 'الوكيل المستهدف غير متاح')}. يرجى إنجاز الطلب مباشرة بالصلاحيات المتوفرة."
    target = result.get("targetRole", "")
    reply = result.get("reply", "")
    if reply:
        return f"تم التحويل للوكيل ({target}):\n{reply}"
    return f"تم تسليم المحادثة للوكيل المختص ({target}) بنجاح."


async def agent_handoff_to(input_data: AgentHandoffToInput) -> dict[str, Any]:
    from src.services.agent_manager_service import AgentManagerService, get_agent_manager_service

    manager: AgentManagerService = get_agent_manager_service()
    result = await manager.run_agent_task(
        company_id=input_data.company_id or "",
        message=f"[Handoff] Reason: {input_data.reason}\nContext: {input_data.context or ''}",
        role=input_data.target_role,
        thread_id="",
    )
    if not result.get("success"):
        is_not_hired = result.get("code") == "AGENT_NOT_HIRED"
        extra_hint = (
            " يمكنك استخدام agent_directory(action='catalog') لاقتراح تعيينه للتاجر إذا كان لديك صلاحية ذلك."
            if is_not_hired
            else ""
        )
        return {
            "success": False,
            "status": "HANDOFF_FAILED",
            "code": result.get("code", "HANDOFF_FAILED"),
            "targetRole": input_data.target_role,
            "reason": input_data.reason,
            "error": (
                f"فشل التحويل: لا يوجد وكيل نشط ومعيّن بالدور '{input_data.target_role}' في هذا المتجر. "
                f"إذا كانت الأداة المطلوبة متوفرة في صلاحياتك، نفّذ طلب التاجر فوراً بنفسك دون تحويل.{extra_hint}"
            ),
            "detail": result.get("error", ""),
            "action": "HANDLE_LOCALLY",
        }
    return {
        "success": True,
        "status": "HANDOFF_COMPLETED",
        "targetRole": input_data.target_role,
        "reason": input_data.reason,
        "reply": result.get("reply", ""),
    }


agent_directory_tool = FunctionTool(
    name="agent_directory",
    description=(
        "Discover AI agents cleanly without guessing: "
        "action='team' lists active hired colleagues in this company (use before delegate_task or agent_handoff_to); "
        "action='catalog' searches the MaxP Agent Marketplace (pricing, tier, hired status, required apps) to suggest hiring a missing specialist; "
        "action='inspect' returns the full Agent Card for one agent by id, role, or slug."
    ),
    func=agent_directory,
    input_model=AgentDirectoryInput,
    format_result=_format_agent_directory,
)

agent_spawn_tool = FunctionTool(
    name="agent_spawn",
    description=(
        "Hire/create a new specialist AI agent in this company from the MaxP Marketplace catalog "
        "(pass template_slug from agent_directory(action='catalog')) or as a custom agent (template_slug='blank'). "
        "ALWAYS REQUIRES MERCHANT APPROVAL and enforces marketplace pricing, wallet balance, and tool safety."
    ),
    func=agent_spawn,
    input_model=AgentSpawnInput,
    format_result=_format_agent_spawn,
)

agent_handoff_to_tool = FunctionTool(
    name="agent_handoff_to",
    description=(
        "Transfer the conversation to an active HIRED specialist agent in the store. "
        "ONLY use when you lack the tools to fulfill the request AND you confirmed via <company_team> or agent_directory(action='team') that the target agent exists."
    ),
    func=agent_handoff_to,
    input_model=AgentHandoffToInput,
    format_result=_format_agent_handoff_to,
)

__all_tools__ = [
    agent_directory_tool,
    agent_spawn_tool,
    agent_handoff_to_tool,
]
