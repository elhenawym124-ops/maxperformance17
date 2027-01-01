"""A tool is described once, in its own definition (src/tools/facts.py); everything else is computed from that."""

from __future__ import annotations

import re
from collections import Counter
from pathlib import Path
from types import SimpleNamespace

import pytest

import src.tools.definitions as definitions
from scripts.build_tool_labels import TARGETS, labels_json
from src.tools import facts as facts_module
from src.tools import registry
from src.tools.carrier_scope import CAPABILITY_PROVIDERS
from src.tools.facts import TOOL_FACTS, ToolFacts, ToolNames


def test_every_tool_says_what_it_is():
    assert registry._without_facts == []
    unnamed = [name for name, facts in TOOL_FACTS.items() if not re.search(r"[\u0600-\u06FF]", facts.label)]
    assert unnamed == [], "people see the label: write it in Arabic"


def test_every_definition_file_loads():
    # A file that fails to import takes all its tools away, with only a line in the log.
    folder = Path(definitions.__path__[0])
    with_tools = [file.stem for file in folder.glob("*.py") if "__all_tools__" in file.read_text(encoding="utf-8")]
    assert sorted(registry._DEFINITION_MODULE_NAMES) == sorted(with_tools)


def test_a_tool_is_defined_once():
    names = Counter(tool.name for tool in registry._ALL_DOMAIN_TOOLS)
    assert [name for name, count in names.items() if count > 1] == []


@pytest.mark.parametrize("target", TARGETS, ids=lambda path: path.parts[-4 if "src" in path.parts else -3])
def test_the_names_in_the_apps_are_up_to_date(target):
    assert target.read_text(encoding="utf-8") == labels_json(), "run: python -m scripts.build_tool_labels"


def test_carriers_are_known():
    assert {facts.carrier for facts in TOOL_FACTS.values() if facts.carrier} <= set(CAPABILITY_PROVIDERS)


def test_a_tool_without_facts_waits_for_approval(monkeypatch):
    monkeypatch.setattr(facts_module, "TOOL_FACTS", {})
    known = SimpleNamespace(name="known", facts=ToolFacts("اسم", "direct"))
    same_tool = SimpleNamespace(name="skill_name", runs="known")
    assert facts_module.load([known, SimpleNamespace(name="forgotten")], [same_tool]) == ["forgotten"]
    assert facts_module.TOOL_FACTS["forgotten"].access == "approval"
    assert facts_module.TOOL_FACTS["skill_name"] is known.facts


def test_a_list_read_while_the_tools_load_is_an_error(monkeypatch):
    monkeypatch.setattr(facts_module, "TOOL_FACTS", {})
    with pytest.raises(RuntimeError):
        "order_cancel" in ToolNames(lambda facts: True)
