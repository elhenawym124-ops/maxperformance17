"""The running agent — not the model — decides which agent a self-edit touches."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from src.pipeline.stages.skills_pipeline import _execute_one_tool


class _Agent:
    id = "agent_cdtreps_nour_01"
    role = "EDUCATION_CENTER"
    config: dict = {}


class _WriteTool:
    name = "record_learned_rule"
    approval_mode = "always_require"
    input_model = dict

    async def func(self, data):  # pragma: no cover - gate returns before this
        return {"success": True}


class _Registry:
    def resolve(self, _name):
        return _WriteTool()


def _ctx() -> SimpleNamespace:
    return SimpleNamespace(
        agent=_Agent(),
        company_id="cmw4rkr0o00eujuoh37tcjise",
        customer_id="cmw4rkr1000ewjuohohtptzpt",
        conversation_id="agentchat_1797113866907_5iyvw",
        is_customer_channel=False,
    )


def _call(args: dict) -> dict:
    import json

    return {
        "function": {
            "name": "record_learned_rule",
            "arguments": json.dumps(args, ensure_ascii=False),
        }
    }


@pytest.mark.asyncio
async def test_rule_category_follows_the_verified_agent_role():
    """The model guessed SALES and the education rule landed in the sales playbook."""
    result = await _execute_one_tool(
        _ctx(),
        _Registry(),
        _call(
            {
                "rule_category": "SALES",
                "rule_title": "منع الأسعار الثابتة",
                "rule_instructions": "الأسعار من education_info فقط",
            }
        ),
    )

    args = result["action_args"]
    assert result["status"] == "awaiting_approval"
    assert args["agent_id"] == "agent_cdtreps_nour_01"
    assert args["agent_role"] == "EDUCATION_CENTER"
    # The draft must not keep the model's guess: the role decides the playbook.
    assert args["rule_category"] == "EDUCATION_CENTER"


@pytest.mark.asyncio
async def test_a_model_supplied_agent_id_cannot_hijack_the_edit():
    result = await _execute_one_tool(
        _ctx(),
        _Registry(),
        _call(
            {
                "agent_id": "agent_someone_else",
                "agent_role": "SALES",
                "rule_title": "قاعدة",
                "rule_instructions": "تعليمات",
            }
        ),
    )

    args = result["action_args"]
    assert args["agent_id"] == "agent_cdtreps_nour_01"
    assert args["agent_role"] == "EDUCATION_CENTER"
    assert args["rule_category"] == "EDUCATION_CENTER"
