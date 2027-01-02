from __future__ import annotations

from typing import Any

import httpx
import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.config import get_settings
from src.tools.facts import ToolFacts

logger = structlog.get_logger(__name__)


def _backend_base_url() -> str:
    return get_settings().maxp_api_url.rstrip("/")


def _service_headers(company_id: str | None) -> dict[str, str]:
    settings = get_settings()
    return {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.maxp_service_token}",
        "x-company-id": company_id or "",
    }


def _wrap_untrusted_dom(data: Any, *, node_id: str, url: str | None = None) -> Any:
    """Wrap raw DOM text inside an explicit untrusted delimiter to defend against prompt injection."""
    if not isinstance(data, dict):
        return data
    wrapped = dict(data)
    if isinstance(wrapped.get("text"), str):
        safe_url = str(url or wrapped.get("url") or "").replace('"', "")
        wrapped["text"] = (
            f'<untrusted_external_content source="browser_dom" node_id="{node_id}" url="{safe_url}">\n'
            f'{wrapped["text"]}\n'
            "</untrusted_external_content>"
        )
        wrapped["untrusted_envelope"] = True
    return wrapped


async def _dispatch_browser_command(
    *,
    company_id: str | None,
    node_id: str,
    action_type: str,
    params: dict[str, Any] | None = None,
    user_id: str | None = None,
    wrap_dom: bool = False,
) -> dict[str, Any]:
    if not company_id or not user_id:
        return {"ok": False, "error": "A signed-in staff user is required to use a paired browser"}
    url = f"{_backend_base_url()}/api/v1/internal/browser-bridge/nodes/{node_id}/command"
    payload = {
        "companyId": company_id,
        "userId": user_id,
        "actionType": action_type,
        "params": params or {},
        "agentSlug": "ai-service",
    }
    try:
        async with httpx.AsyncClient(timeout=30.0, trust_env=False) as client:
            resp = await client.post(url, json=payload, headers=_service_headers(company_id))
            body = resp.json()
    except Exception as exc:
        logger.error("browser_bridge_command_failed", action=action_type, node_id=node_id, error=str(exc))
        return {"ok": False, "error": f"Browser bridge unreachable: {exc}"}

    if resp.status_code >= 400 or not body.get("success", body.get("ok")):
        return {
            "ok": False,
            "status_code": resp.status_code,
            "error_code": body.get("errorCode") or body.get("code"),
            "error": body.get("error") or "Browser command failed",
        }

    data = body.get("data")
    if wrap_dom:
        data = _wrap_untrusted_dom(data, node_id=node_id, url=body.get("targetUrl"))
    return {
        "ok": True,
        "command_id": body.get("commandId"),
        "target_url": body.get("targetUrl"),
        "duration_ms": body.get("durationMs"),
        "data": data,
    }


# ── Input Models ─────────────────────────────────────────────────────────────


class BrowserListNodesInput(BaseModel):
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")
    device_name: str | None = Field(default=None, description="Optional client device hostname for same-device routing")


class BrowserNodeTabInput(BaseModel):
    node_id: str = Field(description="ID of the paired browser node (from browser_list_nodes)")
    tab_id: int | None = Field(default=None, description="Optional specific tab ID; defaults to active tab")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")


class BrowserOpenTabInput(BaseModel):
    node_id: str = Field(description="ID of the paired browser node")
    url: str = Field(description="Allowlisted HTTP/HTTPS URL to open in a new tab")
    active: bool = Field(default=True, description="Whether to focus the new tab")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")


class BrowserFocusTabInput(BaseModel):
    node_id: str = Field(description="ID of the paired browser node")
    tab_id: int = Field(description="Tab ID to bring into focus")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")


class BrowserReadPageInput(BaseModel):
    node_id: str = Field(description="ID of the paired browser node")
    tab_id: int | None = Field(default=None, description="Optional specific tab ID")
    max_chars: int = Field(default=12000, description="Max characters to extract (1000-25000)")
    offset: int | None = Field(
        default=None,
        ge=0,
        description="Optional number of interactive elements to skip (paging past the first 60)",
    )
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")


class BrowserFillAndClickInput(BaseModel):
    node_id: str = Field(description="ID of the paired browser node")
    tab_id: int | None = Field(default=None, description="Optional specific tab ID")
    fields: list[dict[str, str]] = Field(
        default_factory=list,
        description="List of {selector, value} inputs to fill (passwords/OTP blocked)",
    )
    click_selector: str | None = Field(default=None, description="CSS selector of button/element to click")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")


