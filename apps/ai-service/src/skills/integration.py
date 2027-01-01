from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

import structlog
from agent_framework import (
    FunctionTool,
    InlineSkill,
    Skill,
    SkillFrontmatter,
    SkillsProvider,
    SkillsSource,
)
from pydantic import BaseModel, Field

from src.skills.scope import current_skill_scope
from src.tools.names import canonical_tool_name

_SKILLS_ROOT = Path(__file__).resolve().parent.parent.parent / "skills"
_SKILL_CACHE_TTL: int = int(os.environ.get("MAXP_SKILL_CACHE_TTL", "300"))
MAX_INLINE_ALLOWED_SKILLS: int = int(os.environ.get("MAXP_MAX_INLINE_ALLOWED_SKILLS", "4"))
MAX_INLINE_ALLOWED_SKILLS_CHARS: int = int(os.environ.get("MAXP_MAX_INLINE_ALLOWED_SKILLS_CHARS", "4000"))

logger = structlog.get_logger(__name__)


def dedupe_playbook_instructions(raw: str) -> str:
    """Collapse verbatim/same-title duplicate `- [title] ...` rule blocks in a playbook.

    Keeps the header intact and retains the *latest* (most recent) entry when a
    rule title or normalized rule body was appended multiple times, preventing
    unbounded static prompt bloat without losing any unique merchant rule.
    """
    if not raw or "- [" not in raw:
        return raw

    marker = "## القواعد والدروس التشغيلية المعتمدة:"
    if marker in raw:
        head, body = raw.split(marker, 1)
        header_part = head.rstrip() + "\n\n" + marker
    else:
        header_part = ""
        body = raw

    preamble_lines: list[str] = []
    blocks: list[tuple[str, str]] = []
    cur_title = ""
    cur_lines: list[str] = []

    for line in body.splitlines():
        stripped = line.strip()
        if stripped.startswith("- ["):
            if cur_lines:
                blocks.append((cur_title, "\n".join(cur_lines).strip()))
            end_idx = stripped.find("]")
            cur_title = stripped[3:end_idx].strip() if end_idx != -1 else ""
            cur_lines = [line.rstrip()]
        elif cur_lines:
            cur_lines.append(line.rstrip())
        elif stripped:
            preamble_lines.append(line.rstrip())

    if cur_lines:
        blocks.append((cur_title, "\n".join(cur_lines).strip()))

    if len(blocks) <= 1:
        return raw

    def _norm_key(title: str, text_block: str) -> str:
        key_src = title or text_block[:180]
        return " ".join(key_src.lower().split())

    # Keep the LATEST occurrence per normalized rule title / body while preserving
    # chronological order of the winning entries.
    last_idx_by_key: dict[str, int] = {}
    for idx, (title, text_block) in enumerate(blocks):
        last_idx_by_key[_norm_key(title, text_block)] = idx

    deduped = [
        text_block
        for idx, (title, text_block) in enumerate(blocks)
        if last_idx_by_key[_norm_key(title, text_block)] == idx
    ]
    if len(deduped) == len(blocks):
        return raw

    parts: list[str] = []
    if header_part:
        parts.append(header_part)
    if preamble_lines:
        parts.append("\n".join(preamble_lines))
    parts.append("\n\n".join(deduped))
    return "\n\n".join(parts) + "\n"

# ── In-memory DB cache (preloaded at startup) ────────────────────────────────
# Populated by preload_skills_from_db() after seed_skills().
# Key = skill_id, Value = normalized metadata dict.
_db_skills_cache: dict[str, dict[str, Any]] = {}

# ── Tenant-scoped learned skills cache (Hermes Multi-Tenant Engine) ──────────
# Key = company_id, Value = dict[skill_id, normalized metadata dict].
_tenant_skills_cache: dict[str, dict[str, dict[str, Any]]] = {}
# When each company was last read. The API and the worker are separate processes, so a rule
# stopped through one reaches the other only when its copy is read again.
_tenant_skills_loaded_at: dict[str, float] = {}
_TENANT_SKILLS_TTL = 60

# ── TTL File Cache (fallback) ────────────────────────────────────────────────
_skill_meta_cache: dict[str, tuple[float, dict[str, Any] | None]] = {}
_skill_json_cache: dict[str, tuple[float, dict[str, Any] | None]] = {}
_skill_md_cache: dict[str, tuple[float, str | None]] = {}

# Filesystem index of app-bound skills (metadata only) — lets an agent see
# what an active app offers without granting it.
_app_skill_index_cache: tuple[float, list[dict[str, Any]]] | None = None


