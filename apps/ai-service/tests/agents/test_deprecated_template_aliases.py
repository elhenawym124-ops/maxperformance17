from __future__ import annotations

from pathlib import Path

from src.agents.loader import (
    DEPRECATED_TEMPLATE_ALIASES,
    _discover_templates,
    canonical_template_slug,
    has_template_file,
)
from src.prompts.template_registry import PromptTemplateRegistry

AGENTS_ROOT = Path(__file__).resolve().parents[3] / "backend" / "agents"


def test_removed_legacy_agent_dirs_are_absent():
    for old_slug in DEPRECATED_TEMPLATE_ALIASES:
        assert not (AGENTS_ROOT / old_slug).exists(), f"Legacy agent dir still present: {old_slug}"


def test_deprecated_aliases_resolve_to_existing_active_templates():
    discovered = {tpl["slug"] for tpl in _discover_templates(AGENTS_ROOT)}
    assert discovered, "Expected active templates on disk"

    for old_slug, replacement in DEPRECATED_TEMPLATE_ALIASES.items():
        assert old_slug not in discovered
        assert canonical_template_slug(old_slug) == replacement
        assert replacement in discovered, f"Replacement {replacement} missing for {old_slug}"
        assert has_template_file(old_slug)


def test_prompt_registry_resolves_deprecated_aliases():
    registry = PromptTemplateRegistry(agents_root=AGENTS_ROOT)
    registry._load_from_files()
    registry._loaded = True

    for old_slug, replacement in DEPRECATED_TEMPLATE_ALIASES.items():
        resolved = registry.get_template(old_slug)
        expected = registry.get_template(replacement)
        assert resolved is not None, f"PromptTemplateRegistry failed to resolve legacy slug {old_slug}"
        assert expected is not None
        assert resolved.slug == expected.slug
