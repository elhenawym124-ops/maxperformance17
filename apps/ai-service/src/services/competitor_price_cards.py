"""Approval cards for the daily competitor run: one card per price change.

Nothing here writes a competitor price. A card holds the arguments of `competitor_save`, which runs only
after the merchant approves it. Cards are not sent through the "approval created" hook, because a trust
policy there may approve a card with nobody looking at it.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from pydantic import ValidationError
from sqlalchemy import select

import src.db.session as _db_mod
from src.db.models.thread import Thread
from src.db.repo.approval_repo import ApprovalRepository
from src.tools.definitions.competitor import CompetitorSaveInput, _same_product, _shared_urls
from src.tools.names import canonical_tool_name
from src.tools.repositories.competitor_repository import CompetitorRepository, identity_key

logger = structlog.get_logger(__name__)

_SAVE = "competitor_save"
_CHANNEL = "dashboard"
_THREAD_CUSTOMER = "competitor-daily"
_RECENT_CHANGE = timedelta(days=7)

SCHEDULED_RUN_RULE = (
    "\n\nقاعدة الحفظ في المهمة اليومية: مفيش حفظ من غير موافقة التاجر. "
    "كل تغيير في سعر منتج مسجل بيطلع له كارت موافقة تلقائياً بعد التقرير. "
    "لو قرأت أسعار أو باقات أو عروض مش مسجلة، استدعِ competitor_save بيها مرة واحدة لكل منافس، والطلب بيتحول لكارت موافقة. "
    "ما تكتبش إن فيه كارت جاهز إلا لو استدعيت competitor_save فعلاً، وما تقولش إن أي سعر اتحفظ."
)


@dataclass
class PriceChange:
    competitor: dict[str, Any]
    name: str  # as saved, so the approved save updates that product
    page_name: str
    old: float | None
    new: float
    currency: str
    billing: str | None = None
    product_id: str | None = None

    @property
    def key(self) -> tuple[str, str]:
        return self.competitor["id"], self.product_id or identity_key(self.name)

    def args(self) -> dict[str, Any]:
        product = {
            "name": self.name, "price": self.new, "currency": self.currency,
            "old_price": self.old, "page_name": self.page_name,
        }
        if self.billing:
            product["billing"] = self.billing
        if self.product_id:
            product["product_id"] = self.product_id
        return {"competitor_id": self.competitor["id"], "name": self.competitor["name"], "products": [product]}

    def line(self) -> str:
        was = f"من {_shown(self.old)} " if self.old is not None else ""
        return f"- {self.competitor['name']} — {self.name}: السعر {was}إلى {_shown(self.new)} {self.currency}"


def _number(value: Any) -> float | None:
    try:
        return float(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _shown(value: float) -> str:
    return f"{value:,.2f}".rstrip("0").rstrip(".")


def _live_prices(competitor: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    snapshot = competitor["metadata"].get("pageSnapshot") or {}
    live: dict[str, list[dict[str, Any]]] = {}
    for item in snapshot.get("prices") or []:
        if item.get("name") and _number(item.get("price")):
            live.setdefault(identity_key(item["name"]), []).append(item)
    return live


def _checked_since(competitor: dict[str, Any], started_at: datetime) -> bool:
    """False when today's read failed: yesterday's prices must not become today's cards."""
    try:
        return datetime.fromisoformat(competitor["metadata"]["pageSnapshot"]["lastCheckedAt"]) >= started_at
    except (KeyError, TypeError, ValueError):
        return False


def _recorded_old_price(competitor: dict[str, Any], key: str, price: float, now: datetime) -> dict[str, Any] | None:
    """The latest recorded move of a page price to its current value."""
    for record in competitor["metadata"].get("changes") or []:
        try:
            if now - datetime.fromisoformat(record["detectedAt"]) > _RECENT_CHANGE:
                return None  # newest first
            moves = record["diff"]["priceDiffs"]["changed"]
        except (KeyError, TypeError, ValueError):
            continue
        for move in moves:
            if identity_key(move.get("name")) == key:
                return move if _number(move.get("newPrice")) == price else None
    return None


