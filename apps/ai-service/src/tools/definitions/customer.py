from __future__ import annotations

from typing import Any

from agent_framework import FunctionTool
from pydantic import BaseModel, Field

import src.db.session as _db_mod
from src.tools.repositories.customer_repository import CustomerRepository
from src.tools.facts import ToolFacts


class CustomerInfoInput(BaseModel):
    query: str = Field(description="Phone number, name, or email to look up")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CustomerTopBuyersInput(BaseModel):
    limit: int = Field(default=5, description="Maximum number of customers")
    period: str = Field(default="month", description="Period: week, month, all")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class CustomerWalletLoyaltyReadInput(BaseModel):
    phone: str | None = Field(default=None, description="Customer phone number (e.g. 010...)")
    query: str | None = Field(default=None, description="Optional customer phone, name, or email if phone is omitted")
    user_id: str | None = Field(default=None, description="Authenticated customer ID (auto-injected)")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


async def customer_info(input_data: CustomerInfoInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    query = input_data.query
    if not company_id or not query:
        return {"found": False, "code": "MISSING_PARAMS", "query": query}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = CustomerRepository(sess)
        c = await repo.find_customer(company_id, query)

    if not c:
        return {"found": False, "code": "CUSTOMER_NOT_FOUND", "query": query}

    first = c.get("firstName") or ""
    last = c.get("lastName") or ""

    return {
        "found": True,
        "name": f"{first} {last}".strip(),
        "phone": c.get("phone"),
        "email": c.get("email") or "\u2014",
        "status": c.get("status"),
        "ordersCount": c.get("totalOrders", 0),
        "totalOrders": c.get("totalOrders", 0),
        "rating": c.get("customerRating") or "\u2014",
        "joinDate": str(c.get("joinDate") or ""),
    }


async def customer_top_buyers(input_data: CustomerTopBuyersInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    if not company_id:
        return {"customers": []}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = CustomerRepository(sess)
        customers = await repo.get_top_buyers(company_id, input_data.limit, input_data.period)
    return {"customers": customers}


def _format_customer_info(result: dict) -> str:
    if result.get("found") or result.get("customer"):
        cust = result.get("customer") or result
        return f"بيانات العميل: {cust.get('name') or cust.get('customerName')}"
    return ""


async def customer_wallet_loyalty_read(input_data: CustomerWalletLoyaltyReadInput) -> dict[str, Any]:
    company_id = input_data.company_id or ""
    lookup_query = (input_data.phone or input_data.query or "").strip() or None
    customer_id = (input_data.user_id or "").strip() or None
    if not company_id:
        return {"found": False, "code": "MISSING_COMPANY"}
    if not lookup_query and not customer_id:
        return {"found": False, "code": "CUSTOMER_IDENTIFIER_REQUIRED", "error": "يرجى توفير رقم موبايل العميل للتحقق من المحفظة ونقاط الولاء."}

    sf = _db_mod.async_session
    async with sf() as sess:
        repo = CustomerRepository(sess)
        return await repo.get_wallet_and_loyalty(
            company_id,
            customer_id=customer_id,
            query=lookup_query,
        )


def _format_customer_wallet_loyalty(result: dict[str, Any]) -> str:
    if not result.get("found"):
        return result.get("error") or "لم يتم العثور على رصيد محفظة أو نقاط ولاء مسجلة لهذا العميل."
    cust = result.get("customer") or {}
    wallet = result.get("wallet") or {}
    loyalty = result.get("loyalty") or {}
    vouchers = result.get("activeVouchers") or []
    currency = wallet.get("currency") or "EGP"
    parts = [
        f"بيانات محفظة وولاء {cust.get('name') or 'العميل'}:",
        f"- رصيد المحفظة المتاح: {wallet.get('balance', 0):.2f} {currency}",
    ]
    if loyalty.get("tier"):
        parts.append(f"- مستوى الولاء: {loyalty['tier']}")
    if loyalty.get("currentPoints") or loyalty.get("pendingCashback"):
        parts.append(
            f"- النقاط الحالية: {loyalty.get('currentPoints', 0):.0f} | كاش باك قيد الإتاحة: {loyalty.get('pendingCashback', 0):.2f} {currency}"
        )
    if vouchers:
        v = vouchers[0]
        parts.append(
            f"- كوبون خصم تلقائي ساري: {v.get('percent', 0):.0f}% (صالح حتى {str(v.get('expiresAt', ''))[:10]})"
        )
    return "\n".join(parts)


customer_info_tool = FunctionTool(
    name="customer_info",
    description="Look up a customer by phone number, name, or email.",
    func=customer_info,
    input_model=CustomerInfoInput,
    format_result=_format_customer_info,
    facts=ToolFacts("بيانات العميل", "read", basic=True),
)

customer_top_buyers_tool = FunctionTool(
    name="customer_top_buyers",
    description="List top buyers for a selected period.",
    func=customer_top_buyers,
    input_model=CustomerTopBuyersInput,
    facts=ToolFacts("كبار العملاء", "read"),
)

customer_wallet_loyalty_read_tool = FunctionTool(
    name="customer_wallet_loyalty_read",
    description=(
        "Read a customer's live wallet balance, cashback history, loyalty tier/points, "
        "and active automatic discount vouchers. Safe read-only tool for answering cashback/wallet "
        "questions and saving cancellations with available balance or vouchers."
    ),
    func=customer_wallet_loyalty_read,
    input_model=CustomerWalletLoyaltyReadInput,
    format_result=_format_customer_wallet_loyalty,
    facts=ToolFacts("محفظة ونقاط العميل", "read", unlockable=True),
)

__all_tools__ = [
    customer_info_tool,
    customer_top_buyers_tool,
    customer_wallet_loyalty_read_tool,
]
