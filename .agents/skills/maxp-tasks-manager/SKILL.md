---
name: maxp-tasks-manager
description: Manage, execute, discuss, and track personal and team tasks on the MaxP platform via the Tasks External REST API (https://maxp.online/api/v1/external/tasks). Includes key validation, task listing, status progression, and automated task execution.
---

# MaxP Tasks Manager Skill

This skill enables Antigravity and workspace agents to interact seamlessly with the MaxP Tasks API (`/api/v1/external/tasks`), inspect assigned tasks, collaborate with the user on task breakdown, update progress, and mark tasks completed upon verified implementation.

## Overview & Architecture

- **Base URL:** `https://maxp.online/api/v1/external/tasks`
- **Authentication:** `x-api-key: <tsk_publicPart_secretPart>` (or `Authorization: Bearer <token>`)
- **Required Scopes:**
  - `tasks:read` (List tasks, get details, view projects/users/goals)
  - `tasks:write` (Create tasks, update fields, advance progress)
  - `tasks:update` (Update task status)
- **Local Helper Tool:** `.agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs`
- **Key Storage:** `.agents/skills/maxp-tasks-manager/.key.json` (gitignored via SEC-TASKS-KEY-1 — never commit; tenant-isolated)

---

## CLI Commands Reference

All commands are run using Node.js:

```bash
# 1. Test an API Key
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs test-key <api_key>

# 2. Save and activate an API Key
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs save-key <api_key>

# 3. List active tasks
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs list --limit=10 --status=PENDING

# 4. Filter by priority or search term
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs list --priority=HIGH --search="fix"

# 5. Get full task details including criteria and attachments
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs get <task_id>

# 6. Update task status (PENDING, IN_PROGRESS, COMPLETED, CANCELLED, ON_HOLD, IN_REVIEW)
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs update-status <task_id> IN_PROGRESS
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs update-status <task_id> COMPLETED

# 7. Update progress or description
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs update <task_id> '{"progress": 75, "description": "..."}'

# 8. List linked goals and projects
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs projects
node .agents/skills/maxp-tasks-manager/scripts/tasks_client.cjs goals
```

---

## Task Execution Workflow

When executing user tasks:
1. **Fetch & Triage:** Fetch tasks sorted by priority (`URGENT` -> `HIGH` -> `MEDIUM` -> `LOW`) or pending status.
2. **Present to User:** Show the first batch (e.g. 5 tasks) in a clean tabular view:
   - Task ID & Title
   - Priority & Due Date
   - Description & Acceptance Criteria
   - Proposed Action Plan
3. **Discussion & Alignment:** Align with the user on implementation details before writing code.
4. **Implementation & Zero Blast-Radius:** Implement each task following project rules (`strict-change-isolation`, modular components < 400 lines).
5. **Live Verification & Proof:** Verify using the test scenario / browser before advancing task status to `COMPLETED`.
6. **Status Sync:** Update status via the API: `update-status <task_id> COMPLETED`.

---

## One Writer per Worktree (concurrency law)

Adopted from `obra/superpowers` (`using-git-worktrees`) — MIT. Trimmed to what MaxP needs.

1. **One task = one branch = one worktree = one writer.** Never let two agents edit the same working tree for the same task. Parallel writers on one checkout produce lost edits and unreviewable diffs.
2. **Before editing**, isolate:
   ```bash
   node scripts/agent-coord/coord.cjs status                 # lock must be free or yours
   node scripts/agent-coord/coord.cjs claim --agent <name> --task "<task>" --scope "<paths>"
   git worktree add ../maxp-<task-id> -b task/<task-id>      # optional isolation
   ```
3. **Before handing off / stopping**, release the lock:
   ```bash
   node scripts/agent-coord/coord.cjs release --agent <name> --commit <hash> --note "<summary>"
   ```
4. **Never** run `git add -A` / `git add .` in a shared tree, and never push another agent's worktree.
5. If the task is a single atomic file edit, the coordination lock is enough — a worktree is optional (Ponytail: don't add ceremony you don't need).

## Verification Gate (definition of done)

A task is **not** `COMPLETED` until all applicable gates pass and the exact command + result are pasted into the report:

| Change type | Gate |
|---|---|
| Backend / API | `node --check <file>` on every touched file + targeted jest suite (`npx jest <path> --runInBand`) green |
| DB / Prisma | `npx prisma validate` + migration dry-run review |
| Frontend / UI | `npm run build` (or vite build) + browser check at 390px and desktop, zero console errors |
| Docs / skill | Markdown links resolve, frontmatter intact, no secrets in examples |
| Any | `git diff --stat` reviewed; no out-of-scope files; no `.env` or key material in the diff |

Failure handling: if a gate cannot run (missing credentials, no DB), record it as **BLOCKED** with the exact error — never mark the task completed on unverified work.