def page_price_changes(
    competitor: dict[str, Any],
    saved: list[dict[str, Any]],
    saved_names: dict[str, str],
    proposed: list[PriceChange],
    now: datetime,
) -> tuple[list[PriceChange], list[str]]:
    """Compare the page read today with the saved prices. Second value: names that could not be paired safely."""
    live = _live_prices(competitor)
    changes: list[PriceChange] = []
    unclear: list[str] = []
    for key, items in live.items():
        page_name = items[0]["name"]
        same_name = [s for s in saved if identity_key(s["name"]) == identity_key(saved_names.get(key, page_name))]
        if same_name:
            currency = items[0].get("currency") or same_name[0]["currency"]
            known = [s for s in same_name if s["currency"] == currency]
            prices = {float(i["price"]) for i in items if i.get("currency") in (None, currency)}
            new = prices - {_number(s["price"]) for s in known}
            gone = [s for s in known if _number(s["price"]) not in prices]
            if len(new) == len(gone) == 1:
                row = gone[0]
                changes.append(PriceChange(
                    competitor, row["name"], page_name, _number(row["price"]), new.pop(), currency,
                    row.get("billing"), row["id"],
                ))
            elif new and gone and not any(identity_key(p.page_name) == key for p in proposed):  # a monthly and a yearly price that both moved: which is which is a guess
                unclear.append(page_name)
            continue

        # The page calls it something else than the saved product does: the old price tells them apart.
        if len(items) != 1:
            continue
        price = float(items[0]["price"])
        move = _recorded_old_price(competitor, key, price, now)
        if move is None or any(p.new == price for p in proposed):
            continue
        old, currency = _number(move.get("oldPrice")), items[0].get("currency") or move.get("currency")
        if not currency:
            unclear.append(page_name)
            continue
        twins = [
            s for s in saved
            if _number(s["price"]) == old and s["currency"] == currency and identity_key(s["name"]) not in live
        ]
        row = twins[0] if len(twins) == 1 else {"name": page_name}
        changes.append(PriceChange(
            competitor, row["name"], page_name, old, price, currency, row.get("billing"), row.get("id"),
        ))
    return changes, unclear


async def _thread_id(session: Any, company_id: str) -> str:
    """Every approval belongs to a conversation; the daily cards of a company share one."""
    found = await session.execute(select(Thread.id).where(
        Thread.company_id == company_id, Thread.customer_id == _THREAD_CUSTOMER, Thread.channel == _CHANNEL,
    ))
    thread_id = found.scalar_one_or_none()
    if thread_id is None:
        thread_id = uuid.uuid4()
        session.add(Thread(
            id=thread_id, company_id=company_id, customer_id=_THREAD_CUSTOMER, channel=_CHANNEL, status="active",
        ))
        await session.commit()
    return str(thread_id)


def _product_key(product: dict[str, Any]) -> str:
    return product.get("product_id") or identity_key(product.get("name"))


class _PastCards:
    """What the merchant was already asked, so a card is neither repeated nor left to save an outdated price."""

    def __init__(self, approvals: list[Any]) -> None:
        self.latest: dict[tuple[str, str], tuple[Any, dict[str, Any]]] = {}
        self.saved_names: dict[str, dict[str, str]] = {}
        self.open_price_cards: list[tuple[Any, str, dict[str, Any]]] = []
        self.asked: set[tuple[str, str]] = set()  # competitors and ads still waiting, or refused
        for card in approvals:  # newest first
            args = card.action_args or {}
            owner = str(args.get("competitor_id") or identity_key(args.get("name")))
            products = args.get("products") or []
            if card.status in ("pending", "rejected"):
                self.asked.add((owner, ""))
                self.asked |= {(owner, identity_key(ad.get("text"))) for ad in args.get("ads") or []}
            for product in products:
                self.latest.setdefault((owner, _product_key(product)), (card, product))
                if "page_name" in product:
                    names = self.saved_names.setdefault(owner, {})
                    names.setdefault(identity_key(product["page_name"]), product["name"])
                    if card.status == "pending" and len(products) == 1:
                        self.open_price_cards.append((card, owner, product))

    def answered(self, key: tuple[str, str], price: float, old: float | None = None) -> bool:
        """True when this same price is waiting for an answer, or was refused."""
        card, product = self.latest.get(key, (None, {}))
        if card is None or _number(product.get("price")) != price:
            return False
        return card.status == "pending" or (
            card.status == "rejected" and (old is None or _number(product.get("old_price")) in (None, old))
        )


async def _agent_requests(
    repo: CompetitorRepository, company_id: str, tools: list[dict[str, Any]], past: _PastCards
) -> tuple[list[PriceChange], list[dict[str, Any]]]:
    """Split the saves the agent asked for: changed prices one by one, then what is new per competitor."""
    changes: list[PriceChange] = []
    additions: list[dict[str, Any]] = []
    for tool in tools:
        if (
            canonical_tool_name(str(tool.get("action_type") or tool.get("tool") or "")) != _SAVE
            or str(tool.get("status")).lower() != "awaiting_approval"
        ):
            continue
        try:
            wanted = CompetitorSaveInput(**(tool.get("action_args") or {}))
        except ValidationError as exc:
            logger.warning("competitor_card_request_invalid", company_id=company_id, error=str(exc)[:300])
            continue
        competitor = await repo.find_competitor(company_id, wanted.competitor_id, wanted.name, wanted.url)
        products = [p.model_dump(exclude_none=True, exclude={"product_id"}) for p in wanted.products]
        ads = [a.model_dump(exclude_none=True) for a in wanted.ads]
        if competitor is None:
            if wanted.competitor_id or not wanted.name or (identity_key(wanted.name), "") in past.asked:
                continue
            additions.append({
                "name": wanted.name, "url": wanted.url, "description": wanted.description,
                "products": products, "ads": ads,
            })
            continue

        saved, saved_ads = await repo.get_saved_items(company_id, competitor["id"])
        shared = _shared_urls(saved, products, home=competitor["url"])
        saved_names = past.saved_names.get(competitor["id"], {})
        new_products = []
        for product in products:
            key = identity_key(product["name"])
            other_name = identity_key(saved_names.get(key))
            row = next((s for s in saved if _same_product(s, product, shared)), None) or next(
                (s for s in saved if other_name not in ("", key) and identity_key(s["name"]) == other_name), None
            )
            if row is None or row["currency"] != product["currency"]:
                if not past.answered((competitor["id"], identity_key(product["name"])), product["price"]):
                    new_products.append(product)
            elif _number(row["price"]) != product["price"]:
                changes.append(PriceChange(
                    competitor, row["name"], product["name"], _number(row["price"]), product["price"],
                    product["currency"], row.get("billing") or product.get("billing"), row["id"],
                ))
        known_ads = {identity_key(ad["copy"]) for ad in saved_ads}
        ads = [
            ad for ad in ads
            if identity_key(ad["text"]) not in known_ads and (competitor["id"], identity_key(ad["text"])) not in past.asked
        ]
        if new_products or ads:
            additions.append({
                "competitor_id": competitor["id"], "name": competitor["name"], "products": new_products, "ads": ads,
            })
    return changes, additions