class BrowserSubmitFormInput(BaseModel):
    node_id: str = Field(description="ID of the paired browser node")
    tab_id: int | None = Field(default=None, description="Optional specific tab ID")
    selector: str = Field(default="form", description="CSS selector of the form to submit")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")
    user_id: str | None = Field(default=None, description="Actor user ID (auto-injected)")


# ── Tool Functions ───────────────────────────────────────────────────────────


async def browser_list_nodes(input_data: BrowserListNodesInput) -> dict[str, Any]:
    if not input_data.company_id or not input_data.user_id:
        return {"ok": False, "error": "A signed-in staff user is required to use a paired browser"}
    url = f"{_backend_base_url()}/api/v1/internal/browser-bridge/nodes"
    params: dict[str, Any] = {"companyId": input_data.company_id, "userId": input_data.user_id}
    if input_data.device_name:
        params["deviceName"] = input_data.device_name
    try:
        async with httpx.AsyncClient(timeout=15.0, trust_env=False) as client:
            resp = await client.get(
                url,
                params=params,
                headers=_service_headers(input_data.company_id),
            )
            body = resp.json()
        nodes = body.get("nodes", [])
        routing = body.get("routing") or {}
        remote_online = [
            n for n in nodes
            if n.get("status") == "ONLINE" and n.get("remoteControlEnabled", True) is not False
        ]
        needs_choice = bool(routing.get("needsDisambiguation")) or (
            len(remote_online) > 1
            and not routing.get("sameDeviceNodeId")
            and not routing.get("defaultNodeId")
        )
        routing_hint = None
        if len(remote_online) == 0:
            routing_hint = (
                "No online paired browser currently allows remote control. "
                "Ask the user to open Chrome/Edge with the MaxP extension and enable Remote Control."
            )
        elif needs_choice:
            labels = ", ".join(f"{n.get('label')} ({n.get('id')})" for n in remote_online[:5])
            routing_hint = (
                f"Multiple browsers are ONLINE with remote control enabled ({labels}) and no default/same-device target is set. "
                "Ask the user which browser/device to use BEFORE executing any browser action."
            )
        elif routing.get("sameDeviceNodeId"):
            routing_hint = f"Prefer same-device browser node {routing['sameDeviceNodeId']} unless the user named another browser."
        elif routing.get("defaultNodeId"):
            routing_hint = f"Prefer user default browser node {routing['defaultNodeId']} unless the user named another browser."

        return {
            "ok": resp.status_code == 200 and bool(body.get("success")),
            "nodes": nodes,
            "count": body.get("count", len(nodes)),
            "routing": routing,
            "needs_user_choice": needs_choice,
            "routing_hint": routing_hint,
        }
    except Exception as exc:
        return {"ok": False, "error": f"Failed to list browser nodes: {exc}"}


async def browser_list_tabs(input_data: BrowserNodeTabInput) -> dict[str, Any]:
    return await _dispatch_browser_command(
        company_id=input_data.company_id,
        user_id=input_data.user_id,
        node_id=input_data.node_id,
        action_type="list_tabs",
    )


async def browser_open_tab(input_data: BrowserOpenTabInput) -> dict[str, Any]:
    return await _dispatch_browser_command(
        company_id=input_data.company_id,
        user_id=input_data.user_id,
        node_id=input_data.node_id,
        action_type="open_tab",
        params={"url": input_data.url, "active": input_data.active},
    )


async def browser_focus_tab(input_data: BrowserFocusTabInput) -> dict[str, Any]:
    return await _dispatch_browser_command(
        company_id=input_data.company_id,
        user_id=input_data.user_id,
        node_id=input_data.node_id,
        action_type="focus_tab",
        params={"tabId": input_data.tab_id},
    )


async def browser_read_page(input_data: BrowserReadPageInput) -> dict[str, Any]:
    params: dict[str, Any] = {"tabId": input_data.tab_id, "maxChars": input_data.max_chars}
    if input_data.offset is not None:
        params["offset"] = input_data.offset
    return await _dispatch_browser_command(
        company_id=input_data.company_id,
        user_id=input_data.user_id,
        node_id=input_data.node_id,
        action_type="read_page",
        params=params,
        wrap_dom=True,
    )


