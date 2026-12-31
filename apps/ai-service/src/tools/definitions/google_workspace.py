from __future__ import annotations

from typing import Any

import httpx
import structlog
from agent_framework import FunctionTool
from pydantic import BaseModel, Field

from src.config import get_settings

logger = structlog.get_logger(__name__)


async def _call_google_workspace_bridge(
    *,
    company_id: str | None,
    action: str,
    params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if not company_id:
        return {"ok": False, "error": "company_id is required"}
    settings = get_settings()
    url = f"{settings.maxp_api_url.rstrip('/')}/api/v1/ai-bridge/google-workspace/action"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.maxp_service_token}",
        "x-company-id": company_id,
    }
    try:
        async with httpx.AsyncClient(timeout=30.0, trust_env=False) as client:
            resp = await client.post(
                url,
                json={"companyId": company_id, "action": action, "params": params or {}},
                headers=headers,
            )
            body = resp.json()
    except Exception as exc:
        logger.error("google_workspace_bridge_failed", action=action, error=str(exc))
        return {"ok": False, "error": f"Google Workspace bridge unreachable: {exc}"}

    if resp.status_code >= 400 or not body.get("success"):
        return {
            "ok": False,
            "status_code": resp.status_code,
            "error_code": body.get("code"),
            "error": body.get("error") or "Google Workspace action failed",
        }
    return {"ok": True, "result": body.get("result")}


# ── Input Models ─────────────────────────────────────────────────────────────


class GmailSearchInput(BaseModel):
    query: str = Field(default="", description="Gmail search query (e.g. 'from:supplier invoice')")
    max_results: int = Field(default=10, description="Max messages to return (1-25)")
    account_label: str | None = Field(default=None, description="Optional Google account label (e.g. 'sales', 'ops')")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class GmailReadInput(BaseModel):
    message_id: str = Field(description="Gmail message ID to read")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class GmailComposeInput(BaseModel):
    to: str = Field(description="Recipient email address")
    subject: str = Field(description="Email subject line")
    body: str = Field(description="Plain text email body")
    cc: str | None = Field(default=None, description="Optional CC address")
    thread_id: str | None = Field(default=None, description="Optional Gmail threadId to reply in")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class DriveSearchInput(BaseModel):
    query: str = Field(default="", description="Search term for file name or content")
    page_size: int = Field(default=15, description="Max files to return (1-50)")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class DriveReadInput(BaseModel):
    file_id: str = Field(description="Google Drive file ID")
    include_content: bool = Field(default=True, description="Whether to export/read text content")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class DriveUploadInput(BaseModel):
    name: str = Field(description="File name (e.g. 'competitor-report.csv')")
    mime_type: str = Field(default="text/plain", description="MIME type (e.g. 'text/csv', 'text/markdown', 'application/pdf')")
    text_content: str | None = Field(default=None, description="Plain text or CSV content to upload")
    content_base64: str | None = Field(default=None, description="Optional base64-encoded binary content")
    parent_id: str | None = Field(default=None, description="Optional Google Drive folder ID")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class DriveShareInput(BaseModel):
    file_id: str = Field(description="Google Drive file ID to share")
    role: str = Field(default="reader", description="Permission role: 'reader', 'commenter', or 'writer'")
    type: str = Field(default="user", description="Permission type: 'user' or 'anyone'")
    email_address: str | None = Field(default=None, description="Recipient email when type='user'")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class SheetsReadInput(BaseModel):
    spreadsheet_id: str = Field(description="Google Spreadsheet ID")
    range: str = Field(default="A1:Z100", description="A1 notation range")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


class SheetsAppendInput(BaseModel):
    spreadsheet_id: str = Field(description="Google Spreadsheet ID")
    range: str = Field(default="A1", description="Target sheet/range in A1 notation")
    values: list[list[Any]] = Field(description="2D array of rows to append")
    account_label: str | None = Field(default=None, description="Optional Google account label")
    company_id: str | None = Field(default=None, description="Tenant ID (auto-injected)")


# ── Tool Implementations ─────────────────────────────────────────────────────


async def gmail_search(input_data: GmailSearchInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="gmail.search",
        params={"query": input_data.query, "maxResults": input_data.max_results, "accountLabel": input_data.account_label},
    )


async def gmail_read(input_data: GmailReadInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="gmail.read",
        params={"messageId": input_data.message_id, "accountLabel": input_data.account_label},
    )


async def gmail_create_draft(input_data: GmailComposeInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="gmail.create_draft",
        params={
            "to": input_data.to,
            "subject": input_data.subject,
            "body": input_data.body,
            "cc": input_data.cc,
            "threadId": input_data.thread_id,
            "accountLabel": input_data.account_label,
        },
    )


