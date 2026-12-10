---
name: skill-activation
description: Turn agent skills on or off on this machine, or explain why one is missing from the catalog. Use when the user asks to activate or deactivate a skill, hide a skill from the model, audit which skills are enabled, or asks "ليه المهارة مش ظاهرة" / تفعيل مهارة / تعطيل مهارة / إخفاء مهارة. Ships a script that edits the `disable-model-invocation` and `user-invocable` frontmatter keys — the switch the harness does not expose as a tool.
---

# Skill activation

Activation is a frontmatter flag on disk, not a runtime toggle. This skill bundles the switch: `scripts/skill-toggle.cjs`.

## Commands

Run from the workspace root:

```bash
node .agents/skills/skill-activation/scripts/skill-toggle.cjs list [query]
node .agents/skills/skill-activation/scripts/skill-toggle.cjs disable <name>
node .agents/skills/skill-activation/scripts/skill-toggle.cjs enable <name>
```

`--json` for machine output. `--dir <path>` adds an extra root at rank 300 (handy for testing a skill outside the real roots).

## Flags

| Frontmatter | Effect |
|---|---|
| `disable-model-invocation: true` | Gone from the model catalog and the `skill` tool. The user can still run it as `/name`. |
| key removed, or `false` | Default — the model sees it. |
| `user-invocable: false` | `/name` no longer injects it for the user. |

`disable` writes `disable-model-invocation: true`; `enable` deletes the key, because an omitted key already means allowed. Both are idempotent, and every other line of the file is left byte-for-byte alone.

## Reading the output

- `model:on|off` and `user:on|off` per skill, then source root and path.
- `SHADOWED` — the same `name` also exists in a lower-priority root. The provider only serves the nearest/winning file, so toggling the loser changes nothing. The tool always edits the winner.
- `INVALID` — frontmatter the provider rejects: `missing name`, a bad boolean spelling, or an unquoted description containing `": "` (strict YAML reads it as a nested mapping). The provider drops the whole skill with only a log warning, so the model cannot tell it apart from an absent one. Fix the file — quote that description.

Root priority: `<project>/.dsh/skills` → `<project>/.agents/skills` → custom (`--dir`) → `~/.dsh/skills` → `~/.agents/skills`. Project root is the nearest ancestor containing `.git`.

## After toggling

The filesystem watcher invalidates the skill provider, so the catalog changes on the next step — no restart. Re-run `list` to confirm the flag landed.

Skills shipped inside packages (`dsh-doc`, `office-*`, `diagnose-windows-sandbox-acl`) have no file on disk; this tool cannot toggle them. That is a plugin/mount decision, not a frontmatter edit.