def _cache_get(cache: dict[str, tuple[float, Any]], key: str, ttl: int | None = None) -> Any | None:
    ttl = ttl if ttl is not None else _SKILL_CACHE_TTL
    entry = cache.get(key)
    if entry and (time.monotonic() - entry[0]) < ttl:
        return entry[1]
    return None


def _cache_set(cache: dict[str, tuple[float, Any]], key: str, value: Any) -> None:
    cache[key] = (time.monotonic(), value)


def register_tenant_skill_in_cache(company_id: str, skill_meta: dict[str, Any]) -> None:
    """Registers a dynamically learned skill for a specific merchant tenant."""
    if not company_id or not skill_meta:
        return
    if company_id not in _tenant_skills_cache:
        _tenant_skills_cache[company_id] = {}
    skill_id = skill_meta.get("id") or skill_meta.get("skill_id")
    if skill_id:
        _tenant_skills_cache[company_id][skill_id] = skill_meta


def get_tenant_skills_from_cache(company_id: str) -> list[dict[str, Any]]:
    """Returns all cached learned skills for a specific merchant tenant."""
    if not company_id or company_id not in _tenant_skills_cache:
        return []
    return list(_tenant_skills_cache[company_id].values())


def clear_skills_cache(skill_id: str | None = None, company_id: str | None = None) -> None:
    global _app_skill_index_cache
    if company_id:
        if skill_id and company_id in _tenant_skills_cache:
            _tenant_skills_cache[company_id].pop(skill_id, None)
        else:
            _tenant_skills_cache.pop(company_id, None)
    elif skill_id:
        _skill_meta_cache.pop(skill_id, None)
        _skill_json_cache.pop(skill_id, None)
        _skill_md_cache.pop(skill_id, None)
        _db_skills_cache.pop(skill_id, None)
    else:
        _skill_meta_cache.clear()
        _skill_json_cache.clear()
        _skill_md_cache.clear()
        _db_skills_cache.clear()
        _tenant_skills_cache.clear()
        _app_skill_index_cache = None


async def hydrate_tenant_skills_from_db(company_id: str, session: Any = None) -> list[dict[str, Any]]:
    """Load tenant-scoped skills and playbooks from PostgreSQL into _tenant_skills_cache.
    Ensures learned rules and custom skills persist across PM2 reloads and service restarts.
    """
    if not company_id:
        return []

    loaded_at = _tenant_skills_loaded_at.get(company_id)
    if _tenant_skills_cache.get(company_id) and loaded_at is not None and time.monotonic() - loaded_at < _TENANT_SKILLS_TTL:
        return get_tenant_skills_from_cache(company_id)

    from sqlalchemy import select as sa_select
    from src.db.models.skill import Skill as SkillModel

    async def _do_load(sess: Any) -> list[dict[str, Any]]:
        result = await sess.execute(sa_select(SkillModel).where(SkillModel.company_id == company_id))
        rows = result.scalars().all()
        skills = [row for row in rows if row.enabled]
        for row in rows:
            if not row.enabled:
                # An agent may also hold the skill by id, which is read from this cache.
                _db_skills_cache.pop(row.id, None)
        _tenant_skills_cache.pop(company_id, None)
        _tenant_skills_loaded_at[company_id] = time.monotonic()
        for skill in skills:
            register_tenant_skill_in_cache(company_id, {
                "id": skill.id,
                "name": skill.name,
                "description": skill.description or "",
                "instructions": skill.instructions or skill.content or "",
                "content": skill.content or skill.instructions or "",
                "allowed_tools": skill.allowed_tools or [],
                "trigger_phrases": skill.trigger_phrases or "",
                "enabled": skill.enabled,
                "priority": skill.priority,
                "app_slug": getattr(skill, "app_slug", None),
                "skill_metadata": skill.skill_metadata or {},
            })
        logger.info("tenant_skills_hydrated_from_db", company_id=company_id, count=len(skills))
        return get_tenant_skills_from_cache(company_id)

    if session is not None:
        return await _do_load(session)

    try:
        from src.db.session import async_session
        if async_session:
            async with async_session() as new_session:
                return await _do_load(new_session)
    except Exception as exc:
        logger.warning("hydrate_tenant_skills_from_db_failed", company_id=company_id, error=str(exc))

    return []


