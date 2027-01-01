"""Ask the backend whether an owner's trust policy covers a gated action.

The backend owns the policies (who made them, their ceilings and daily limits) and counts
every use. This module only asks, and treats any doubt as "no".
"""
from __future__ import annotations

from typing import Any

import httpx
import structlog

from src.config import get_settings

logger = structlog.get_logger(__name__)

_TIMEOUT_SECONDS = 3.0


async def evaluate_trust_policy(
    *,
    company_id: str,
    action_type: str,
    action_args: dict[str, Any],
    agent_id: str | None,
    actor_user_id: str | None = None,
    actor_role: str | None = None,
    channel_type: str | None = None,
) -> str | None:
    """The id of the policy that lets this action run now, or None when it must wait for a person.

    Never raises: a missing address or token, a timeout or any error means the action waits.
    """
    if not company_id or not action_type:
        return None
    # From the settings, never os.getenv: on the server both live only in the .env file.
    settings = get_settings()
    base = settings.maxp_api_url.rstrip("/")
    token = settings.maxp_service_token
    if not base or not token:
        logger.warning("trust_policy_backend_not_configured", action_type=action_type)
        return None
    payload: dict[str, Any] = {
        "actionType": action_type,
        "actionArgs": action_args,
    }
    if agent_id:
        payload["agentId"] = agent_id
    if actor_user_id:
        payload["actorUserId"] = actor_user_id
    if actor_role:
        payload["actorRole"] = actor_role
    if channel_type:
        payload["channelType"] = channel_type
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT_SECONDS) as client:
            response = await client.post(
                f"{base}/api/v1/agent/approvals/internal/evaluate",
                json=payload,
                headers={
                    "Authorization": f"Bearer {token}",
                    "X-Company-Id": company_id,
                    "Content-Type": "application/json",
                },
            )
        if response.status_code != 200:
            return None
        body = response.json()
        if not isinstance(body, dict) or body.get("allowed") is not True:
            return None
        return str(body.get("policyId") or "") or None
    except Exception as exc:
        logger.warning("trust_policy_evaluation_failed", action_type=action_type, error=str(exc)[:200])
        return None
