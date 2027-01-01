"""One question, all the companies of the person asking. Reads only.

An agent works inside one company. Someone who runs several (an agency) had to switch and ask again in each.
Who is asking comes from the sign-in (`asking_user`), never from the model, and every company is read with
the role that person holds there. The report names below are the whole list of what can run.
"""
from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from typing import Any, Literal

import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field
from sqlalchemy import text

from src.pipeline.agent_scope import asking_user
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)

MANAGER_ROLES = frozenset({"OWNER", "COMPANY_ADMIN", "ADMIN", "MANAGER"})
MAX_COMPANIES = 25
READS_AT_ONCE = 4
READ_TIMEOUT_S = 25
# Rows over all companies together, so a long list of companies still fits in one answer.
MAX_ROWS = 40

Report = Literal[
    "companies", "overview", "sales", "orders_summary", "orders", "low_stock", "top_products",
    "waiting_customers", "conversations", "conversation",
]


class MyCompaniesReadInput(BaseModel):
    report: Report = Field(
        description=(
            "companies: the names of the user's companies. overview: today's orders, revenue, pending orders and low stock. "
            "sales: revenue of a period. orders_summary: order counts by status of a period. orders: the latest orders. "
            "low_stock, top_products. waiting_customers: WhatsApp customers nobody answered. "
            "conversations: what customers write on every channel, or a search inside their messages when query is set. "
            "conversation: one conversation in full (needs one company and conversation_id)."
        )
    )
    companies: list[str] = Field(default_factory=list, description="Company names as the user says them. Empty = all of the user's companies.")
    period: Literal["today", "yesterday", "week", "month"] = Field(default="today", description="For sales, orders_summary, orders and top_products.")
    status: str | None = Field(default=None, description="For orders: PENDING, CONFIRMED, SHIPPED, DELIVERED, CANCELLED.")
    query: str | None = Field(default=None, description="For conversations: a word to look for in the messages.")
    only_unanswered: bool = Field(default=False, description="For conversations: only those whose last message is the customer's.")
    conversation_id: str | None = Field(default=None, description="For conversation: the id a conversations report gave.")
    days: int = Field(default=7, ge=1, le=30, description="For conversations: how many days back.")
    limit: int = Field(default=10, ge=1, le=25, description="Rows per company.")


_COMPANIES_SQL = text(
    """
    SELECT c.id, c.name, c.currency, c.settings, UPPER(COALESCE(r.key, uc.role::text)) AS role
    FROM public.user_companies uc
    JOIN public.users u ON u.id = uc."userId" AND u."isActive" = TRUE
    JOIN public.companies c ON c.id = uc."companyId" AND c."isActive" = TRUE
    LEFT JOIN public.roles r ON r.id = uc."roleId"
    WHERE uc."userId" = :user_id AND uc."isActive" = TRUE
    ORDER BY c.name
    """
)


def _approved_partner_modules(company_row: dict[str, Any]) -> dict[str, str] | None:
    role = str(company_row.get("role") or "").upper()
    if not role.startswith("AGENCY_PARTNER_"):
        return None
    raw_settings = company_row.get("settings")
    if isinstance(raw_settings, str):
        try:
            raw_settings = json.loads(raw_settings)
        except Exception:
            raw_settings = {}
    if not isinstance(raw_settings, dict):
        return {}
    managed = raw_settings.get("managedByAgency")
    if not isinstance(managed, dict) or str(managed.get("status") or "").upper() != "ACTIVE":
        return {}
    mods = managed.get("approvedModules")
    return mods if isinstance(mods, dict) else {}


def _partner_allows_report(modules: dict[str, str], report: str) -> bool:
    def _has(key: str) -> bool:
        return str(modules.get(key) or "NONE").upper() != "NONE"

    if report == "companies":
        return any(_has(k) for k in ("ads", "orders_inventory", "inbox", "hr"))
    if report == "overview":
        return _has("orders_inventory") or _has("ads")
    if report in ("sales", "orders_summary", "orders", "low_stock", "top_products"):
        return _has("orders_inventory")
    if report in ("waiting_customers", "conversations", "conversation"):
        return _has("inbox")
    return False


