"""A changed template text reaches the companies in waves, and can be taken back.

Agents whose texts nobody edited read their template live (`agent_texts`), so one bad edit would reach every company
at once. A change starts with the test companies, goes on to a quarter of the companies that use the template, then to
everybody. The scheduler moves it on; the super admin can publish it to all at once, or give everyone the texts from
before it again.

`agent_templates.text_release` holds the stage, the texts from before the change, the companies of the second wave, and
the fields that were taken back ("held"): their new text stays in the template's file, so a later change of another
text must not carry it along. Empty: everyone reads the template's own columns. Only the instruction texts wait; tools
and settings apply at once.
"""
from __future__ import annotations

from datetime import UTC, datetime, timedelta
from math import ceil
from typing import Any

import structlog
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

logger = structlog.get_logger(__name__)

TEXT_FIELDS = ("instructions_soul", "instructions_agents", "instructions_tools", "instructions_persona")
# "Sofy" and "Agent Studio E2E Test": nobody real writes to them.
TEST_COMPANIES = frozenset({"cmvgsn2wg01mfjux20yv27uqv", "cmxzbgcpp00djjuafrnwxs44r"})
# How long a change stays with the test companies, then with the first quarter. "all" and "back" wait for nothing.
WAVE_HOURS = {"test": 1, "some": 24}


def _clean(value: Any) -> str:
    return value.replace("\r\n", "\n").strip() if isinstance(value, str) else ""


def _release(template: Any) -> dict[str, Any]:
    release = getattr(template, "text_release", None)
    return release if isinstance(release, dict) else {}


def own_columns(template: Any) -> dict[str, str]:
    """The newest texts: what the template file or the super admin says."""
    values = {field: getattr(template, field, None) for field in TEXT_FIELDS}
    return {field: value if isinstance(value, str) else "" for field, value in values.items()}


def previous_texts(template: Any) -> dict[str, str]:
    """The texts from before the last change, for going back to. Empty when nothing changed yet."""
    return _release(template).get("previous") or {}


def held_fields(template: Any) -> list[str]:
    """Taken back earlier and not rewritten since: nobody reads the new text of these."""
    return _release(template).get("held") or []


def changed_fields(template: Any) -> list[str]:
    """What the change now on its way, or taken back, is about."""
    newest = own_columns(template)
    skip = [] if _release(template).get("stage") == "back" else held_fields(template)
    return [f for f, old in previous_texts(template).items() if f not in skip and _clean(old) != _clean(newest[f])]


def reads_newest(template: Any, company_id: str | None) -> bool:
    release = _release(template)
    stage = release.get("stage")
    if stage in WAVE_HOURS and company_id in TEST_COMPANIES:
        return True
    return stage not in ("test", "some", "back") or (stage == "some" and company_id in (release.get("companies") or []))


def texts_for(template: Any, company_id: str | None) -> dict[str, str]:
    """The template's texts as this company reads them now."""
    newest, previous = own_columns(template), previous_texts(template)
    old = {f: previous[f] for f in (held_fields(template) if reads_newest(template, company_id) else previous)}
    # An empty text is filled from the template's file when the prompt is built, and that is the new one. A line break
    # keeps it empty.
    return {**newest, **{f: text if _clean(text) or not _clean(newest[f]) else "\n" for f, text in old.items()}}


def release_view(template: Any) -> dict[str, Any] | None:
    """The last change as the super admin sees it. None when there is nothing to go back to."""
    release, changed = _release(template), changed_fields(template)
    if not changed:
        return None
    wait = WAVE_HOURS.get(release["stage"])
    since = datetime.fromisoformat(release["since"])
    return {
        "stage": release["stage"],
        "since": since.isoformat(),
        "next_at": (since + timedelta(hours=wait)).isoformat() if wait else None,
        "changed": changed,
        "previous": {field: previous_texts(template)[field] for field in changed},
        "held": [] if release["stage"] == "back" else held_fields(template),
    }


def set_stage(template: Any, stage: str, **more: Any) -> None:
    template.text_release = {**_release(template), "stage": stage, "since": datetime.now(UTC).isoformat(), **more}


def start_release(template: Any, before: dict[str, str]) -> None:
    """Called after the template's texts were written, with the texts from before."""
    newest = own_columns(template)
    rewritten = [field for field in TEXT_FIELDS if _clean(before[field]) != _clean(newest[field])]
    if not rewritten or not any(before.values()):
        return
    stage, previous = _release(template).get("stage"), previous_texts(template)
    # While a change is still on its way, or was taken back, most companies are on the texts from before it.
    stable = previous if stage in ("test", "some", "back") else {**before, **{f: previous[f] for f in held_fields(template)}}
    taken_back = changed_fields(template) if stage == "back" else held_fields(template)
    held = [field for field in taken_back if field not in rewritten]
    if all(field in held or _clean(stable[field]) == _clean(newest[field]) for field in TEXT_FIELDS):
        # The change was undone before it got anywhere.
        if held:
            set_stage(template, "back", previous=stable, held=held, companies=[])
        else:
            template.text_release = None
        return
    set_stage(template, "test", previous=stable, held=held, companies=[])
    logger.info("template_release_started", slug=template.slug, changed=changed_fields(template))


async def _first_quarter(session: AsyncSession, slug: str) -> list[str]:
    """A quarter of the real companies on this template: the ones in use, the quietest first."""
    from src.agents.loader import template_slugs

    rows = await session.execute(
        text(
            "SELECT a.company_id FROM ai.agents a LEFT JOIN ai.ai_usage_events u "
            "ON u.agent_id = a.id AND u.created_at > now() - interval '7 days' "
            "WHERE a.template_slug = ANY(:slugs) AND a.status = 'ACTIVE' "
            "GROUP BY a.company_id ORDER BY count(u.id) = 0, count(u.id), a.company_id"
        ),
        {"slugs": template_slugs(slug)},
    )
    companies = [company for company in rows.scalars() if company not in TEST_COMPANIES]
    return companies[: ceil(len(companies) / 4)]


async def advance_releases(session: AsyncSession) -> list[str]:
    """Move every change that waited long enough to its next wave."""
    from src.db.models.agent import AgentTemplate

    waiting = await session.execute(
        select(AgentTemplate)
        .where(AgentTemplate.text_release["stage"].astext.in_(list(WAVE_HOURS)))
        .with_for_update(skip_locked=True)
    )
    moved = []
    for template in waiting.scalars():
        release = _release(template)
        if datetime.now(UTC) - datetime.fromisoformat(release["since"]) < timedelta(hours=WAVE_HOURS[release["stage"]]):
            continue
        companies = await _first_quarter(session, template.slug) if release["stage"] == "test" else []
        set_stage(template, "some" if companies else "all", companies=companies)
        moved.append(template.slug)
        logger.info("template_release_moved", slug=template.slug, stage=template.text_release["stage"], companies=len(companies))
    await session.commit()
    return moved
