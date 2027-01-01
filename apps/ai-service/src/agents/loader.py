from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import structlog
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.models.agent import AgentTemplate
from src.services.template_release import own_columns, start_release

logger = structlog.get_logger(__name__)

# Legacy template slugs removed in favor of their modern replacements.
# Kept as an alias map so any persisted company agent row or legacy caller
# referencing an archived slug resolves seamlessly without 404s.
DEPRECATED_TEMPLATE_ALIASES: dict[str, str] = {
    "swan-persistent-support-agent": "whatsapp-support-agent",
    "support-agent": "whatsapp-support-agent",
    "sales-rep-agent": "sales-rep-v2-agent",
    "sales-agent": "sales-rep-v2-agent",
    "sas-sales-agent": "facebook-sales-support-agent",
    "smart-seller-agent": "sales-rep-v2-agent",
    "order-agent": "whatsapp-support-agent",
    "marketing-agent": "facebook-media-buyer-agent",
    "manager-ceo": "executive-assistant-agent",
}


def canonical_template_slug(slug: str) -> str:
    """Resolve a removed legacy template slug to its active replacement."""
    cleaned = str(slug or "").strip()
    return DEPRECATED_TEMPLATE_ALIASES.get(cleaned, cleaned)


def template_slugs(slug: str) -> list[str]:
    """The template's slug and the removed ones that lead to it: older agents still carry those."""
    return [slug, *(old for old, new in DEPRECATED_TEMPLATE_ALIASES.items() if new == slug)]


def resolve_effective_model_policy(
    agent_policy: dict[str, Any] | None,
    template_policy: dict[str, Any] | None,
) -> dict[str, Any]:
    """Single Source of Truth for runtime model_policy resolution.

    Live-inherits ``template_policy`` so template updates (``agent.json`` -> DB
    seed) automatically propagate to both existing and newly hired agents.
    Individual agent overrides persisted via admin PUT (marked ``_override: True``)
    take precedence until cleared (``{}``).
    """
    db_p = dict(agent_policy or {})
    tpl_p = dict(template_policy or {})
    if db_p.get("_override"):
        return {k: v for k, v in db_p.items() if k != "_override"}
    if tpl_p:
        return tpl_p
    return {k: v for k, v in db_p.items() if k != "_override"}


def _get_agents_root() -> Path:
    settings = None
    try:
        from src.config import get_settings
        settings = get_settings()
    except Exception:
        pass
    if settings and settings.agents_templates_root:
        root = Path(settings.agents_templates_root)
        if root.exists():
            return root
    env_root = os.environ.get("BACKEND_AGENTS_ROOT", "")
    if env_root:
        p = Path(env_root)
        if p.exists():
            return p
    sites_dir = Path(__file__).resolve().parent.parent.parent.parent
    candidates = [
        sites_dir / "backend2" / "agents",
        sites_dir / "backend" / "agents",
        sites_dir.parent / "ai-service" / "agents",
        Path(__file__).resolve().parent.parent.parent / "agents",
    ]
    for c in candidates:
        if c.exists():
            return c
    return candidates[0]


def _read_md(entry_path: Path, ref: str | None) -> str | None:
    if not ref:
        return None
    md_path = entry_path / ref
    if md_path.exists():
        return md_path.read_text(encoding="utf-8")
    return None


