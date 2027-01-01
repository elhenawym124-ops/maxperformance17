"""Write the Arabic tool names into the apps that show them. Source: ToolFacts.label in each tool's definition.

Run from apps/ai-service after adding or renaming a tool:  python -m scripts.build_tool_labels
"""

from __future__ import annotations

import json
import os
from pathlib import Path

APPS = Path(__file__).resolve().parents[2]
TARGETS = (
    APPS / "backend" / "utils" / "agentToolLabels.json",
    APPS / "frontend" / "src" / "lib" / "agentToolLabels.json",
    APPS / "agent-desktop" / "src" / "renderer" / "lib" / "agentToolLabels.json",
)


def labels_json() -> str:
    import src.tools.registry  # noqa: F401  (defines every tool)
    from src.tools.facts import TOOL_FACTS

    return json.dumps({name: facts.label for name, facts in sorted(TOOL_FACTS.items())}, ensure_ascii=False, indent=2) + "\n"


if __name__ == "__main__":
    # Importing the tools reads the settings; none of these values is used.
    for key in ("DATABASE_URL", "MAXP_API_URL", "MAXP_SERVICE_TOKEN"):
        os.environ.setdefault(key, "http://unused")
    text = labels_json()
    for target in TARGETS:
        target.write_text(text, encoding="utf-8", newline="\n")
        print(target.relative_to(APPS))