async def preload_skills_from_db(session: Any) -> None:
    """Load all skills from DB into _db_skills_cache.
    Called after seed_skills so the in-memory cache reflects DB state.
    """
    from sqlalchemy import select as sa_select
    from src.db.models.skill import Skill as SkillModel
    result = await session.execute(sa_select(SkillModel))
    skills = result.scalars().all()
    _db_skills_cache.clear()
    for skill in skills:
        if not skill.enabled:
            continue
        allowed = skill.allowed_tools or []
        raw_triggers = skill.trigger_phrases or ""
        trigger_list = [t.strip() for t in raw_triggers.split(",") if t.strip()] if raw_triggers else []
        _db_skills_cache[skill.id] = {
            "id": skill.id,
            "company_id": getattr(skill, "company_id", None) or "",
            "name": skill.name,
            "description": skill.description or "",
            "instructions": skill.content or skill.instructions or "",
            "allowed_tools": [canonical_tool_name(t) for t in allowed],
            "trigger_phrases": trigger_list,
            "requires_human_approval": bool(skill.requires_human_approval),
            "max_tool_count": int(skill.max_tool_count or 0),
            "app_slug": getattr(skill, "app_slug", None),
        }
    logger.info("skills_cache_loaded_from_db", count=len(_db_skills_cache))


# ── File-based helpers (fallback) ────────────────────────────────────────────


def _read_skill_json(skill_dir: Path) -> dict[str, Any] | None:
    skill_id = skill_dir.name
    cached = _cache_get(_skill_json_cache, skill_id)
    if cached is not None:
        return cached
    try:
        data = json.loads((skill_dir / "skill.json").read_text(encoding="utf-8"))
        _cache_set(_skill_json_cache, skill_id, data)
        return data
    except (FileNotFoundError, json.JSONDecodeError, OSError) as exc:
        logger.warning("skill_json_read_failed", path=str(skill_dir), error=str(exc))
        _cache_set(_skill_json_cache, skill_id, None)
        return None


def _read_skill_md(skill_dir: Path) -> str | None:
    skill_id = skill_dir.name
    cached = _cache_get(_skill_md_cache, skill_id)
    if cached is not None:
        return cached
    path = skill_dir / "SKILL.md"
    if not path.exists():
        _cache_set(_skill_md_cache, skill_id, None)
        return None
    try:
        content = path.read_text(encoding="utf-8")
        _cache_set(_skill_md_cache, skill_id, content)
        return content
    except OSError as exc:
        logger.warning("skill_md_read_failed", path=str(path), error=str(exc))
        _cache_set(_skill_md_cache, skill_id, None)
        return None


def _skill_metadata_from_dir(skill_dir: Path) -> dict[str, Any] | None:
    skill_id = skill_dir.name
    # 1. DB cache (source of truth after seed)
    if skill_id in _db_skills_cache:
        return _db_skills_cache[skill_id]
    # 2. File TTL cache
    cached = _cache_get(_skill_meta_cache, skill_id)
    if cached is not None:
        return cached
    # 3. Read from files
    config = _read_skill_json(skill_dir)
    if not config:
        _cache_set(_skill_meta_cache, skill_id, None)
        return None
    content = _read_skill_md(skill_dir)
    if content is None:
        _cache_set(_skill_meta_cache, skill_id, None)
        return None
    raw_tools = config.get("allowedTools", [])
    raw_triggers = config.get("triggerPhrases", [])
    meta = {
        "id": config.get("id", skill_dir.name),
        "name": config.get("displayName", skill_dir.name),
        "description": config.get("description", ""),
        "instructions": content,
        "allowed_tools": [canonical_tool_name(t) for t in raw_tools],
        "trigger_phrases": raw_triggers if isinstance(raw_triggers, list) else [],
        "requires_human_approval": bool(config.get("requiresHumanApproval", False)),
        "max_tool_count": int(config.get("maxToolCount", 0) or 0),
        "app_slug": config.get("appSlug"),
    }
    _cache_set(_skill_meta_cache, skill_id, meta)
    return meta


def _get_skill_meta(skill_id: str) -> dict[str, Any] | None:
    """Get skill metadata by ID — DB cache first, then files."""
    if skill_id in _db_skills_cache:
        return _db_skills_cache[skill_id]
    skill_dir = _SKILLS_ROOT / skill_id
    if skill_dir.is_dir():
        return _skill_metadata_from_dir(skill_dir)
    return None


def _get_allowed_skill_dirs(allowed_skills: set[str]) -> list[Path]:
    result: list[Path] = []
    for skill_id in sorted(allowed_skills):
        skill_dir = _SKILLS_ROOT / skill_id
        if skill_dir.is_dir() and (skill_dir / "SKILL.md").exists():
            result.append(skill_dir)
    return result


