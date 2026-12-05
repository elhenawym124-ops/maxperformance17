"""Partner agent contract validation.

Validates a submitted agent contract (agent.json + prompt files) before it can
be submitted for review and published to the marketplace. Structure-only checks
that mirror the runtime: the instance's explicit tool list IS the allowlist
(base.py effective_allowed), so tools must resolve in the tool registry and must
not hit the role's forbidden prefixes. Eval scenarios are checked for shape only
(no runner executes them yet).

Mirrors the marketplace category list in
apps/backend/services/agentCategoryService.js — keep both in sync.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from src.agents.role_registry import all_roles

SKILLS_DIR = Path(__file__).resolve().parent.parent.parent / "skills"
AGENTS_DIR = Path(__file__).resolve().parent.parent.parent.parent / "backend" / "agents"

VALID_CATEGORIES = {
    "executive",
    "sales",
    "support",
    "operations",
    "marketing",
    "growth",
    "healthcare",
    "education",
    "hospitality",
    "hr",
}
VALID_TIERS = {"free", "pro"}
VALID_CHANNELS = {"whatsapp", "facebook", "voice", "dashboard", "storefront", "browser"}

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,49}$")

REQUIRED_FILES = ("SOUL.md",)
KNOWN_FILES = ("SOUL.md", "PERSONA.md", "TOOLS.md", "AGENTS.md")

MAX_TOOLS = 60
MAX_SKILLS = 12
MAX_FILE_CHARS = 60_000

# Safety fields are pinned by the platform at publish time — never taken from partners.
PLATFORM_MANAGED_FIELDS = ("guardrails", "budget", "humanApproval", "mcpServers", "config")


def _skill_exists(skill_id: str) -> bool:
    return (SKILLS_DIR / skill_id / "skill.json").exists()


def _slug_taken(slug: str) -> bool:
    """Built-in agents live in repo folders — a partner may never reuse their slug."""
    return (AGENTS_DIR / slug).exists()


def _registered_tool_names() -> set[str]:
    from src.tools.names import canonical_tool_name
    from src.tools.registry import get_all_tools

    names: set[str] = set()
    for tool in get_all_tools():
        names.add(canonical_tool_name(getattr(tool, "name", tool)).lower())
    return names


def validate_contract(
    contract: dict[str, Any],
    enabled_models: set[str] | None = None,
) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    warnings: list[dict[str, str]] = []

    def add(field: str, message: str) -> None:
        issues.append({"field": field, "message": message})

    slug = str(contract.get("slug") or "").strip()
    if not slug:
        add("slug", "معرّف الإيجنت (slug) مطلوب")
    elif not SLUG_RE.match(slug):
        add("slug", "المعرّف لازم حروف لاتينية صغيرة وأرقام وشرطات (3-50 حرف)")
    elif _slug_taken(slug):
        add("slug", f"المعرّف {slug} مستخدم بالفعل لوكيل أساسي")

    name = str(contract.get("name") or "").strip()
    if len(name) < 3:
        add("name", "اسم الإيجنت مطلوب (3 أحرف على الأقل)")

    role = str(contract.get("role") or "").strip().upper()
    roles = all_roles()
    role_spec = None
    if not role:
        add("role", "الدور مطلوب")
    elif role in roles:
        role_spec = roles[role]
    else:
        add("role", f"الدور {role} غير معروف في سجل الأدوار")

    files = contract.get("files") or {}
    if not isinstance(files, dict):
        add("files", "الملفات لازم تكون كائن بأسماء الملفات")
        files = {}
    for known in KNOWN_FILES:
        content = files.get(known)
        if content is not None and not isinstance(content, str):
            add(f"files.{known}", "الملف لازم يكون نصًا")
        if isinstance(content, str) and len(content) > MAX_FILE_CHARS:
            add(f"files.{known}", f"الملف أكبر من الحد المسموح ({MAX_FILE_CHARS} حرف)")
    for required in REQUIRED_FILES:
        content = str(files.get(required) or "").strip()
        if len(content) < 30:
            add(f"files.{required}", f"ملف {required} مطلوب (30 حرفًا على الأقل)")

    model_policy = contract.get("modelPolicy") or {}
    default_model = str(model_policy.get("default") or "").strip() if isinstance(model_policy, dict) else ""
    if not isinstance(model_policy, dict):
        add("modelPolicy", "سياسة الموديل لازم تكون كائن")
    elif not default_model:
        add("modelPolicy.default", "الموديل الافتراضي مطلوب")
    elif enabled_models is not None and default_model not in enabled_models:
        add("modelPolicy.default", f"الموديل {default_model} غير مفعل في المنصة")

    allowed_tools = contract.get("allowedTools") or []
    if not isinstance(allowed_tools, list) or not allowed_tools:
        add("allowedTools", "قائمة الأدوات مطلوبة ولا يمكن أن تكون فارغة")
    elif len(allowed_tools) > MAX_TOOLS:
        add("allowedTools", f"الحد الأقصى {MAX_TOOLS} أداة")
    else:
        from src.tools.names import canonical_tool_name

        try:
            registered = _registered_tool_names()
        except Exception as exc:  # registry unavailable → fail closed
            add("allowedTools", f"سجل الأدوات غير متاح للفحص: {exc}")
            registered = set()

        unknown = [
            str(t)
            for t in allowed_tools
            if canonical_tool_name(str(t)).lower() not in registered
        ]
        if unknown:
            add(
                "allowedTools",
                "أدوات غير مسجلة في المنصة: {}".format(", ".join(unknown[:8])),
            )

        if role_spec is not None:
            forbidden = [
                str(p).lower()
                for p in (role_spec.approval_policy or {}).get("forbidden_prefixes", [])
            ]
            blocked = sorted(
                {
                    str(t)
                    for t in allowed_tools
                    if any(str(t).lower().startswith(p) for p in forbidden)
                }
            )
            if blocked:
                add(
                    "allowedTools",
                    "أدوات خارج نطاق دور {}: {}".format(role, ", ".join(blocked[:8])),
                )

    allowed_skills = contract.get("allowedSkills") or []
    if not isinstance(allowed_skills, list):
        add("allowedSkills", "قائمة المهارات لازم تكون مصفوفة")
    elif len(allowed_skills) > MAX_SKILLS:
        add("allowedSkills", f"الحد الأقصى {MAX_SKILLS} مهارة")
    else:
        missing = [str(s) for s in allowed_skills if not _skill_exists(str(s))]
        if missing:
            add(
                "allowedSkills",
                "مهارات غير موجودة في المنصة: {}".format(", ".join(missing[:8])),
            )

    marketplace = contract.get("marketplace") or {}
    if not isinstance(marketplace, dict):
        add("marketplace", "بيانات السوق لازم تكون كائن")
    else:
        if str(marketplace.get("category") or "") not in VALID_CATEGORIES:
            add("marketplace.category", "الفئة مطلوبة وإحدى الفئات المعتمدة العشر")
        tier = str(marketplace.get("tier") or "free")
        if tier not in VALID_TIERS:
            add("marketplace.tier", "النوع إما free أو pro")
        if tier == "pro":
            price = marketplace.get("priceMonthly")
            if not isinstance(price, (int, float)) or isinstance(price, bool) or price <= 0:
                add("marketplace.priceMonthly", "الإيجنت المدفوع يحتاج سعرًا شهريًا صحيحًا")
        channels = marketplace.get("channels") or []
        if not isinstance(channels, list) or not channels:
            add("marketplace.channels", "قناة واحدة على الأقل مطلوبة")
        else:
            bad_channels = [c for c in channels if str(c) not in VALID_CHANNELS]
            if bad_channels:
                add("marketplace.channels", "قنوات غير معروفة: {}".format(", ".join(bad_channels)))

    evals = contract.get("evals")
    if evals:
        if isinstance(evals, str):
            try:
                evals = json.loads(evals)
            except Exception:
                evals = None
        if not isinstance(evals, dict) or not isinstance(evals.get("scenarios"), list):
            add("evals", "evals.json لازم يحتوي scenarios كمصفوفة")
        else:
            warnings.append(
                {"field": "evals", "message": "السيناريوهات تُراجع يدويًا حاليًا — لا يوجد مشغّل آلي بعد"}
            )

    pinned = [f for f in PLATFORM_MANAGED_FIELDS if contract.get(f)]
    if pinned:
        warnings.append(
            {
                "field": ",".join(pinned),
                "message": "تُثبَّت آليًا بقيم المنصة الآمنة ولا تُؤخذ من التقديم",
            }
        )

    if not issues:
        warnings.append(
            {"field": "role", "message": "الأدوات تُقفل عند النشر على قائمة الأدوات المقدَّمة فقط"}
        )

    return {
        "valid": len(issues) == 0,
        "issues": issues,
        "warnings": warnings,
    }