def _discover_templates(agents_root: Path | None = None) -> list[dict[str, Any]]:
    """Discover agent.json files in the agents directory.
    
    Used by the seed script. At runtime, prefer DB-backed templates.
    """
    root = agents_root or _get_agents_root()
    if not root.exists():
        logger.warning("Agent templates directory not found", path=str(root))
        return []

    templates = []
    for entry in sorted(root.iterdir()):
        if entry.name == "_shared" or not entry.is_dir():
            continue
        manifest_path = entry / "agent.json"
        if not manifest_path.exists():
            continue
        try:
            with open(manifest_path, encoding="utf-8") as f:
                manifest = json.load(f)
        except Exception as e:
            logger.warning("Failed to load agent manifest", slug=entry.name, error=str(e))
            continue

        instructions = manifest.get("instructions", {})
        merged_config = dict(manifest.get("config") or {})
        if isinstance(manifest.get("channelToolProfiles"), dict):
            merged_config["channelToolProfiles"] = manifest["channelToolProfiles"]
        templates.append({
            "slug": manifest.get("slug", entry.name),
            "role": manifest.get("role", "").upper(),
            "name": manifest.get("name", entry.name),
            "version": manifest.get("version", "1.0.0"),
            "model_policy": manifest.get("modelPolicy") or {},
            "allowed_tools": manifest.get("allowedTools") or [],
            "forbidden_tools": manifest.get("forbiddenTools") or [],
            "allowed_skills": manifest.get("allowedSkills") or [],
            "channels": manifest.get("channels") or [],
            "guardrails": manifest.get("guardrails") or {},
            "persona_meta": manifest.get("personaMeta") or {},
            "instructions_agents": _read_md(entry, instructions.get("agents")),
            "instructions_soul": _read_md(entry, instructions.get("soul")),
            "instructions_tools": _read_md(entry, instructions.get("tools")),
            "instructions_persona": _read_md(entry, instructions.get("persona")),
            "human_approval": manifest.get("humanApproval") or {},
            "handoffs": manifest.get("handoffs") or [],
            "mcp_servers": manifest.get("mcpServers") or [],
            "budget": manifest.get("budget") or {},
            "output_schema": manifest.get("outputSchema"),
            "is_active": manifest.get("isActive", True),
            "config": merged_config,
            "tool_choice": merged_config.get("toolChoice"),
        })
    return templates


# Columns refreshed from the template files on every start. ``is_active`` is not
# here: switching a template off belongs to the super admin.
_FILE_FIELDS = (
    "name", "role", "version", "model_policy", "allowed_tools", "forbidden_tools",
    "allowed_skills", "channels", "guardrails", "persona_meta", "human_approval",
    "handoffs", "mcp_servers", "budget", "output_schema", "config", "tool_choice",
    "instructions_agents", "instructions_soul", "instructions_tools", "instructions_persona",
)


def _same_value(old: Any, new: Any) -> bool:
    if isinstance(old, str) or isinstance(new, str):
        return str(old or "").replace("\r\n", "\n").strip() == str(new or "").replace("\r\n", "\n").strip()
    if isinstance(old, list) and isinstance(new, list) and all(isinstance(v, str) for v in (*old, *new)):
        return sorted(old) == sorted(new)
    return (old or None) == (new or None)


def apply_admin_edits(template: AgentTemplate, changes: dict[str, Any]) -> None:
    """Store what the super admin changed and remember which columns they own.

    The template files are written over the table on every start, so an edit that
    is not remembered here lasts only until the next deploy.
    """
    edited = set(template.admin_fields or [])
    texts_before = own_columns(template)
    for field, value in changes.items():
        if _same_value(getattr(template, field), value):
            continue
        setattr(template, field, value)
        if field in _FILE_FIELDS:
            edited.add(field)
    template.admin_fields = sorted(edited)
    start_release(template, texts_before)


def _apply_file(template: AgentTemplate, data: dict[str, Any]) -> None:
    edited = set(template.admin_fields or [])
    texts_before = own_columns(template)
    for field in _FILE_FIELDS:
        if field not in edited:
            setattr(template, field, data[field])
    start_release(template, texts_before)


def has_template_file(slug: str) -> bool:
    target = canonical_template_slug(slug)
    return any(data["slug"] == target for data in _discover_templates())


def reset_to_file(template: AgentTemplate) -> bool:
    """Drop the super admin's edits. False when the template has no file to return to."""
    data = next((d for d in _discover_templates() if d["slug"] == template.slug), None)
    if data is None:
        return False
    template.admin_fields = []
    _apply_file(template, data)
    return True