async def issue_price_cards(
    company_id: str, agent_id: str, tools: list[dict[str, Any]], started_at: datetime
) -> tuple[str, int]:
    """Create the cards of one daily run. Returns the section that opens its report ("" when there is none) and their number."""
    from src.tools.definitions.competitor_store import (
        CompetitorCheckPageChangesInput,
        _last_checked_at,
        competitor_check_page_changes,
    )
    from src.workflows.approval import create_approval_draft

    async with _db_mod.async_session() as session:
        tracked = await CompetitorRepository(session).get_competitors_for_monitoring(company_id)
    skipped = sum(_last_checked_at(c) < started_at.isoformat() for c in tracked)
    if skipped:  # pages the agent did not open today; the ones checked longest ago come first
        await competitor_check_page_changes(CompetitorCheckPageChangesInput(company_id=company_id, limit=min(skipped, 20)))

    lines: list[str] = []
    unclear: list[str] = []
    async with _db_mod.async_session() as session:
        repo, approvals = CompetitorRepository(session), ApprovalRepository(session)
        await approvals.expire_stale(company_id)
        past = _PastCards(await approvals.list_by_company(company_id, limit=500, action_type=_SAVE))
        requested, additions = await _agent_requests(repo, company_id, tools, past)
        by_product = {c.key: c for c in requested}

        live_by_owner: dict[str, dict[str, set[float]]] = {}
        for competitor in await repo.get_competitors_for_monitoring(company_id):
            if not _checked_since(competitor, started_at):
                continue
            owner = competitor["id"]
            live_by_owner[owner] = {
                key: {float(i["price"]) for i in items} for key, items in _live_prices(competitor).items()
            }
            saved, _ = await repo.get_saved_items(company_id, owner)
            found, doubtful = page_price_changes(
                competitor, saved, past.saved_names.get(owner, {}),
                [c for c in requested if c.competitor["id"] == owner], datetime.now(UTC),
            )
            by_product |= {c.key: c for c in found}
            unclear += [f"{competitor['name']} — {name}" for name in doubtful]

        # A waiting card whose price is no longer the page's price would save an outdated number.
        for card, owner, product in past.open_price_cards:
            price = _number(product.get("price"))
            on_page = live_by_owner.get(owner, {}).get(identity_key(product["page_name"]))
            change = by_product.get((owner, _product_key(product)))
            if change.new != price if change else (on_page and price not in on_page):
                await approvals.transition_status(card.draft_id, "pending", "expired")

        requests: list[tuple[dict[str, Any], str]] = [
            (change.args(), change.line()) for change in by_product.values()
            if not past.answered(change.key, change.new, change.old)
        ]
        carded = {(c.competitor["id"], identity_key(c.name), c.new) for c in by_product.values()}
        for args in additions:
            owner = args.get("competitor_id")
            args["products"] = [p for p in args["products"] if (owner, identity_key(p["name"]), p["price"]) not in carded]
            if owner and not args["products"] and not args["ads"]:
                continue
            what = [f"{len(args['products'])} سعر جديد"] if args["products"] else []
            what += [f"{len(args['ads'])} إعلان"] if args["ads"] else []
            requests.append((args, f"- {args['name']} — {'، '.join(what) or 'منافس جديد'}"))

        if requests:
            thread_id = await _thread_id(session, company_id)
            for args, line in requests:
                await create_approval_draft(
                    action_type=_SAVE, action_args=args, company_id=company_id, customer_id=_THREAD_CUSTOMER,
                    thread_id=thread_id, session=session, channel=_CHANNEL, agent_id=agent_id, notify=False,
                )
                lines.append(line)

    section = ""
    if lines:
        section += f"## كروت مستنية موافقتك ({len(lines)})\n" + "\n".join(lines) + "\nمفيش سعر بيتسجل قبل ما توافق.\n\n"
    if unclear:
        section += "## أسعار اتغيرت ومحتاجة مراجعة منك\n" + "\n".join(f"- {name}" for name in unclear) + "\n\n"
    logger.info("competitor_price_cards_issued", company_id=company_id, cards=len(lines), unclear=len(unclear))
    return section, len(lines)