async def _memberships(user_id: str) -> list[dict[str, Any]]:
    import src.db.session as _db_mod

    if _db_mod.async_session is None:
        await _db_mod.init_db()
    async with _db_mod.async_session() as session:
        rows = (await session.execute(_COMPANIES_SQL, {"user_id": user_id})).mappings().all()
    return [dict(row) for row in rows]


def _spelling(name: Any) -> str:
    """Arabic names are typed in several ways: أ/ا, ة/ه, ى/ي."""
    folded = str(name or "").casefold().translate(str.maketrans("أإآةى", "اااهي"))
    return " ".join(folded.split())


def _pick(companies: list[dict[str, Any]], names: list[str]) -> tuple[list[dict[str, Any]], list[str]]:
    """The companies meant by `names`, and the names that match none or more than one."""
    picked: dict[str, dict[str, Any]] = {}
    unclear: list[str] = []
    for name in names:
        wanted = _spelling(name)
        found = [c for c in companies if wanted in (_spelling(c["name"]), str(c["id"]).casefold())]
        found = found or [c for c in companies if wanted and wanted in _spelling(c["name"])]
        if len(found) == 1:
            picked[found[0]["id"]] = found[0]
        else:
            unclear.append(name)
    return list(picked.values()), unclear


def _reader(ask: MyCompaniesReadInput, rows: int) -> Callable[[str], Awaitable[Any]]:
    """The one read behind each report. Nothing outside this function can run."""
    from src.tools.definitions import channel_audit, order, product, sales, store_suite

    match ask.report:
        case "overview":
            return lambda cid: sales.company_snapshot(sales.CompanySnapshotInput(company_id=cid))
        case "sales":
            return lambda cid: sales.sales_revenue(sales.SalesRevenueInput(period=ask.period, company_id=cid))
        case "orders_summary":
            return lambda cid: order.order_summary(order.OrderSummaryInput(period=ask.period, company_id=cid))
        case "orders":
            return lambda cid: order.order_recent_list(
                order.OrderRecentListInput(status=ask.status, period=ask.period, limit=rows, company_id=cid)
            )
        case "low_stock":
            return lambda cid: product.product_low_stock(product.ProductLowStockInput(company_id=cid))
        case "top_products":
            return lambda cid: product.product_top_selling(
                product.ProductTopSellingInput(limit=rows, period=ask.period, company_id=cid)
            )
        case "waiting_customers":
            return lambda cid: store_suite.unanswered_conversations_check(
                store_suite.UnansweredConversationsCheckInput(limit=rows, company_id=cid)
            )
    chat: dict[str, Any] = {"action": "list", "days": ask.days, "limit": rows, "only_unreplied": ask.only_unanswered}
    if ask.report == "conversation":
        chat = {"action": "read", "conversation_id": ask.conversation_id, "limit": 25}
    elif ask.query:
        chat |= {"action": "search_messages", "query": ask.query}
    return lambda cid: channel_audit.inspect_channel_conversations(
        channel_audit.InspectChannelConversationsInput(**chat, company_id=cid)
    )


def _refusal(error: str, message: str, **extra: Any) -> dict[str, Any]:
    return {"success": False, "error": error, "message": message, **extra}


