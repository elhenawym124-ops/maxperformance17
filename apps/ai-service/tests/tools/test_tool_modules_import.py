"""Every tool-definition module must import, or the registry silently drops it.

Real incident (2026-12-13): a FunctionTool was declared before its handler
function, so importing `src.tools.definitions.education` raised NameError. The
registry's discovery step caught the exception and skipped the module — every
education tool disappeared from production while the app looked healthy.
"""

from __future__ import annotations

import importlib
import pkgutil

import src.tools.definitions as definitions_pkg


def test_every_definition_module_imports_and_exposes_callable_tools():
    broken: list[str] = []
    for _importer, module_name, _ispkg in pkgutil.iter_modules(definitions_pkg.__path__):
        if module_name.startswith("__"):
            continue
        try:
            module = importlib.import_module(f"src.tools.definitions.{module_name}")
        except Exception as exc:  # noqa: BLE001 - the point is to report every failure
            broken.append(f"{module_name}: {exc}")
            continue

        for tool in getattr(module, "__all_tools__", None) or []:
            assert getattr(tool, "name", ""), f"{module_name} exposes a tool without a name"
            assert callable(getattr(tool, "func", None)), f"{module_name}:{tool.name} has no callable func"
            assert getattr(tool, "input_model", None) is not None, f"{module_name}:{tool.name} has no input model"

    assert not broken, "definition modules failed to import: " + "; ".join(broken)


def test_education_module_registers_the_price_tool():
    module = importlib.import_module("src.tools.definitions.education")
    names = {tool.name for tool in module.__all_tools__}
    assert "education_info" in names
    assert "education_package_update_price" in names