async def gmail_send(input_data: GmailComposeInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="gmail.send",
        params={
            "to": input_data.to,
            "subject": input_data.subject,
            "body": input_data.body,
            "cc": input_data.cc,
            "threadId": input_data.thread_id,
            "accountLabel": input_data.account_label,
        },
    )


async def drive_search(input_data: DriveSearchInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="drive.search",
        params={"query": input_data.query, "pageSize": input_data.page_size, "accountLabel": input_data.account_label},
    )


async def drive_read(input_data: DriveReadInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="drive.read",
        params={"fileId": input_data.file_id, "includeContent": input_data.include_content, "accountLabel": input_data.account_label},
    )


async def drive_upload_file(input_data: DriveUploadInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="drive.upload",
        params={
            "name": input_data.name,
            "mimeType": input_data.mime_type,
            "textContent": input_data.text_content,
            "contentBase64": input_data.content_base64,
            "parentId": input_data.parent_id,
            "accountLabel": input_data.account_label,
        },
    )


async def drive_share_file(input_data: DriveShareInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="drive.share",
        params={
            "fileId": input_data.file_id,
            "role": input_data.role,
            "type": input_data.type,
            "emailAddress": input_data.email_address,
            "accountLabel": input_data.account_label,
        },
    )


async def sheets_read_range(input_data: SheetsReadInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="sheets.read",
        params={"spreadsheetId": input_data.spreadsheet_id, "range": input_data.range, "accountLabel": input_data.account_label},
    )


async def sheets_append_rows(input_data: SheetsAppendInput) -> dict[str, Any]:
    return await _call_google_workspace_bridge(
        company_id=input_data.company_id,
        action="sheets.append",
        params={
            "spreadsheetId": input_data.spreadsheet_id,
            "range": input_data.range,
            "values": input_data.values,
            "accountLabel": input_data.account_label,
        },
    )


# ── FunctionTool Exports (auto-discovered via __all_tools__) ─────────────────

gmail_search_tool = FunctionTool(
    name="gmail_search",
    description="Search emails in a connected company Gmail account (returns sanitized untrusted snippets).",
    func=gmail_search,
    input_model=GmailSearchInput,
    approval_mode="never_require",
)

gmail_read_tool = FunctionTool(
    name="gmail_read",
    description="Read the full sanitized body of a specific email message from a connected company Gmail account.",
    func=gmail_read,
    input_model=GmailReadInput,
    approval_mode="never_require",
)

gmail_create_draft_tool = FunctionTool(
    name="gmail_create_draft",
    description="Create a draft email in the connected company Gmail account (safe Tier-1 draft, does not send).",
    func=gmail_create_draft,
    input_model=GmailComposeInput,
    approval_mode="never_require",
)

gmail_send_tool = FunctionTool(
    name="gmail_send",
    description="Send an email from the connected company Gmail account. TIER-2 SENSITIVE ACTION: requires merchant HITL approval.",
    func=gmail_send,
    input_model=GmailComposeInput,
    approval_mode="always_require",
)

drive_search_tool = FunctionTool(
    name="drive_search",
    description="Search files and folders in the connected company Google Drive.",
    func=drive_search,
    input_model=DriveSearchInput,
    approval_mode="never_require",
)

drive_read_tool = FunctionTool(
    name="drive_read",
    description="Read file metadata and sanitized text/CSV content from a connected company Google Drive file.",
    func=drive_read,
    input_model=DriveReadInput,
    approval_mode="never_require",
)

drive_upload_file_tool = FunctionTool(
    name="drive_upload_file",
    description="Upload a report, CSV, invoice, or document to the connected company Google Drive.",
    func=drive_upload_file,
    input_model=DriveUploadInput,
    approval_mode="never_require",
)

drive_share_file_tool = FunctionTool(
    name="drive_share_file",
    description="Share a Google Drive file externally with a user or link. TIER-2 SENSITIVE ACTION: requires merchant HITL approval.",
    func=drive_share_file,
    input_model=DriveShareInput,
    approval_mode="always_require",
)

sheets_read_range_tool = FunctionTool(
    name="sheets_read_range",
    description="Read rows from a private Google Sheet via the connected Google Workspace OAuth account.",
    func=sheets_read_range,
    input_model=SheetsReadInput,
    approval_mode="never_require",
)

sheets_append_rows_tool = FunctionTool(
    name="sheets_append_rows",
    description="Append rows to a Google Sheet via the connected Google Workspace OAuth account (2-way sync).",
    func=sheets_append_rows,
    input_model=SheetsAppendInput,
    approval_mode="never_require",
)

__all_tools__ = [
    gmail_search_tool,
    gmail_read_tool,
    gmail_create_draft_tool,
    gmail_send_tool,
    drive_search_tool,
    drive_read_tool,
    drive_upload_file_tool,
    drive_share_file_tool,
    sheets_read_range_tool,
    sheets_append_rows_tool,
]