async def seed_templates(session: AsyncSession) -> list[AgentTemplate]:
    """Upsert the template files into the database, keeping the super admin's edits."""
    templates = _discover_templates()
    if not templates:
        logger.warning("No agent templates found to seed")
        return []

    seeded: list[AgentTemplate] = []
    for data in templates:
        existing = await session.execute(
            select(AgentTemplate).where(AgentTemplate.slug == data["slug"])
        )
        template = existing.scalar_one_or_none()

        if template:
            _apply_file(template, data)
            seeded.append(template)
            logger.debug("Template exists, updated with file changes", slug=data["slug"])
        else:
            template = AgentTemplate(**data)
            session.add(template)
            seeded.append(template)
            logger.debug("Template created", slug=data["slug"])

    # Deactivate any legacy DB template rows whose folders were removed.
    deprecated_rows = (
        await session.execute(
            select(AgentTemplate).where(
                AgentTemplate.slug.in_(list(DEPRECATED_TEMPLATE_ALIASES.keys())),
                AgentTemplate.is_active == True,
            )
        )
    ).scalars().all()
    for legacy_tpl in deprecated_rows:
        legacy_tpl.is_active = False
        logger.info("Deactivated deprecated template", slug=legacy_tpl.slug)

    await session.commit()
    try:
        from src.prompts.template_registry import reset_prompt_registry
        reset_prompt_registry()
    except Exception:
        pass
    if seeded:
        logger.info("New templates seeded", count=len(seeded), slugs=[t.slug for t in seeded])
    else:
        logger.info("All templates already exist in DB, skipped")

    return seeded


def own_rules(rules: str | None, *agents_files: str | None) -> str:
    """The rules written for this agent, or "" when `rules` is only a copy of its AGENTS.md.

    Hiring used to save the template's AGENTS.md there, and nothing has updated it since, so once the
    agent's own AGENTS.md was edited the copy brought the old text back. The copy is told by its title,
    the one line that stays the same when the text under it is edited or its template gets a new version.
    """
    text = (rules or "").strip()
    titles = {(file or "").strip().split("\n", 1)[0].strip() for file in agents_files}
    return "" if text.split("\n", 1)[0].strip() in titles else text


async def get_template(slug: str, session: AsyncSession) -> AgentTemplate | None:
    resolved_slug = canonical_template_slug(slug)
    result = await session.execute(
        select(AgentTemplate).where(AgentTemplate.slug == resolved_slug)
    )
    tmpl = result.scalar_one_or_none()
    if tmpl:
        return tmpl

    # 2026 Resilient Fallback: If not yet seeded in DB, auto-discover directly from disk contract
    disk_templates = _discover_templates()
    match_data = next((d for d in disk_templates if d["slug"] == resolved_slug), None)
    if match_data:
        try:
            tmpl = AgentTemplate(**match_data)
            session.add(tmpl)
            await session.commit()
            logger.info("Auto-seeded template from disk on first access", slug=resolved_slug)
            return tmpl
        except Exception as e:
            logger.warning("Failed to persist auto-seeded template to DB, returning in-memory instance", slug=resolved_slug, error=str(e))
            return AgentTemplate(**match_data)

    return None


async def list_templates(session: AsyncSession, active_only: bool = False) -> list[AgentTemplate]:
    stmt = select(AgentTemplate)
    if active_only:
        stmt = stmt.where(AgentTemplate.is_active == True)
    stmt = stmt.order_by(AgentTemplate.role, AgentTemplate.slug)
    result = await session.execute(stmt)
    return list(result.scalars().all())


async def get_skills_for_agent(company_id: str, session: AsyncSession) -> list[dict[str, Any]]:
    """Fetch all enabled skills for the given company from the database."""
    from src.db.models.skill import Skill

    stmt = (
        select(Skill)
        .where(Skill.company_id == company_id, Skill.enabled == True)
        .order_by(Skill.priority.desc())
    )
    result = await session.execute(stmt)
    skills = result.scalars().all()

    return [
        {
            "name": s.name,
            "instructions": s.instructions,
            "allowed_tools": s.allowed_tools,
            "trigger_phrases": s.trigger_phrases,
            "channels": s.channels,
        }
        for s in skills
    ]
