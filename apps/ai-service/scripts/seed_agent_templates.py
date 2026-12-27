#!/usr/bin/env python3
"""Seed agent templates from backend/agents/*/agent.json into the database.

Usage:
    python -m scripts.seed_agent_templates

Runs on every deploy, once the new agent files are in place. The service does
the same on every start: both keep what the super admin edited.
"""
from __future__ import annotations

import asyncio

from src.agents.loader import seed_templates
from src.db import session as db


async def main() -> None:
    await db.init_db()
    try:
        async with db.async_session() as session:
            seeded = await seed_templates(session)
    finally:
        await db.close_db()
    print(f"Seeded {len(seeded)} agent templates.")


if __name__ == "__main__":
    asyncio.run(main())