async def my_companies_read(input_data: MyCompaniesReadInput) -> dict[str, Any]:
    asker = asking_user()
    if not asker:
        return _refusal("SIGNED_IN_USER_REQUIRED", "This works only for a signed-in user, or from a phone they linked at https://maxp.online/connect/whatsapp.")

    user_id, open_company_id = asker
    mine = await _memberships(user_id)
    # The chat is stored in the open company, where its other managers can read it.
    if not any(c["id"] == open_company_id and c["role"] == "OWNER" for c in mine):
        return _refusal("OWNER_OF_OPEN_COMPANY_ONLY", "قراءة كل الشركات متاحة من شركة أنت مالكها. افتح شركتك واسأل من هناك.")

    readable: list[dict[str, Any]] = []
    no_access: list[str] = []
    for c in mine:
        if c["role"] in MANAGER_ROLES:
            readable.append(c)
        else:
            partner_mods = _approved_partner_modules(c)
            if partner_mods is not None and _partner_allows_report(partner_mods, input_data.report):
                readable.append({**c, "_partner_modules": partner_mods})
            else:
                no_access.append(c["name"])
    if input_data.report == "companies":
        return {
            "success": True,
            "companies": [{"company": c["name"], "currency": c["currency"], "open_now": c["id"] == open_company_id} for c in readable],
            "not_a_manager_in": no_access,
        }

    chosen, unclear = _pick(readable, input_data.companies) if input_data.companies else (readable, [])
    if unclear:
        return _refusal(
            "COMPANY_NOT_CLEAR", "Ask the user which company they mean.",
            not_clear=unclear, companies=[c["name"] for c in readable], not_a_manager_in=no_access,
        )
    if input_data.report == "conversation" and (len(chosen) != 1 or not input_data.conversation_id):
        return _refusal("ONE_CONVERSATION_ONLY", "Name one company and the conversation_id from a conversations report.")

    if input_data.report == "top_products" and input_data.period == "yesterday":
        return _refusal("PERIOD_NOT_SUPPORTED", "top_products reads today, week or month.")

    left_out = [c["name"] for c in chosen[MAX_COMPANIES:]]
    chosen = chosen[:MAX_COMPANIES]
    read = _reader(input_data, max(1, min(input_data.limit, MAX_ROWS // len(chosen))))
    gate = asyncio.Semaphore(READS_AT_ONCE)

    async def one(company: dict[str, Any]) -> dict[str, Any]:
        head = {"company": company["name"], "currency": company["currency"]}
        try:
            async with gate:
                data = await asyncio.wait_for(read(company["id"]), READ_TIMEOUT_S)
        except Exception as exc:
            logger.warning("my_companies_read_failed", company=company["id"], report=input_data.report, error=str(exc)[:200])
            return {**head, "not_read": True}
        if isinstance(data, dict) and (data.get("success") is False or data.get("error")):
            return {**head, "not_read": True}
        return {**head, "data": data}

    results = await asyncio.gather(*(one(c) for c in chosen))
    logger.info("my_companies_read", user=user_id, report=input_data.report, companies=[c["id"] for c in chosen])
    failed = [r["company"] for r in results if r.get("not_read")]
    return {
        "success": len(failed) < len(results),
        **({"error": "NO_COMPANY_COULD_BE_READ"} if len(failed) == len(results) else {}),
        "report": input_data.report,
        "results": [r for r in results if not r.get("not_read")],
        # Said out loud: a missing company must never look like a company with nothing to report.
        "could_not_read": failed + left_out,
        "not_a_manager_in": no_access,
        "note": "Name the company beside every figure. Never add amounts in different currencies.",
    }


my_companies_read_tool = FunctionTool(
    name="my_companies_read",
    description=(
        "Read the user's other companies without switching: sales, orders, stock, waiting customers and what customers "
        "write, for all of their companies or the ones they name. Read only: it changes and sends nothing. "
        "For the open company alone use its own tools. "
        "When they want this on their WhatsApp, send them https://maxp.online/connect/whatsapp (one button)."
    ),
    func=my_companies_read,
    input_model=MyCompaniesReadInput,
    facts=ToolFacts("قراءة كل شركاتك", "read", only=("signed_in",), unlockable=True),
)

__all_tools__ = [my_companies_read_tool]
