"""Partner agent contract validation.

Validates a submitted agent contract (agent.json + prompt files) before it can
be submitted for review and published to the marketplace. Structure-only checks:
the role/tools/skills must resolve in this service's registries; evals.json is
checked for shape only (no runner executes scenarios today).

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


def _skill_exists(skill_id: str) -> bool:
    return (SKILLS_DIR / skill_id / "skill.json").exists()


def _slug_taken(slug: str) -> bool:
    if (AGENTS_DIR / slug).exists():
        return True
    return False


def validate_contract(contract: dict[str, Any]) -> dict[str, Any]:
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
        add("slug", f"المعرّف {slug} مستخدم بالفعل")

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
    for known in KNOWN_FILES:
        if known in files and not isinstance(files[known], str):
            add(f"files.{known}", "الملف لازم يكون نصًا")
    for required in REQUIRED_FILES:
        content = str(files.get(required) or "").strip()
        if len(content) < 30:
            add(
                f"files.{required}",
                f"ملف {required} مطلوب (30 حرفًا على الأقل)",
            )

    model_policy = contract.get("modelPolicy") or {}
    if not isinstance(model_policy, dict):
        add("modelPolicy", "سياسة الموديل لازم تكون كائن")
    elif not str(model_policy.get("default") or "").strip():
        add("modelPolicy.default", "الموديل الافتراضي مطلوب")

    allowed_tools = contract.get("allowedTools") or []
    if not isinstance(allowed_tools, list) or not allowed_tools:
        add("allowedTools", "قائمة الأدوات مطلوبة ولا يمكن أن تكون فارغة")
    elif role_spec is not None:
        role_tools = set(role_spec.tools)
        unknown = [t for t in allowed_tools if t not in role_tools]
        if unknown:
            add(
                "allowedTools",
                "أدوات خارج أدوار الدور {}: {}".format(role, ", ".join(unknown[:8])),
            )

    allowed_skills = contract.get("allowedSkills") or []
    if not isinstance(allowed_skills, list):
        add("allowedSkills", "قائمة المهارات لازم تكون مصفوفة")
    else:
        missing = [s for s in allowed_skills if not _skill_exists(str(s))]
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
            add(
                "marketplace.category",
                "الفئة مطلوبة وإحدى الفئات المعتمدة العشر",
            )
        tier = str(marketplace.get("tier") or "free")
        if tier not in VALID_TIERS:
            add("marketplace.tier", "النوع إما free أو pro")
        if tier == "pro":
            price = marketplace.get("priceMonthly")
            if not isinstance(price, (int, float)) or price <= 0:
                add("marketplace.priceMonthly", "الإيجنت المدفوع يحتاج سعرًا شهريًا صحيحًا")
        channels = marketplace.get("channels") or []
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

    guardrails = contract.get("guardrails") or {}
    if guardrails and not isinstance(guardrails, dict):
        add("guardrails", "الضوابط لازم تكون كائن")

    if not issues:
        warnings.append(
            {"field": "role", "message": "الأدوات ستُقفل على أدوار الدور عند النشر"}
        )

    return {
        "valid": len(issues) == 0,
        "issues": issues,
        "warnings": warnings,
    }