def _iter_allowed_skills_meta(allowed_skills: set[str]):
    """Iterate skill metadata — DB cache first, files fallback."""
    for skill_id in sorted(allowed_skills):
        meta = _get_skill_meta(skill_id)
        if meta:
            yield meta


def resolve_skill_context(
    planned_tool_names: set[str],
    agent_allowed_skills: set[str],
) -> dict[str, Any] | None:
    if not planned_tool_names or not agent_allowed_skills:
        return None
    planned_canonical = {canonical_tool_name(t) for t in planned_tool_names}
    candidates: list[tuple[int, dict[str, Any]]] = []
    for meta in _iter_allowed_skills_meta(agent_allowed_skills):
        skill_tools = set(meta.get("allowed_tools", []))
        overlap = len(planned_canonical & skill_tools)
        if overlap:
            candidates.append((overlap, meta))
    if not candidates:
        return None
    # Largest overlap first; among ties, approval-requiring skills win (fail-safe)
    candidates.sort(key=lambda x: (-x[0], not x[1]["requires_human_approval"], x[1]["id"]))
    meta = candidates[0][1]
    return {
        "skill_id": meta["id"],
        "requires_human_approval": meta["requires_human_approval"],
        "max_tool_count": meta["max_tool_count"],
    }


from src.agents.role_registry import get_role, all_roles
from src.tools.facts import ToolFacts

ROLE_DOMAIN_MAP: dict[str, set[str]] = {
    k: {spec.domain, "GENERAL", *[s.upper() for s in spec.approval_policy.get("allowed_scopes", [])]}
    for k, spec in all_roles().items()
}
ROLE_DOMAIN_MAP.update({
    "CUSTOMER_SUPPORT": {"CUSTOMER_SUPPORT", "SUPPORT", "GENERAL"},
    "GENERAL": {"GENERAL"},
    "AOV_SPECIALIST": {"AOV", "STORE_OPS", "DISCOUNTS", "OFFERS", "SHIPPING", "CONVERSION", "GENERAL"},
    "AOV": {"AOV", "STORE_OPS", "DISCOUNTS", "OFFERS", "SHIPPING", "CONVERSION", "GENERAL"},
})



def get_all_skills_metadata() -> list[dict[str, Any]]:
    """Return metadata for all filesystem catalog skills (company-agnostic discovery)."""
    entries: list[dict[str, Any]] = []
    try:
        for skill_dir in sorted(_SKILLS_ROOT.iterdir()):
            if not skill_dir.is_dir():
                continue
            meta = _skill_metadata_from_dir(skill_dir)
            if meta:
                entries.append(meta)
    except OSError as exc:
        logger.warning("catalog_skills_metadata_failed", error=str(exc))
    return entries


def _get_app_skill_index() -> list[dict[str, Any]]:
    """Metadata index of filesystem skills bound to a marketplace app.

    Discovery only: the prompt lists these as available-but-not-enabled so the
    agent can ask the merchant, never grant them itself. Cached for 5 minutes.
    """
    global _app_skill_index_cache
    now = time.monotonic()
    if _app_skill_index_cache is not None and now - _app_skill_index_cache[0] < _SKILL_CACHE_TTL:
        return _app_skill_index_cache[1]

    entries: list[dict[str, Any]] = []
    try:
        for skill_dir in sorted(_SKILLS_ROOT.iterdir()):
            if not skill_dir.is_dir():
                continue
            config = _read_skill_json(skill_dir)
            if not config:
                continue
            app_slug = str(config.get("appSlug") or "").strip().lower()
            if not app_slug:
                continue
            entries.append({
                "id": config.get("id", skill_dir.name),
                "name": config.get("displayName", skill_dir.name),
                "description": str(config.get("description") or "")[:70],
                "app_slug": app_slug,
            })
    except OSError as exc:
        logger.warning("app_skill_index_failed", error=str(exc))

    _app_skill_index_cache = (now, entries)
    return entries


def _visible_for_active_apps(app_slug: str | None, active_app_slugs: set[str] | None) -> bool:
    """Hide app-bound skills unless the tenant has that app active.

    ``None`` keeps legacy callers (no tenant context) unchanged; callers with a
    tenant pass a set — an empty set (lookup failed or no apps) hides app-bound
    skills, never core skills.
    """
    if not app_slug or active_app_slugs is None:
        return True
    return str(app_slug).strip().lower() in active_app_slugs


