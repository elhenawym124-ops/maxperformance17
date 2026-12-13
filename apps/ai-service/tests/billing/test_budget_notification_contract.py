"""The budget cap record must match the table it is really written to.

`notify_agent_budget_exhausted` first targeted ``ai.ai_notification`` with
snake_case columns — a table that does not exist. The mock-session test stayed
green while production had ``public.ai_notifications`` (camelCase, no DB default
for ``id`` / ``updatedAt``). A mock cannot catch that, so the INSERT is pinned
here to the Prisma model the backend owns.
"""

from __future__ import annotations

import inspect
import re
from pathlib import Path

from src.billing.ledger import BudgetLedgerService

PRISMA_SCHEMA_DIR = Path(__file__).resolve().parents[3] / "backend" / "prisma" / "schema"


def _ai_notification_model() -> tuple[str, dict[str, bool]]:
    """-> (table name, {column: needs an explicit value})."""
    for schema_file in sorted(PRISMA_SCHEMA_DIR.glob("*.prisma")):
        match = re.search(
            r"^model AiNotification \{(.*?)^\}", schema_file.read_text(encoding="utf-8"), re.S | re.M
        )
        if match:
            break
    else:
        raise AssertionError(f"model AiNotification not found under {PRISMA_SCHEMA_DIR}")

    body = match.group(1)
    table = re.search(r'@@map\("([^"]+)"\)', body).group(1)
    columns: dict[str, bool] = {}
    for field in re.finditer(r"^\s+(\w+)\s+(\S+)(.*)$", body, re.M):
        name, declared, rest = field.groups()
        optional = declared.endswith(("?", "[]"))
        has_db_default = "@default(" in rest
        mapped = re.search(r'@map\("([^"]+)"\)', rest)
        columns[mapped.group(1) if mapped else name] = not optional and not has_db_default
    return table, columns


def _insert_statement() -> tuple[str, list[str]]:
    source = inspect.getsource(BudgetLedgerService.notify_agent_budget_exhausted)
    match = re.search(r"INSERT INTO\s+([\w.]+)\s*\((.*?)\)\s*VALUES", source, re.S)
    assert match, "INSERT not found in notify_agent_budget_exhausted"
    table = match.group(1)
    columns = [column.strip().strip('"') for column in match.group(2).split(",")]
    return table, columns


def test_insert_targets_the_prisma_table():
    table, _ = _insert_statement()
    assert table == f"public.{_ai_notification_model()[0]}"


def test_every_inserted_column_exists_in_the_model():
    _, columns = _insert_statement()
    _, model_columns = _ai_notification_model()
    assert [column for column in columns if column not in model_columns] == []


def test_columns_without_a_db_default_are_supplied():
    """Prisma fills ``id`` and ``updatedAt`` client-side; a raw INSERT must not rely on it."""
    _, columns = _insert_statement()
    _, model_columns = _ai_notification_model()
    missing = sorted(name for name, required in model_columns.items() if required and name not in columns)
    assert missing == []
    assert {"id", "updatedAt"} <= set(columns)
