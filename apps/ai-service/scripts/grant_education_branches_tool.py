#!/usr/bin/env python3
"""Give every EDUCATION_CENTER agent the branch/hall tool (idempotent).

The chat pipeline gates tools by ``ai.agents.allowed_tools``; an agent created
before 2026-12-11 keeps its old list even though ``role_tools.yaml`` and the
education agent contract now ship ``education_branches_list``. This adds the
name where it is missing and never touches any other tool.

Usage (on the AI service host):
    python -m scripts.grant_education_branches_tool            # dry run
    python -m scripts.grant_education_branches_tool --apply    # write
"""
from __future__ import annotations

import argparse
import asyncio

from sqlalchemy import text

TOOL = "education_branches_list"

_SELECT = text(
    """
    SELECT id, company_id, name, COALESCE(allowed_tools, '[]'::jsonb) AS allowed_tools
      FROM ai.agents
     WHERE role = 'EDUCATION_CENTER'
       AND status <> 'ARCHIVED'
     ORDER BY company_id, name
    """
)

_UPDATE = text(
    """
    UPDATE ai.agents
       SET allowed_tools = COALESCE(allowed_tools, '[]'::jsonb) || to_jsonb(CAST(:tool AS text))
     WHERE id = :agent_id
    """
)


async def run(apply: bool) -> int:
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

    from src.config import get_settings

    settings = get_settings()
    engine = create_async_engine(settings.database_url, pool_size=2)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    total = 0
    changed = 0
    try:
        async with factory() as session:
            rows = (await session.execute(_SELECT)).fetchall()
            total = len(rows)
            for row in rows:
                tools = list(row.allowed_tools or [])
                if TOOL in tools:
                    print(f"  ok    {row.company_id} | {row.name}")
                    continue
                print(f"  add   {row.company_id} | {row.name}  ({len(tools)} tools)")
                if apply:
                    await session.execute(_UPDATE, {"agent_id": row.id, "tool": TOOL})
                changed += 1
            if apply:
                await session.commit()
    finally:
        await engine.dispose()

    verb = "Updated" if apply else "Would update"
    print(f"\n{verb} {changed}/{total} EDUCATION_CENTER agents.")
    return changed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write the change (default: dry run)")
    args = parser.parse_args()
    asyncio.run(run(args.apply))


if __name__ == "__main__":
    main()