def get_skills_block_parts(
    allowed_skills: set[str] | None,
    company_id: str | None = None,
    agent_role: str | None = None,
    user_message: str | None = None,
    active_app_slugs: set[str] | None = None,
    max_inline_skills: int | None = None,
) -> tuple[str, str]:
    """Return ``(static_skills_block, dynamic_jit_skills_block)``.

    Keeping static agent skills, L0 index, invariant playbooks, and available app
    skills separate from message-triggered JIT skills prevents per-turn prefix
    invalidation for DeepSeek / OpenAI / Gemini KV caches.

    Progressive Disclosure (2026): when an agent has more than ``max_inline_skills``
    (default ``MAX_INLINE_ALLOWED_SKILLS = 4``) static skills, emit a compact,
    prefix-stable ``<skills_available>`` L0 index in the static block and inject
    trigger-matched full skill bodies in the dynamic JIT tail (or on demand via
    ``load_skill``) to prevent context rot on lightweight models like DeepSeek Flash.
    """
    lines: list[str] = []
    allowed_l0_lines: list[str] = []
    allowed_jit_lines: list[str] = []
    lower_user_msg = (user_message or "").lower()
    inline_limit = MAX_INLINE_ALLOWED_SKILLS if max_inline_skills is None else max(0, int(max_inline_skills))

    if allowed_skills:
        visible_metas = [
            meta
            for meta in _iter_allowed_skills_meta(allowed_skills)
            if _visible_for_active_apps(meta.get("app_slug"), active_app_slugs)
        ]
        total_inline_chars = sum(len(str(meta.get("instructions") or "")) for meta in visible_metas)
        if len(visible_metas) <= inline_limit and total_inline_chars <= MAX_INLINE_ALLOWED_SKILLS_CHARS:
            for meta in visible_metas:
                lines.append(f'<skill id="{meta["id"]}">')
                lines.append(f'<name>{meta["name"]}</name>')
                lines.append(f'<description>{meta["description"]}</description>')
                triggers = meta.get("trigger_phrases", [])
                if triggers:
                    lines.append(f'<trigger_phrases>{" | ".join(triggers[:10])}</trigger_phrases>')
                allowed = meta.get("allowed_tools", [])
                if allowed:
                    lines.append(f'<allowed_tools>{" ".join(allowed)}</allowed_tools>')
                lines.append(meta["instructions"])
                lines.append("</skill>")
        else:
            for meta in visible_metas:
                triggers = [str(t).strip() for t in (meta.get("trigger_phrases") or []) if str(t).strip()]
                allowed = meta.get("allowed_tools", [])
                allowed_l0_lines.append(f'  <skill id="{meta["id"]}">')
                allowed_l0_lines.append(f'    <name>{meta["name"]}</name>')
                allowed_l0_lines.append(f'    <description>{meta["description"]}</description>')
                if triggers:
                    allowed_l0_lines.append(f'    <trigger_phrases>{" | ".join(triggers[:6])}</trigger_phrases>')
                if allowed:
                    allowed_l0_lines.append(f'    <allowed_tools>{" ".join(allowed)}</allowed_tools>')
                allowed_l0_lines.append("  </skill>")
                if lower_user_msg and triggers and any(t.lower() in lower_user_msg for t in triggers):
                    allowed_jit_lines.append(f'<skill id="{meta["id"]}">')
                    allowed_jit_lines.append(f'<name>{meta["name"]}</name>')
                    allowed_jit_lines.append(meta["instructions"])
                    allowed_jit_lines.append("</skill>")

    # Hermes Multi-Tenant Progressive Disclosure (L0 Index vs L1 Active Skills)
    l0_index_parts: list[str] = []
    l1_static_playbooks: list[str] = []
    l1_dynamic_jit_parts: list[str] = []

    if company_id:
        allowed_domains = ROLE_DOMAIN_MAP.get(agent_role.upper(), {get_role(agent_role).domain, "GENERAL"}) if agent_role else None
        tenant_skills = sorted(
            get_tenant_skills_from_cache(company_id),
            key=lambda s: str(s.get("id") or s.get("name") or ""),
        )
        lower_user_msg = (user_message or "").lower()

        for t_skill in tenant_skills:
            if not t_skill.get("enabled", True):
                continue
            if not _visible_for_active_apps(t_skill.get("app_slug"), active_app_slugs):
                continue

            meta = t_skill.get("skill_metadata") or {}
            # Verify status is ACTIVE (or not PENDING/REJECTED)
            status = meta.get("status") or ("ACTIVE" if t_skill.get("enabled") else "PENDING_APPROVAL")
            if status != "ACTIVE":
                continue

            skill_domain = (meta.get("skill_type") or "GENERAL").upper()
            # The sales-closing playbook (learner.py) belongs to the sales roles' domain.
            if skill_domain == "SALES_CLOSING":
                skill_domain = "SALES"
            if allowed_domains and skill_domain not in allowed_domains:
                continue  # Role-based domain isolation: skip non-matching skills

            skill_id = t_skill.get("id") or ""
            skill_name = t_skill.get("name") or "مهارة تشغيلية"
            # Hermes standard: description <= 60 chars ending with a period
            raw_desc = t_skill.get("description") or skill_name
            desc_60 = raw_desc[:59].strip()
            if not desc_60.endswith("."):
                desc_60 = f"{desc_60}."

            raw_trig = meta.get("trigger_phrases") or t_skill.get("trigger_phrases") or []
            if isinstance(raw_trig, str):
                triggers = [t.strip() for t in raw_trig.split(",") if t.strip()]
            elif isinstance(raw_trig, list):
                triggers = [str(t).strip() for t in raw_trig if str(t).strip()]
            else:
                triggers = []

            # Separate invariant playbooks (cache-safe) from message-triggered JIT skills (dynamic)
            is_playbook = (
                "playbook" in skill_id.lower()
                or meta.get("skill_type") == "PLAYBOOK"
                or (allowed_domains and skill_domain in allowed_domains and "playbook" in skill_name.lower())
            )
            is_jit_hit = (
                not is_playbook
                and bool(lower_user_msg and triggers and any(trig in lower_user_msg for trig in triggers))
            )

            safe_id = str(skill_id).replace('"', "'").replace("<", "").replace(">", "")
            safe_name = str(skill_name).replace('"', "'").replace("<", "").replace(">", "")

            if is_playbook:
                instr = dedupe_playbook_instructions(t_skill.get("instructions") or t_skill.get("content") or "")
                if instr:
                    safe_instr = (
                        instr.strip()
                        .replace("</active_skill>", "&lt;/active_skill&gt;")
                        .replace("</active_tenant_skills>", "&lt;/active_tenant_skills&gt;")
                        .replace("</available_skills>", "&lt;/available_skills&gt;")
                    )
                    l1_static_playbooks.append(
                        f'<active_skill id="{safe_id}" name="{safe_name}">'
                        f'\n{safe_instr}\n'
                        f'</active_skill>'
                    )
            else:
                # Always keep non-playbook skills in the invariant L0 index so static prefix never shifts
                safe_desc = str(desc_60).replace('"', "'").replace("<", "").replace(">", "")
                triggers_repr = ", ".join(triggers[:4]).replace('"', "'").replace("<", "").replace(">", "") if triggers else "عام"
                l0_index_parts.append(
                    f'  <skill id="{safe_id}" name="{safe_name}" description="{safe_desc}" triggers="{triggers_repr}" />'
                )
                if is_jit_hit:
                    instr = t_skill.get("instructions") or t_skill.get("content") or ""
                    if instr:
                        safe_instr = (
                            instr.strip()
                            .replace("</active_skill>", "&lt;/active_skill&gt;")
                            .replace("</active_tenant_skills>", "&lt;/active_tenant_skills&gt;")
                            .replace("</available_skills>", "&lt;/available_skills&gt;")
                        )
                        l1_dynamic_jit_parts.append(
                            f'<active_skill id="{safe_id}" name="{safe_name}">'
                            f'\n{safe_instr}\n'
                            f'</active_skill>'
                        )

    # Discovery-only index: skills shipped by an active app but not enabled for
    # this agent. Listing them is visibility, not a grant — load_skill/gateway
    # still reject them.
    available_app_parts: list[str] = []
    if active_app_slugs is not None:
        allowed_ids = {str(s) for s in (allowed_skills or ())}
        for entry in _get_app_skill_index():
            if entry["app_slug"] not in active_app_slugs or entry["id"] in allowed_ids:
                continue
            desc = str(entry.get("description") or "").replace('"', "&quot;")
            available_app_parts.append(
                f'  <skill id="{entry["id"]}" name="{entry["name"]}" '
                f'app="{entry["app_slug"]}" description="{desc}" />'
            )

    static_result: list[str] = []
    if lines:
        static_result.append("<skills>\n" + "\n".join(lines) + "\n</skills>")
    if allowed_l0_lines:
        static_result.append(
            "<skills_available>\n"
            "Available skills — call load_skill('<skill_id>') to load full instructions when needed:\n"
            + "\n".join(allowed_l0_lines)
            + "\n</skills_available>"
        )

    if l0_index_parts:
        static_result.append(
            f'<available_skills company_id="{company_id}">\n'
            + "\n".join(l0_index_parts)
            + "\n</available_skills>"
        )

    if l1_static_playbooks:
        static_result.append(
            f'<active_tenant_skills company_id="{company_id}">\n'
            + "\n".join(l1_static_playbooks)
            + "\n</active_tenant_skills>"
        )

    if available_app_parts:
        static_result.append(
            "<available_app_skills>\n"
            "  <note>Not enabled for this agent — ask the merchant to enable before use.</note>\n"
            + "\n".join(available_app_parts)
            + "\n</available_app_skills>"
        )

    dynamic_parts: list[str] = []
    if allowed_jit_lines:
        dynamic_parts.append('<skills mode="jit">\n' + "\n".join(allowed_jit_lines) + "\n</skills>")
    if l1_dynamic_jit_parts:
        dynamic_parts.append(
            f'<active_tenant_skills company_id="{company_id}" mode="jit">\n'
            + "\n".join(l1_dynamic_jit_parts)
            + "\n</active_tenant_skills>"
        )
    dynamic_result = ("\n\n" + "\n\n".join(dynamic_parts)) if dynamic_parts else ""

    static_block = ("\n\n" + "\n\n".join(static_result)) if static_result else ""
    return static_block, dynamic_result


