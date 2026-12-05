"""Partner agent-contract validator — mirrors the runtime allowlist rules."""

from src.services.agent_contract_validator import validate_contract

ENABLED = {"deepseek-flash", "gemini-2.5-flash"}


def _contract(**overrides):
    contract = {
        "slug": "partner-test-agent",
        "name": "وكيل تجربة",
        "role": "SUPPORT",
        "modelPolicy": {"default": "deepseek-flash"},
        "allowedTools": ["product_search", "order_lookup", "knowledge_search"],
        "allowedSkills": [],
        "marketplace": {"category": "support", "tier": "free", "channels": ["whatsapp"]},
        "files": {"SOUL.md": "أنت وكيل دعم fingerprint " * 3},
    }
    contract.update(overrides)
    return contract


def _fields(result):
    return {issue["field"] for issue in result["issues"]}


def test_valid_contract_passes():
    result = validate_contract(_contract(), enabled_models=ENABLED)
    assert result["valid"] is True, result["issues"]


def test_tools_outside_role_registry_but_registered_are_allowed():
    # The instance tool list is the runtime allowlist — role_tools.yaml is only a fallback.
    result = validate_contract(_contract(allowedTools=["escalate_to_human", "order_lookup"]), ENABLED)
    assert result["valid"] is True, result["issues"]


def test_unregistered_tool_is_rejected():
    result = validate_contract(_contract(allowedTools=["not_a_real_tool"]), ENABLED)
    assert "allowedTools" in _fields(result)


def test_role_forbidden_prefix_is_rejected():
    result = validate_contract(_contract(allowedTools=["hr_payroll_run"]), ENABLED)
    assert "allowedTools" in _fields(result)


def test_unknown_role_is_rejected():
    result = validate_contract(_contract(role="SPACE_COWBOY"), ENABLED)
    assert "role" in _fields(result)


def test_builtin_slug_is_rejected():
    result = validate_contract(_contract(slug="whatsapp-support-agent"), ENABLED)
    assert "slug" in _fields(result)


def test_disabled_model_is_rejected():
    result = validate_contract(_contract(modelPolicy={"default": "gpt-99"}), ENABLED)
    assert "modelPolicy.default" in _fields(result)


def test_model_lookup_failure_fails_open():
    result = validate_contract(_contract(modelPolicy={"default": "gpt-99"}), None)
    assert "modelPolicy.default" not in _fields(result)


def test_missing_soul_is_rejected():
    result = validate_contract(_contract(files={}), ENABLED)
    assert "files.SOUL.md" in _fields(result)


def test_pro_tier_requires_price():
    result = validate_contract(
        _contract(marketplace={"category": "support", "tier": "pro", "channels": ["whatsapp"]}),
        ENABLED,
    )
    assert "marketplace.priceMonthly" in _fields(result)


def test_platform_managed_fields_are_flagged_not_trusted():
    result = validate_contract(
        _contract(guardrails={"requireExplicitConfirmation": False}, mcpServers=[{"url": "http://x"}]),
        ENABLED,
    )
    assert result["valid"] is True
    assert any("guardrails" in w["field"] for w in result["warnings"])