async def browser_extract_table(input_data: BrowserNodeTabInput) -> dict[str, Any]:
    return await _dispatch_browser_command(
        company_id=input_data.company_id,
        user_id=input_data.user_id,
        node_id=input_data.node_id,
        action_type="extract_table",
        params={"tabId": input_data.tab_id},
        wrap_dom=True,
    )


async def browser_fill_and_click(input_data: BrowserFillAndClickInput) -> dict[str, Any]:
    return await _dispatch_browser_command(
        company_id=input_data.company_id,
        user_id=input_data.user_id,
        node_id=input_data.node_id,
        action_type="fill_and_click",
        params={
            "tabId": input_data.tab_id,
            "fields": input_data.fields,
            "clickSelector": input_data.click_selector,
        },
    )


async def browser_submit_form(input_data: BrowserSubmitFormInput) -> dict[str, Any]:
    return await _dispatch_browser_command(
        company_id=input_data.company_id,
        user_id=input_data.user_id,
        node_id=input_data.node_id,
        action_type="submit_form",
        params={"tabId": input_data.tab_id, "selector": input_data.selector},
    )


# ── FunctionTool Exports (auto-discovered via __all_tools__) ─────────────────

browser_list_nodes_tool = FunctionTool(
    name="browser_list_nodes",
    description="List the browsers the current user has paired with the MaxP browser extension (their own only).",
    func=browser_list_nodes,
    input_model=BrowserListNodesInput,
    facts=ToolFacts("المتصفحات المربوطة", "read", only=("staff",), unlockable=True),
)

browser_list_tabs_tool = FunctionTool(
    name="browser_list_tabs",
    description="List the open tabs on allowlisted sites of one of the current user's paired browsers.",
    func=browser_list_tabs,
    input_model=BrowserNodeTabInput,
    facts=ToolFacts("تبويبات المتصفح", "read", only=("staff",), unlockable=True),
)

browser_open_tab_tool = FunctionTool(
    name="browser_open_tab",
    description="Open an allowlisted URL in a new tab on a specific paired MaxP browser node.",
    func=browser_open_tab,
    input_model=BrowserOpenTabInput,
    facts=ToolFacts("فتح صفحة في المتصفح", "light", only=("staff",), unlockable=True),
)

browser_focus_tab_tool = FunctionTool(
    name="browser_focus_tab",
    description="Focus a specific tab ID on a paired MaxP browser node.",
    func=browser_focus_tab,
    input_model=BrowserFocusTabInput,
    facts=ToolFacts("الانتقال لتبويب في المتصفح", "light", only=("staff",), unlockable=True),
)

browser_read_page_tool = FunctionTool(
    name="browser_read_page",
    description="Read a safe, redacted semantic DOM snapshot from an allowlisted tab on a paired browser node (strips hidden prompt-injection nodes and redacts passwords/OTP).",
    func=browser_read_page,
    input_model=BrowserReadPageInput,
    facts=ToolFacts("قراءة صفحة من المتصفح", "read", only=("staff",), unlockable=True),
)

browser_extract_table_tool = FunctionTool(
    name="browser_extract_table",
    description="Extract visible HTML tables (prices, orders, tracking lists) as structured JSON from an allowlisted tab on a paired browser node.",
    func=browser_extract_table,
    input_model=BrowserNodeTabInput,
    facts=ToolFacts("قراءة جدول من المتصفح", "read", only=("staff",), unlockable=True),
)

browser_fill_and_click_tool = FunctionTool(
    name="browser_fill_and_click",
    description="Fill form inputs and click a button on an allowlisted browser tab. TIER-2 SENSITIVE ACTION: requires merchant HITL approval before executing.",
    func=browser_fill_and_click,
    input_model=BrowserFillAndClickInput,
    facts=ToolFacts("تعبئة نموذج المتصفح والضغط", "approval", only=("staff",)),
)

browser_submit_form_tool = FunctionTool(
    name="browser_submit_form",
    description="Submit an HTML form on an allowlisted browser tab. TIER-2 SENSITIVE ACTION: requires merchant HITL approval before executing.",
    func=browser_submit_form,
    input_model=BrowserSubmitFormInput,
    facts=ToolFacts("إرسال نموذج المتصفح", "approval", only=("staff",)),
)

__all_tools__ = [
    browser_list_nodes_tool,
    browser_list_tabs_tool,
    browser_open_tab_tool,
    browser_focus_tab_tool,
    browser_read_page_tool,
    browser_extract_table_tool,
    browser_fill_and_click_tool,
    browser_submit_form_tool,
]