def get_skills_block(
    allowed_skills: set[str] | None,
    company_id: str | None = None,
    agent_role: str | None = None,
    user_message: str | None = None,
    active_app_slugs: set[str] | None = None,
    max_inline_skills: int | None = None,
) -> str:
    static_block, dynamic_block = get_skills_block_parts(
        allowed_skills=allowed_skills,
        company_id=company_id,
        agent_role=agent_role,
        user_message=user_message,
        active_app_slugs=active_app_slugs,
        max_inline_skills=max_inline_skills,
    )
    return static_block + dynamic_block



def get_l1_skills_block(allowed_skills: set[str] | None) -> str:
    if not allowed_skills:
        return ""
    lines: list[str] = []
    for meta in _iter_allowed_skills_meta(allowed_skills):
        lines.append(f'  <skill id="{meta["id"]}">')
        lines.append(f'    <name>{meta["name"]}</name>')
        lines.append(f'    <description>{meta["description"]}</description>')
        lines.append("  </skill>")
    if not lines:
        return ""
    return "\n" + "\n".join([
        "<skills_available>",
        "Available skills — call load_skill('<skill_id>') to load full instructions:",
        *lines,
        "</skills_available>",
    ])


async def _load_skill_handler(skill_id: str, company_id: str = "") -> str:
    """Load full skill instructions — enforces tenant isolation for company-scoped skills."""
    if not skill_id or not skill_id.strip():
        return "Error: Skill ID cannot be empty."
    sid = skill_id.strip()

    # A skill id supplied by the model is not an authorization: only skills
    # bound to this agent/task (or created by this tenant) may be loaded.
    scope = current_skill_scope()
    if scope is not None:
        allowed = sid in scope.allowed_skills
        if not allowed and scope.company_id:
            allowed = any(
                str(s.get("id") or "") == sid
                for s in get_tenant_skills_from_cache(scope.company_id)
            )
        if not allowed:
            return f"Error: Skill '{sid}' is not available to this agent."

    meta = _get_skill_meta(sid)
    if meta is None:
        return f"Error: Skill '{sid}' not found."

    effective_company = str(company_id or (scope.company_id if scope is not None else "") or "").strip()
    owner_company = str(meta.get("company_id") or "").strip()
    if owner_company and owner_company != effective_company:
        return f"Error: Skill '{sid}' not found."

    if scope is not None and meta.get("app_slug"):
        from src.tools.app_scope import is_app_active

        if not await is_app_active(scope.company_id, meta.get("app_slug")):
            return f"Error: Skill '{sid}' belongs to an app that is not active for this company."

    instructions = meta.get("instructions", "")
    header = f"# Skill: {meta['name']}\nDescription: {meta['description']}\n\n"
    allowed = meta.get("allowed_tools", [])
    tools_line = f"Available tools: {', '.join(allowed)}\n\n" if allowed else ""
    return header + tools_line + instructions


