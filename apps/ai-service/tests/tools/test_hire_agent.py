"""Hiring an agent from a chat: what the card promises is what is hired and charged."""
from types import SimpleNamespace

import pytest

from src.tools.backend_client import BackendAPIError
from src.tools.definitions import agents as team

FREE = {"slug": "shipping-agent", "name": "سامي", "position": "متابعة الشحن", "tier": "free", "priceMonthly": 90, "prerequisiteMet": True}
PAID = {"slug": "media-buyer", "name": "ريم", "position": "ميديا باير", "tier": "pro", "priceMonthly": 390, "prerequisiteMet": True}
CLINIC = {"slug": "clinic", "name": "هنا", "tier": "free", "prerequisiteMet": False, "requiredAppSlug": "medical"}


class Backend:
    def __init__(self, market):
        self.market, self.sent, self.refuse = market, [], None

    async def request_capability(self, method, path, params=None, json_body=None, as_user=None, max_attempts=None):
        assert as_user == "boss", "every call runs with the asking person's own access"
        if method == "GET":
            return {"agents": self.market}
        assert max_attempts == 1
        self.sent.append(json_body)
        if self.refuse:
            raise self.refuse
        return {"id": "a1", "chargedAmount": 390 if json_body["templateSlug"] == "media-buyer" else 0}


@pytest.fixture
def backend(monkeypatch):
    fake = Backend([dict(FREE), dict(PAID), dict(CLINIC)])
    monkeypatch.setattr(team, "get_backend_client", lambda: fake)
    return fake


async def plan(slug, **extra):
    return await team.plan_agent_hire({"company_id": "c1", "template_slug": slug, **extra}, "boss")


async def hire(args):
    return await team.agent_spawn(team.AgentSpawnInput(**args))


async def test_the_card_says_who_and_how_much(backend):
    card = await plan("media-buyer", monthly_price=1)
    assert "ريم" in card["summary"] and "390 جنيه شهريًا" in card["summary"]
    assert card["action_args"]["monthly_price"] == 390, "the price comes from the market, not from the model"
    assert "مجاني" in (await plan("shipping-agent"))["summary"]


async def test_a_doomed_hire_gets_no_card(backend):
    backend.market[0]["isHired"] = True
    for slug in ("shipping-agent", "clinic", "not-there"):
        assert not (await plan(slug))["success"]
    assert not (await team.plan_agent_hire({"company_id": "c1", "template_slug": "media-buyer"}, None))["success"]


async def test_an_approved_hire_is_sent_once(backend):
    done = await hire((await plan("media-buyer"))["action_args"])
    assert done["success"] and done["charged"] == 390
    assert [body["templateSlug"] for body in backend.sent] == ["media-buyer"]
    assert backend.sent[0]["safetyMode"] == "draft"


async def test_a_higher_price_needs_a_new_approval(backend):
    agreed = (await plan("media-buyer"))["action_args"]
    backend.market[1]["priceMonthly"] = 900
    assert not (await hire(agreed))["success"]
    assert not (await hire({**agreed, "monthly_price": None}))["success"]
    assert backend.sent == []


async def test_hired_meanwhile_is_not_hired_twice(backend):
    agreed = (await plan("media-buyer"))["action_args"]
    backend.market[1]["isHired"] = True
    assert not (await hire(agreed))["success"]
    assert backend.sent == []


async def test_the_reason_of_a_refusal_reaches_the_merchant(backend):
    backend.refuse = BackendAPIError("رصيد المحفظة غير كافٍ", status_code=402)
    answer = await hire((await plan("media-buyer"))["action_args"])
    assert answer == {"success": False, "error": str(backend.refuse)}


async def test_the_market_is_listed_with_prices_but_not_the_wallet(backend):
    listed = await team.agent_directory(team.AgentDirectoryInput(show="market", query="باير", company_id="c1", user_id="boss"))
    assert [(a["template_slug"], a["monthly_price"]) for a in listed["agents"]] == [("media-buyer", 390)]
    assert "wallet" not in str(listed).lower()


async def test_the_team_leaves_out_archived_agents(backend, monkeypatch):
    rows = [SimpleNamespace(id=str(n), name=name, role="X", status=status, channels=None, description="") for n, (name, status) in enumerate([("نور", "ACTIVE"), ("قديم", "ARCHIVED")])]

    class Repo:
        def __init__(self, _session): ...
        async def list_agents(self, company_id):
            assert company_id == "c1"
            return rows

    class Session:
        async def __aenter__(self): return self
        async def __aexit__(self, *_): ...

    import src.db.repo.agent_repo as repo
    import src.db.session as db
    monkeypatch.setattr(repo, "AgentRepository", Repo)
    monkeypatch.setattr(db, "async_session", Session)
    listed = await team.agent_directory(team.AgentDirectoryInput(company_id="c1", user_id="boss"))
    assert [a["name"] for a in listed["agents"]] == ["نور"]


def test_only_the_roles_that_run_the_team_hold_it():
    from src.tools.registry import READ_TOOL_NAMES, WRITE_TOOL_NAMES, get_tool_names_for_role
    from src.pipeline.stages.skills_pipeline import OPEN_MODE_BLOCKED_TOOLS

    assert "agent_directory" in READ_TOOL_NAMES and "agent_spawn" in WRITE_TOOL_NAMES
    assert "agent_spawn" in OPEN_MODE_BLOCKED_TOOLS
    for role in ("EXECUTIVE_ASSISTANT", "STORE_MANAGER", "SUPER_ORCHESTRATOR"):
        assert {"agent_directory", "agent_spawn"} <= set(get_tool_names_for_role(role))
    for role in ("SUPPORT", "SALES_REP", "SHIPPING"):
        assert "agent_spawn" not in get_tool_names_for_role(role)
