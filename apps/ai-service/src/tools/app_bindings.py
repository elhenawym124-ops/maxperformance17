"""App bindings for hand-written (code) tools.

Catalog bridge tools carry ``app_slug`` on their ``ai.agent_tool_catalog`` row;
code tools do not. This module is the single place that maps a code tool name
to the marketplace app that entitles the tenant to it. Tools absent from both
sources are core platform tools (``app_slug = None``) and stay available.

Keep the map narrow: only tools whose data genuinely belongs to an app. A
wrong entry silently disables a tool for tenants that never bought the app.
"""

from __future__ import annotations

from src.tools.names import canonical_tool_name

# Prefix -> marketplace app slug. A prefix rule keeps new education_* tools
# covered without a per-tool list that drifts.
_APP_PREFIXES: tuple[tuple[str, str], ...] = (
    ("education_", "education-app"),
    ("agency_", "marketing-agency-pro"),
    ("facebook_ad_", "facebook-ads-pro"),
)

# Exact-name bindings for tools whose name doesn't share the app prefix.
_EXACT_APP_TOOLS: dict[str, str] = {
    "orders_campaign_attribution_report": "campaign-attribution",
}


def app_slug_for_tool(name: str | None) -> str | None:
    """Marketplace app that entitles this tool, or None for core tools."""
    canonical = canonical_tool_name(name)
    if not canonical:
        return None

    exact = _EXACT_APP_TOOLS.get(canonical)
    if exact:
        return exact

    for prefix, app_slug in _APP_PREFIXES:
        if canonical.startswith(prefix):
            return app_slug

    # Bridge tools registered from ai.agent_tool_catalog.
    try:
        from src.tools.catalog import catalog_app_slug

        return catalog_app_slug(canonical)
    except Exception:
        return None