async def _read_skill_resource_handler(skill_id: str, resource_name: str) -> str:
    if not skill_id or not skill_id.strip() or not resource_name or not resource_name.strip():
        return "Error: Skill ID and resource name are required."
    sid = skill_id.strip()
    rname = resource_name.strip()
    if ".." in sid or "/" in sid or "\\" in sid or "\x00" in sid:
        return "Error: Invalid skill ID."
    if ".." in rname or "\\" in rname or rname.startswith("/") or "\x00" in rname:
        return "Error: Invalid resource name."
    scope = current_skill_scope()
    if scope is not None and sid not in scope.allowed_skills:
        return f"Error: Skill '{sid}' is not available to this agent."
    skills_root_resolved = _SKILLS_ROOT.resolve()
    skill_dir = (_SKILLS_ROOT / sid).resolve()
    if not skill_dir.is_relative_to(skills_root_resolved) or skill_dir == skills_root_resolved or not skill_dir.is_dir():
        return f"Error: Skill '{skill_id}' not found."
    for subdir in ("references", "assets", ""):
        candidate = (skill_dir / subdir / rname if subdir else skill_dir / rname).resolve()
        if not candidate.is_relative_to(skill_dir):
            return "Error: Access denied."
        if candidate.exists() and candidate.is_file():
            try:
                return candidate.read_text(encoding="utf-8")
            except OSError as exc:
                return f"Error: Failed to read resource '{resource_name}': {exc}"
    return f"Error: Resource '{resource_name}' not found in skill '{skill_id}'."


# A model class, like every other tool: with a plain schema the chat has nothing to build the input from.
class LoadSkillInput(BaseModel):
    skill_id: str = Field(description="The skill ID to load instructions for (from <skills_available>).")


class ReadSkillResourceInput(BaseModel):
    skill_id: str = Field(description="The skill ID.")
    resource_name: str = Field(description="File name inside the skill directory.")


async def load_skill(input_data: LoadSkillInput) -> str:
    return await _load_skill_handler(input_data.skill_id)


async def read_skill_resource(input_data: ReadSkillResourceInput) -> str:
    return await _read_skill_resource_handler(input_data.skill_id, input_data.resource_name)


load_skill_tool = FunctionTool(
    name="load_skill",
    description=(
        "Loads the full instructions for a specific skill. "
        "Call this when a task matches one of the available skills listed in <skills_available>. "
        "Pass the skill's id attribute value as skill_id."
    ),
    func=load_skill,
    input_model=LoadSkillInput,
    facts=ToolFacts("فتح مهارة", "read"),
)

read_skill_resource_tool = FunctionTool(
    name="read_skill_resource",
    description="Read a supplementary resource file from a skill directory.",
    func=read_skill_resource,
    input_model=ReadSkillResourceInput,
    facts=ToolFacts("قراءة ملف مهارة", "read"),
)

SKILL_TOOLS: list[FunctionTool] = [load_skill_tool, read_skill_resource_tool]


def get_skill_tool_names() -> list[str]:
    return [t.name for t in SKILL_TOOLS]


def get_skill_allowed_tools(skill_id: str) -> list[str]:
    """Return allowed tools for a skill — DB cache first, filesystem fallback.

    Replaces direct filesystem reads in BaseAgent._resolve_tools().
    """
    meta = _get_skill_meta(skill_id)
    if not meta:
        return []
    tools = meta.get("allowed_tools")
    if tools is not None:
        return [canonical_tool_name(str(t)) for t in tools]
    tools = meta.get("allowedTools", meta.get("tools", []))
    return [canonical_tool_name(str(t)) for t in tools]


def _build_inline_skill(skill_id: str) -> InlineSkill | None:
    meta = _get_skill_meta(skill_id)
    if not meta:
        return None
    frontmatter = SkillFrontmatter(
        id=meta["id"],
        name=meta["name"],
        description=meta["description"],
        allowed_tools=meta.get("allowed_tools", []),
        requires_human_approval=meta.get("requires_human_approval", False),
        max_tool_count=meta.get("max_tool_count", 0),
    )
    return InlineSkill(frontmatter=frontmatter, content=meta.get("instructions", ""))


def create_skills_provider(allowed_skills: set[str] | None) -> SkillsProvider | None:
    if not allowed_skills:
        return None
    inline_skills = []
    for skill_id in sorted(allowed_skills):
        skill = _build_inline_skill(skill_id)
        if skill:
            inline_skills.append(skill)
    if not inline_skills:
        return None
    return SkillsProvider(source=SkillsSource.INLINE, skills=inline_skills)
